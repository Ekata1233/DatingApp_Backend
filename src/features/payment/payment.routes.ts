// import express, { Router } from "express";
// import {
//   createPaymentOrder,
//   verifyPaymentController,
//   razorpayWebhook,
// } from "./payment.controller";
// import authMiddleware from "../../middleware/auth.middleware";

// const router = Router();

// router.post("/create-order", authMiddleware, createPaymentOrder);

// router.post("/verify", authMiddleware, verifyPaymentController);

// // No authMiddleware — Razorpay calls this, not your user.
// // express.raw() so signature verification gets the raw body.
// router.post(
//   "/webhook",
//   express.raw({ type: "application/json" }),
//   razorpayWebhook
// );    

// export default router;

import { Router } from "express";
import { resumeEventPayment } from "./resume-event-payment";
import * as controller from "./payment.controller";
import authMiddleware from "../../middleware/auth.middleware";
import { createPaymentOrderController, razorpayWebhookController, verifyPaymentController } from "./payment.controller";

const router = Router();

// //CREATE PAYMENT LINK
// router.post("/create-order",authMiddleware, controller.createPayment);

// //SUCCESS WEBHOOK
// router.post("/webhook", controller.payuWebhookController);

// //RETURN URL
// router.post("/return", controller.paymentReturnController);

router.post(
  "/order-create",
  authMiddleware,
  createPaymentOrderController,
);

router.post("/event/resume", authMiddleware, resumeEventPayment);

router.post(
  "/verify",
  authMiddleware,
  verifyPaymentController,
);
router.post(
  "/webhook",
  razorpayWebhookController,
);

export default router;
