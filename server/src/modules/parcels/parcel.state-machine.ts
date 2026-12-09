import type { UserRole } from "../users/user.constant";
import {
  FORWARD_STATUS_TRANSITIONS,
  TERMINAL_PARCEL_STATUSES,
  type ParcelStatus,
} from "./parcel.constant";

const TERMINAL_SET = new Set<string>(TERMINAL_PARCEL_STATUSES);

export const isTerminalParcelStatus = (status: ParcelStatus): boolean =>
  TERMINAL_SET.has(status);

export const getAllowedForwardTransitions = (
  status: ParcelStatus,
): readonly ParcelStatus[] => FORWARD_STATUS_TRANSITIONS[status];

export const isForwardTransitionAllowed = (
  fromStatus: ParcelStatus,
  toStatus: ParcelStatus,
): boolean => FORWARD_STATUS_TRANSITIONS[fromStatus].includes(toStatus);

export const canRoleTransitionParcelStatus = (role: UserRole): boolean =>
  role === "operator" || role === "admin";

export const isDeliveryFailureReasonRequired = (toStatus: ParcelStatus): boolean =>
  toStatus === "delivery_failed";

export const customerCanCancelParcel = (status: ParcelStatus): boolean => status === "booked";

export const operatorCanCancelParcel = (status: ParcelStatus): boolean =>
  ["booked", "received_at_origin", "in_transit", "received_at_destination"].includes(status);

export const adminCanCancelParcel = (status: ParcelStatus): boolean =>
  !isTerminalParcelStatus(status);

export const canCancelParcel = (
  role: UserRole,
  status: ParcelStatus,
  isOwner: boolean,
): boolean => {
  if (role === "admin") return adminCanCancelParcel(status);
  if (role === "operator") return operatorCanCancelParcel(status);
  return isOwner && customerCanCancelParcel(status);
};
