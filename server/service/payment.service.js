import PaytmChecksum from 'paytmchecksum';
import {
    upsertPayment,
} from '../repository/order.repository.js';

import prisma from '../model/db.js';
import redis from '../lib/redis.js';

const mid  = process.env.MID.trim();
const mkey = process.env.MKEY.trim();

// const PAYTM_STAGE_BASE = 'https://securestage.paytmpayments.com';
const PAYTM_STAGE_BASE = process.env.PAYTM_SERVER_URL;

const initiateTrnsctn = async (amount, currency, orderPublicId, custId) => {
    const paytmParams = {};
    paytmParams.body = {
        requestType: 'Payment',
        mid,
        websiteName: 'WEBSTAGING',              // staging
        // websiteName: 'Vriddhi',              // production
        orderId: orderPublicId,
        // this callback url is the ngrok + server endpoint paytm calls after payment
        callbackUrl: `${process.env.SERVER_URL}/payment/callback`,
        txnAmount: {
            value: Number(amount).toFixed(2),
            currency,
        },
        userInfo: {
            custId: String(custId),
        },
    };

    const chksum = await PaytmChecksum.generateSignature(
        JSON.stringify(paytmParams.body), mkey
    );
    paytmParams.head = { signature: chksum };

    console.log('Paytm initiateTrnsctn: checksum generated');

    const response = await fetch(
        `${PAYTM_STAGE_BASE}/theia/api/v1/initiateTransaction?mid=${mid}&orderId=${orderPublicId}`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(paytmParams),
        }
    );

    console.log('Paytm initiateTransaction HTTP status:', response.status);
    const data = await response.json();
    console.log('Paytm initiateTransaction response body:', data);

    if (!data?.body?.txnToken) {
        const reason = data?.body?.resultInfo?.resultMsg || 'No txnToken returned by Paytm';
        throw new Error(`Paytm initiation failed: ${reason}`);
    }

    return data.body.txnToken;
};

const queryTxnStatus = async (orderPublicId) => {
    const paytmParams = {};
    paytmParams.body = {
        mid,
        orderId: orderPublicId,
    };

    const checksum = await PaytmChecksum.generateSignature(
        JSON.stringify(paytmParams.body), mkey
    );
    paytmParams.head = { signature: checksum };

    const response = await fetch(`${PAYTM_STAGE_BASE}/v3/order/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(paytmParams),
    }); // api call for checking transaction status

    const data = await response.json();
    console.log('Paytm S2S status response:', data);
    return data;
};

const handleCallback = async (paytmResp) => {
    // ── Step 1: Verify checksum ──────────────────────────────────────────────
    console.log("paytm response to callbacl url : ", paytmResp);
    const receivedHash = paytmResp.CHECKSUMHASH;
    const paramsWithoutHash = { ...paytmResp };
    delete paramsWithoutHash.CHECKSUMHASH;

    const isValid = PaytmChecksum.verifySignature(paramsWithoutHash, mkey, receivedHash);
    if (!isValid) {
        console.error('Paytm callback: invalid checksum — rejecting payload', paytmResp);
        throw new Error('Invalid checksum — webhook rejected');
    }

    const orderPublicId = paytmResp.ORDERID;
    if (!orderPublicId) throw new Error('Paytm callback: ORDERID missing from payload');

    // ── Step 2: S2S status query (source of truth) ───────────────────────────
    const statusData = await queryTxnStatus(orderPublicId);
    const resultInfo = statusData?.body?.resultInfo;
    const txnId      = statusData?.body?.txnId;      // Paytm TXNID — our idempotency key
    const paytmStatus = resultInfo?.resultStatus;

    if (!txnId) {
        // No TXNID yet (e.g. PENDING / no attempt recorded) — do not write a Payments row
        console.log(`Paytm callback for order ${orderPublicId}: no TXNID yet (status: ${paytmStatus})`);
        return { ignored: true, reason: 'no_txn_id', orderPublicId, paytmStatus };
    }

    // ── Step 3+4: Atomic DB update (find order, upsert payment, update status) ─
    // Load order — join service or membership so we know what to update downstream
    const order = await prisma.order.findFirst({  // this part is repetitive, might need to put in repository folder
        where: { public_id: orderPublicId },
        include: {
            service: true,
            membership: true,
        },
    });

    if (!order) {
        console.error(`Paytm callback: order not found for public_id ${orderPublicId}`);
        throw new Error(`Order not found: ${orderPublicId}`);
    }

    const paymentStatus = paytmStatus === 'TXN_SUCCESS' ? 'SUCCESS'
        : paytmStatus === 'TXN_FAILURE' ? 'FAILED'
        : 'PENDING';

    // Idempotent upsert — duplicate webhook calls with same TXNID are a no-op
    await upsertPayment({
        orderId: order.id,
        userId: order.user_id,
        amount: order.amount,
        currency: order.currency,
        status: paymentStatus,
        gateway_txn_id: txnId,
        paytm_response: statusData,
    });

    if (paytmStatus === 'TXN_SUCCESS') {
        // Wrap all downstream writes in a single transaction
        await prisma.$transaction(async (tx) => {
            // Mark Order as PAID
            await tx.order.update({
                where: { id: order.id },
                data: { status: 'PAID' },
            });

            if (order.order_type === 'CONSULTANCY_SERVICE' && order.service) {
                // Mark session as SCHEDULED and payment done
                await tx.consultancy_service.update({
                    where: { id: order.service.id },
                    data: { status: 'SCHEDULED', payment_done: true },
                });
            } else if (order.order_type === 'MEMBERSHIP') {
                // Create Memberships row now (not before payment)
                // plan_id must be on the order — stored in metadata or a separate join
                // For now: memberships creation is handled if plan_id is stored on Order
                // (handled by membership purchase flow — separate endpoint)
                console.log(`Membership activation for order ${orderPublicId} — handled by membership flow`);
            }
        });

        console.log(`Paytm callback: SUCCESS — order ${orderPublicId} marked PAID`);
    } else if (paytmStatus === 'TXN_FAILURE') {

        await prisma.$transaction(async (tx) => {
            await tx.order.update({
                where: { id: order.id },
                data: { status: 'FAILED' },
            });

            if (order.order_type === 'CONSULTANCY_SERVICE' && order.service) {
                await tx.consultancy_service.update({
                    where: { id: order.service.id },
                    data: { order_id: null },
                });
            }
        });

        console.log(`Paytm callback: FAILED — order ${orderPublicId} marked FAILED`);
    }
    const key = `${orderPublicId}`;
    await redis.set(
        key,
        JSON.stringify({ paytmStatus, userId: order.user_id.toString() }),
        'EX',
        60
    );

    return { processed: true, orderPublicId, paytmStatus, txnId };
};


const getPymtStatus = async (orderId, userId, userRole) => {
    const key = `${orderId}`;
    const obj = await redis.get(key);
    if (obj) {
        try {
            const value = JSON.parse(obj);
            if (value?.userId) {
                if (userRole === 'ADMIN' || String(value.userId) === String(userId)) {
                    return value.paytmStatus;
                } else {
                    const error = new Error('Access denied: You do not own this order.');
                    error.statusCode = 403;
                    throw error;
                }
            }
        } catch (e) {
            if (e.statusCode) throw e;
            console.error('Error reading Redis payment status cache:', e);
        }
    }

    const where = { public_id: orderId };
    if (userRole !== 'ADMIN') {
        where.user_id = BigInt(userId);
    }

    const order = await prisma.order.findFirst({
        where,
    });

    if (!order) {
        const orderExists = await prisma.order.findFirst({
            where: { public_id: orderId },
            select: { id: true },
        });

        if (orderExists) {
            const error = new Error('Access denied: You do not own this order.');
            error.statusCode = 403;
            throw error;
        }

        const error = new Error('Order not found.');
        error.statusCode = 404;
        throw error;
    }

    return order.status;
};


export { initiateTrnsctn, handleCallback, getPymtStatus };
