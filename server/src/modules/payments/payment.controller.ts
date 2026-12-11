import type { Request, Response } from "express";
import { HTTP_STATUS } from "../../constants/http-status";
import { sendSuccess } from "../../utils/send-response";
import { paymentService, type PaymentActorContext } from "./payment.service";
import { toPaymentDto, toPaymentInitiationDto } from "./payment.serializer";
import type { InitiatePaymentInput, ListPaymentsQuery, SslCommerzCallbackPayload } from "./payment.validation";

const getActorContext = (req: Request): PaymentActorContext => {
  const auth = req.auth;
  if (!auth) throw new Error("Authenticated actor is required");
  return {
    userId: auth.userId,
    role: auth.role,
    ...(req.ip ? { ip: req.ip } : {}),
    ...(req.get("user-agent") ? { userAgent: req.get("user-agent") as string } : {}),
  };
};

export const initiateSslCommerzPayment = async (req: Request, res: Response): Promise<void> => {
  const actor = getActorContext(req);
  const result = await paymentService.initiateForParcel(req.body as InitiatePaymentInput, actor);
  sendSuccess(res, toPaymentInitiationDto(result.payment), result.created ? "Payment initiated" : "Existing payment attempt returned", result.created ? HTTP_STATUS.CREATED : HTTP_STATUS.OK);
};

export const listPayments = async (req: Request, res: Response): Promise<void> => {
  const actor = getActorContext(req);
  const result = await paymentService.list(req.query as unknown as ListPaymentsQuery, actor);
  sendSuccess(res, { items: result.items.map(toPaymentDto), meta: result.meta }, "Payments retrieved", HTTP_STATUS.OK);
};

export const getPaymentById = async (req: Request, res: Response): Promise<void> => {
  const actor = getActorContext(req);
  const payment = await paymentService.getById((req.params as { id: string }).id, actor);
  sendSuccess(res, { payment: toPaymentDto(payment) }, "Payment retrieved", HTTP_STATUS.OK);
};

export const getPaymentByTranId = async (req: Request, res: Response): Promise<void> => {
  const actor = getActorContext(req);
  const payment = await paymentService.getByTranId((req.params as { tranId: string }).tranId, actor);
  sendSuccess(res, { payment: toPaymentDto(payment) }, "Payment retrieved", HTTP_STATUS.OK);
};

const callbackPayload = (req: Request): SslCommerzCallbackPayload => ({ ...(req.body as Record<string, unknown>), ...(req.query as Record<string, unknown>) }) as SslCommerzCallbackPayload;

export const sslCommerzIpn = async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await paymentService.handleGatewayNotification(callbackPayload(req), "ipn");
    // Acknowledge receipt; do not leak verification details.
    res.status(200).json({ received: true, status: result.kind });
  } catch {
    // Transient validation/gateway errors: return non-2xx so gateway may retry IPN.
    // Payment state is not marked paid on validation failure.
    res.status(503).json({ received: true, status: "retryable_error" });
  }
};

const redirectToFrontend = async (req: Request, res: Response, source: "success" | "fail" | "cancel") => {
  const payload = callbackPayload(req);
  const tranId = typeof payload.tran_id === "string" ? payload.tran_id.trim() : "";
  let result: "success" | "fail" | "cancel" = source;
  if (tranId) {
    try {
      const handled = await paymentService.handleGatewayNotification(payload, source);
      if (handled.kind !== "ignored") result = handled.result;
      else result = source;
    } catch {
      // Do not trust redirect as proof; frontend will poll backend status.
      // Keep redirect outcome non-success for success callbacks.
      result = source === "success" ? "fail" : source;
    }
  }
  const redirectUrl = paymentService.getFrontendRedirectForTranId(tranId || "unknown", result);
  res.redirect(302, redirectUrl);
};

export const sslCommerzSuccess = async (req: Request, res: Response): Promise<void> => { await redirectToFrontend(req, res, "success"); };
export const sslCommerzFail = async (req: Request, res: Response): Promise<void> => { await redirectToFrontend(req, res, "fail"); };
export const sslCommerzCancel = async (req: Request, res: Response): Promise<void> => { await redirectToFrontend(req, res, "cancel"); };
