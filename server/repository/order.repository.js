import prisma from "../model/db.js";

const createOrder = async (orderData) => {
    return prisma.order.create({ data: orderData });
};

const findOrderByPublicId = async (publicId, userId) => {
    return prisma.order.findFirst({
        where: {
            public_id: publicId,
            user_id: BigInt(userId),
        },
        include: {
            service: { select: { id: true, cost: true, currency: true } },
            membership: true,
        },
    });
};

const findOrderById = async (id) => {
    return prisma.order.findUnique({
        where: { id: BigInt(id) },
        include: {
            service: true,
            membership: true,
        },
    });
};

const updateOrder = async (id, data) => {
    return prisma.order.update({
        where: { id: BigInt(id) },
        data,
    });
};

const upsertPayment = async ({ orderId, userId, amount, currency, status, gateway_txn_id, paytm_response }, db = prisma) => {
    return db.payments.upsert({
        where: { gateway_txn_id },
        create: {
            order_id: BigInt(orderId),
            user_id: BigInt(userId),
            amount,
            currency,
            status,
            gateway_txn_id,
            paytm_response,
        },
        update: {
            status,
            paytm_response,
        },
    });
};

// ─── stalePendingOrders ───────────────────────────────────────────────────────
// For cleanup cron: orders that are PENDING, older than cutoff, and have
// zero payment attempts recorded. Safe to delete (no Restrict FKs violated).

const findStalePendingOrders = async (cutoffDate) => {
    return prisma.order.findMany({
        where: {
            status: 'PENDING',
            created_at: { lt: cutoffDate },
            payments: { none: {} },
        },
        select: {
            id: true,
            order_type: true,
            service: { select: { id: true } },
        },
    });
};

const deleteOrderById = async (id) => {
    return prisma.order.delete({ where: { id: BigInt(id) } });
};

export {
    createOrder,
    findOrderByPublicId,
    findOrderById,
    updateOrder,
    upsertPayment,
    findStalePendingOrders,
    deleteOrderById,
};