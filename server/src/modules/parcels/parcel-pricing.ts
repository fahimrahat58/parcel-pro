import { PARCEL_DHAKA_DISTRICT, PARCEL_PRICING } from "./parcel.constant";

export interface DeliveryChargeInput {
  originDistrict?: string;
  destinationDistrict?: string;
  weightKg: number;
}

export interface DeliveryChargeBreakdown {
  baseCharge: number;
  additionalWeightUnits: number;
  additionalCharge: number;
  deliveryCharge: number;
  currency: "BDT";
}

const normalizeDistrict = (value: string | undefined): string =>
  (value ?? "").trim().toLowerCase();

export const isDhakaDistrict = (value: string | undefined): boolean =>
  normalizeDistrict(value) === PARCEL_DHAKA_DISTRICT;

/**
 * Authoritative server-side delivery pricing.
 *
 * Baseline: Dhaka -> Dhaka up to 1kg = BDT 60; any other route up to 1kg =
 * BDT 120. Each additional kg (or fraction) adds BDT 20.
 */
export const calculateDeliveryCharge = (input: DeliveryChargeInput): DeliveryChargeBreakdown => {
  if (!Number.isFinite(input.weightKg) || input.weightKg <= 0) {
    throw new Error("weightKg must be a positive finite number");
  }

  const baseCharge =
    isDhakaDistrict(input.originDistrict) && isDhakaDistrict(input.destinationDistrict)
      ? PARCEL_PRICING.sameDistrictBaseCharge
      : PARCEL_PRICING.otherRouteBaseCharge;

  const additionalWeightUnits = Math.ceil(Math.max(0, input.weightKg - 1));
  const additionalCharge = additionalWeightUnits * PARCEL_PRICING.additionalKgCharge;

  return {
    baseCharge,
    additionalWeightUnits,
    additionalCharge,
    deliveryCharge: baseCharge + additionalCharge,
    currency: PARCEL_PRICING.currency,
  };
};

export const calculateTotalCollectableAmount = (
  deliveryCharge: number,
  codAmount: number,
): number => deliveryCharge + codAmount;

export const roundWeightKg = (weightKg: number): number =>
  Math.round(weightKg * 100) / 100;
