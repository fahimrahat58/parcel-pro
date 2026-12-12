import { Router } from "express";
import { requireAuth, requireCustomer } from "../../middlewares/auth";
import { publicRateLimiter, trackingRateLimiter } from "../../middlewares/rate-limit";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../utils/asyncHandler";
import {
  cancelParcel,
  collectCod,
  createParcel,
  getParcelById,
  listBookingBranches,
  listParcelEvents,
  listParcels,
  quoteParcel,
  trackParcel,
  transitionParcelStatus,
} from "./parcel.controller";
import {
  cancelParcelSchema,
  collectCodSchema,
  createParcelSchema,
  listParcelEventsQuerySchema,
  listParcelsQuerySchema,
  parcelIdParamsSchema,
  quoteParcelSchema,
  trackingIdParamsSchema,
  transitionParcelStatusSchema,
} from "./parcel.validation";

/**
 * Public tracking is mounted separately so it never passes through requireAuth.
 * A dedicated limiter keeps tracking lookups strict to discourage enumeration.
 */
export const parcelTrackingRouter = Router();

parcelTrackingRouter.get(
  "/:trackingId",
  trackingRateLimiter,
  validateRequest({ params: trackingIdParamsSchema }),
  asyncHandler(trackParcel),
);

// Public quote calculator (no auth). Reuses same server-side pricing service. Dedicated limiter reduces abuse.
export const parcelPublicRouter = Router();
parcelPublicRouter.post(
  "/quote",
  publicRateLimiter,
  validateRequest({ body: quoteParcelSchema }),
  asyncHandler(quoteParcel),
);

export const parcelRouter = Router();

parcelRouter.use(requireAuth);

parcelRouter.get(
  "/branches",
  asyncHandler(listBookingBranches),
);

parcelRouter.post(
  "/quote",
  validateRequest({ body: quoteParcelSchema }),
  asyncHandler(quoteParcel),
);

parcelRouter.post(
  "/",
  requireCustomer,
  validateRequest({ body: createParcelSchema }),
  asyncHandler(createParcel),
);

parcelRouter.get(
  "/",
  validateRequest({ query: listParcelsQuerySchema }),
  asyncHandler(listParcels),
);

parcelRouter.get(
  "/:id/events",
  validateRequest({ params: parcelIdParamsSchema, query: listParcelEventsQuerySchema }),
  asyncHandler(listParcelEvents),
);

parcelRouter.post(
  "/:id/status",
  validateRequest({ params: parcelIdParamsSchema, body: transitionParcelStatusSchema }),
  asyncHandler(transitionParcelStatus),
);

parcelRouter.post(
  "/:id/cancel",
  validateRequest({ params: parcelIdParamsSchema, body: cancelParcelSchema }),
  asyncHandler(cancelParcel),
);

parcelRouter.post(
  "/:id/cod/collect",
  validateRequest({ params: parcelIdParamsSchema, body: collectCodSchema }),
  asyncHandler(collectCod),
);

parcelRouter.get(
  "/:id",
  validateRequest({ params: parcelIdParamsSchema }),
  asyncHandler(getParcelById),
);
