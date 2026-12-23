// ─── Payment Controller ───────────────────────────────────────────────────────
//
// NOTE: The standalone /payment/initiate route is kept for direct test use.
// In production, payment initiation happens inside the pay-book / membership
// purchase service flows — not through this controller directly.
//
// Paytm staging:  https://securestage.paytmpayments.com
// Paytm prod:     https://secure.paytmpayments.com

import * as paymentService from '../service/payment.service.js';

// ─── initiateTrnsctn (test/admin endpoint) ───────────────────────────────────
const getInitPaymtCredentials = (req, res) => {
  try {
    return res.status(200).json({
      mid: process.env.MID.trim(),
      baseUrl: process.env.CLIENT_SIDE_PYMT_BASE_URL.trim(),
    })
  }
  catch (error) {
    console.error("error in getting mid and client side js url", error);
    return res.status(500).json({ success: false, message: "internal server error" });
  }
}

const initiateTrnsctn = async (req, res) => { //currently no where in use
  // try { // fix this order id and customer id part

  // need to fetch proper currency, amount, order public id and customer id
  //   const result = await paymentService.initiateTrnsctn(1000, "INR", "1", "1");
  //   console.log('Cheksym gnrtd ', result);
  //   return res.status(200).json({
  //     success: true,
  //     message: 'transaction initiated',
  //     orderId: result.orderId,
  //     txnToken: result.txnToken
  //   });
  // } catch (error) {
  //   return res.status(500).json({ success: false, message: error.message });
  // }
  // core logic 1. chksm_gen 2. send the orderId (we will get it from api call to paytm) and txnToken

}

const verifyTrnsctn = async (req, res) => {

  // transaction status check logic
};

const callbackUrlResponder = async (req, res) => {
  let order;
  try {
    console.log('callbackUrl responder is being hit by paytm ');
    const result = await paymentService.handleCallback(req.body);
    console.log("result after payment completion :", result);
    console.log("Redirection is happening after payment completion via callback url call");
    order = result.orderPublicId;
    return res.redirect(303, `${process.env.FRONTEND_URL}/payment-status/${result.orderPublicId}`);  // might need to send payer's encoded id also
  } catch (error) {
    console.error('Error processing Paytm callback:', error.message);
    return res.redirect(303, `${process.env.FRONTEND_URL}/payment-status/${order}`);   // might need to send payer's encoded id also
  }
};

const webHookResponder = async (req, res) => {
  try {
    console.log('WEBHOOK is being hit by paytm ');
    const result = await paymentService.handleCallback(req.body);
    console.log("result in webhook after payment completion :", result);
    return res.status(200).send("OK");
  } catch (error) {
    console.error('Error processing Paytm WEBHOOK:', error.message);
    return res.status(500).send("Error");
  }
}

const getPymtStatus = async (req, res) => {
  try {
    const { orderId } = req.params;
    if (!orderId) {
      return res.status(400).json({ success: false, message: "Order ID is required." });
    }

    const authUserId = req.user?.id;
    const authUserRole = req.user?.role;

    if (!authUserId) {
      return res.status(401).json({ success: false, message: "Authentication required." });
    }

    const paymentStatus = await paymentService.getPymtStatus(orderId, authUserId, authUserRole);
    return res.status(200).json({ success: true, data: paymentStatus });
  } catch (error) {
    console.error("error in getting payment status", error);
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({
      success: false,
      message: error.message || "internal server error",
    });
  }
};

export {
  initiateTrnsctn,
  verifyTrnsctn,
  callbackUrlResponder,
  getInitPaymtCredentials,
  webHookResponder,
  getPymtStatus
};