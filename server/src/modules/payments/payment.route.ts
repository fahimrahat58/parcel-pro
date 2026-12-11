import { Router } from "express";
import { requireAuth, requireCustomer } from "../../middlewares/auth";
import { paymentCallbackRateLimiter, paymentInitiationRateLimiter } from "../../middlewares/rate-limit";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../utils/asyncHandler";
import { getPaymentById, getPaymentByTranId, initiateSslCommerzPayment, listPayments, sslCommerzCancel, sslCommerzFail, sslCommerzIpn, sslCommerzSuccess } from "./payment.controller";
import { initiatePaymentSchema, listPaymentsQuerySchema, paymentIdParamsSchema, sslCommerzCallbackSchema, tranIdParamsSchema } from "./payment.validation";

export const paymentRouter = Router();

paymentRouter.use(requireAuth);

paymentRouter.post(
  "/sslcommerz/initiate",
  paymentInitiationRateLimiter,
  requireCustomer,
  validateRequest({ body: initiatePaymentSchema }),
  asyncHandler(initiateSslCommerzPayment),
);

paymentRouter.get("/", validateRequest({ query: listPaymentsQuerySchema }), asyncHandler(listPayments));
paymentRouter.get("/by-tran/:tranId", validateRequest({ params: tranIdParamsSchema }), asyncHandler(getPaymentByTranId));
paymentRouter.get("/:id", validateRequest({ params: paymentIdParamsSchema }), asyncHandler(getPaymentById));

// Public gateway callback/IPN router mounted separately (no auth). Validation is server-side.
export const paymentCallbackRouter = Router();

paymentCallbackRouter.post("/sslcommerz/ipn", paymentCallbackRateLimiter, validateRequest({ body: sslCommerzCallbackSchema }), asyncHandler(sslCommerzIpn));
paymentCallbackRouter.get("/sslcommerz/ipn", paymentCallbackRateLimiter, validateRequest({ query: sslCommerzCallbackSchema }), asyncHandler(sslCommerzIpn));
paymentCallbackRouter.post("/sslcommerz/success", paymentCallbackRateLimiter, validateRequest({ body: sslCommerzCallbackSchema }), asyncHandler(sslCommerzSuccess));
paymentCallbackRouter.get("/sslcommerz/success", paymentCallbackRateLimiter, validateRequest({ query: sslCommerzCallbackSchema }), asyncHandler(sslCommerzSuccess));
paymentCallbackRouter.post("/sslcommerz/fail", paymentCallbackRateLimiter, validateRequest({ body: sslCommerzCallbackSchema }), asyncHandler(sslCommerzFail));
paymentCallbackRouter.get("/sslcommerz/fail", paymentCallbackRateLimiter, validateRequest({ query: sslCommerzCallbackSchema }), asyncHandler(sslCommerzFail));
paymentCallbackRouter.post("/sslcommerz/cancel", paymentCallbackRateLimiter, validateRequest({ body: sslCommerzCallbackSchema }), asyncHandler(sslCommerzCancel));
paymentCallbackRouter.get("/sslcommerz/cancel", paymentCallbackRateLimiter, validateRequest({ query: sslCommerzCallbackSchema }), asyncHandler(sslCommerzCancel));
