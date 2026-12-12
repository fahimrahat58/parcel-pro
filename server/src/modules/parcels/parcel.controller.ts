import type { Request, Response } from "express";
import { HTTP_STATUS } from "../../constants/http-status";
import { sendSuccess } from "../../utils/send-response";
import { parcelService, type ParcelActorContext } from "./parcel.service";
import {
  toCodRecordDto,
  toParcelDto,
  toParcelEventDto,
} from "./parcel.serializer";
import type {
  CancelParcelInput,
  CollectCodInput,
  CreateParcelInput,
  ListParcelEventsQuery,
  ListParcelsQuery,
  QuoteParcelInput,
  TransitionParcelStatusInput,
} from "./parcel.validation";

const getActorContext = (req: Request): ParcelActorContext => {
  const auth = req.auth;
  if (!auth) {
    throw new Error("Authenticated actor is required");
  }
  return {
    userId: auth.userId,
    role: auth.role,
    ...(auth.user.branchId ? { branchId: String(auth.user.branchId) } : {}),
    ...(req.ip ? { ip: req.ip } : {}),
    ...(req.get("user-agent") ? { userAgent: req.get("user-agent") as string } : {}),
  };
};

export const listBookingBranches = async (req: Request, res: Response): Promise<void> => {
  const items = await parcelService.listBookingBranches();
  sendSuccess(res, { items }, "Booking branches retrieved", HTTP_STATUS.OK);
};

export const quoteParcel = async (req: Request, res: Response): Promise<void> => {
  const pricing = await parcelService.quote(req.body as QuoteParcelInput);
  sendSuccess(res, { pricing }, "Parcel pricing calculated", HTTP_STATUS.OK);
};

export const createParcel = async (req: Request, res: Response): Promise<void> => {
  const actor = getActorContext(req);
  const result = await parcelService.create(req.body as CreateParcelInput, actor);
  sendSuccess(
    res,
    { parcel: toParcelDto(result.parcel) },
    result.created ? "Parcel booked" : "Existing parcel booking returned",
    result.created ? HTTP_STATUS.CREATED : HTTP_STATUS.OK,
  );
};

export const listParcels = async (req: Request, res: Response): Promise<void> => {
  const actor = getActorContext(req);
  const query = req.query as unknown as ListParcelsQuery;
  const result = await parcelService.list(
    {
      ...(query.status ? { status: query.status } : {}),
      ...(query.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
      ...(query.codStatus ? { codStatus: query.codStatus } : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.view ? { view: query.view } : {}),
      ...(query.search ? { search: query.search } : {}),
      ...(query.fromDate ? { fromDate: query.fromDate } : {}),
      ...(query.toDate ? { toDate: query.toDate } : {}),
    },
    {
      page: query.page,
      limit: query.limit,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
    },
    actor,
  );

  sendSuccess(
    res,
    {
      items: result.items.map(toParcelDto),
      meta: result.meta,
    },
    "Parcels retrieved",
    HTTP_STATUS.OK,
  );
};

export const getParcelById = async (req: Request, res: Response): Promise<void> => {
  const actor = getActorContext(req);
  const id = (req.params as { id: string }).id;
  const result = await parcelService.getById(id, actor);
  const allowedActions = parcelService.getAllowedActions(result.parcel, actor);

  sendSuccess(
    res,
    {
      parcel: {
        ...toParcelDto(result.parcel),
        allowedActions,
      },
      ...(result.codRecord ? { codRecord: toCodRecordDto(result.codRecord) } : {}),
    },
    "Parcel retrieved",
    HTTP_STATUS.OK,
  );
};

export const listParcelEvents = async (req: Request, res: Response): Promise<void> => {
  const actor = getActorContext(req);
  const id = (req.params as { id: string }).id;
  const query = req.query as unknown as ListParcelEventsQuery;
  const events = await parcelService.getEvents(id, actor, query);
  sendSuccess(res, { items: events.map(toParcelEventDto) }, "Parcel events retrieved", HTTP_STATUS.OK);
};

export const transitionParcelStatus = async (req: Request, res: Response): Promise<void> => {
  const actor = getActorContext(req);
  const id = (req.params as { id: string }).id;
  const result = await parcelService.transitionStatus(
    id,
    req.body as TransitionParcelStatusInput,
    actor,
  );
  const allowedActions = parcelService.getAllowedActions(result.parcel, actor);

  sendSuccess(
    res,
    {
      parcel: {
        ...toParcelDto(result.parcel),
        allowedActions,
      },
      ...(result.codRecord ? { codRecord: toCodRecordDto(result.codRecord) } : {}),
    },
    "Parcel status updated",
    HTTP_STATUS.OK,
  );
};

export const cancelParcel = async (req: Request, res: Response): Promise<void> => {
  const actor = getActorContext(req);
  const id = (req.params as { id: string }).id;
  const result = await parcelService.cancel(id, req.body as CancelParcelInput, actor);
  const allowedActions = parcelService.getAllowedActions(result.parcel, actor);

  sendSuccess(
    res,
    {
      parcel: {
        ...toParcelDto(result.parcel),
        allowedActions,
      },
      ...(result.codRecord ? { codRecord: toCodRecordDto(result.codRecord) } : {}),
    },
    "Parcel cancelled",
    HTTP_STATUS.OK,
  );
};

export const collectCod = async (req: Request, res: Response): Promise<void> => {
  const actor = getActorContext(req);
  const id = (req.params as { id: string }).id;
  const result = await parcelService.collectCod(id, req.body as CollectCodInput, actor);
  const allowedActions = parcelService.getAllowedActions(result.parcel, actor);

  sendSuccess(
    res,
    {
      parcel: {
        ...toParcelDto(result.parcel),
        allowedActions,
      },
      ...(result.codRecord ? { codRecord: toCodRecordDto(result.codRecord) } : {}),
    },
    "COD collection recorded",
    HTTP_STATUS.OK,
  );
};

export const trackParcel = async (req: Request, res: Response): Promise<void> => {
  const trackingId = (req.params as { trackingId: string }).trackingId;
  const tracking = await parcelService.getPublicTracking(trackingId);

  res.setHeader("Cache-Control", "no-store");
  sendSuccess(res, { tracking }, "Tracking information retrieved", HTTP_STATUS.OK);
};
