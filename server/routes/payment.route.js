import express from 'express';
import { 
    initiateTrnsctn, 
    verifyTrnsctn, 
    callbackUrlResponder, 
    getInitPaymtCredentials, 
    webHookResponder,
    getPymtStatus
} from "../controller/payment.controller.js";
import {protect} from "../middleware/protectRoute.js";

const paymentRoute = express.Router();

paymentRoute.get("/get-credentials", protect, getInitPaymtCredentials);
paymentRoute.post("/initiate", protect, initiateTrnsctn);
paymentRoute.get("/verify", protect, verifyTrnsctn);
// paymentRoute.get("/status/:orderId", getPymtStatus);
paymentRoute.get("/status/:orderId", protect, getPymtStatus);
paymentRoute.post("/callback", callbackUrlResponder);
paymentRoute.post("/webhook", webHookResponder);// anybody can call it, but rate limiter is required here

export default paymentRoute;