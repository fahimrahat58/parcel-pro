import type { PaymentRecord } from "./payment.interface";
import { PAYMENT_STATUS_LABELS } from "./payment.constant";

export const toPaymentDto = (payment: PaymentRecord) => ({
  id: String(payment._id),
  parcelId: String(payment.parcelId),
  customerId: String(payment.customerId),
  provider: payment.provider,
  purpose: payment.purpose,
  status: payment.status,
  statusLabel: PAYMENT_STATUS_LABELS[payment.status],
  amount: payment.amount,
  currency: payment.currency,
  tranId: payment.tranId,
  ...(payment.gatewayTransactionId ? { gatewayTransactionId: payment.gatewayTransactionId } : {}),
  ...(payment.gatewayStatus ? { gatewayStatus: payment.gatewayStatus } : {}),
  ...(payment.validationStatus ? { validationStatus: payment.validationStatus } : {}),
  initiatedAt: payment.initiatedAt,
  ...(payment.paidAt ? { paidAt: payment.paidAt } : {}),
  ...(payment.failedAt ? { failedAt: payment.failedAt } : {}),
  ...(payment.cancelledAt ? { cancelledAt: payment.cancelledAt } : {}),
  createdAt: payment.createdAt,
  updatedAt: payment.updatedAt,
});

export const toPaymentInitiationDto = (payment: PaymentRecord) => ({
  payment: toPaymentDto(payment),
  ...(payment.gatewayUrl ? { gatewayUrl: payment.gatewayUrl } : {}),
});
