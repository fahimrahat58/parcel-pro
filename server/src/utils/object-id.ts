import { Types } from "mongoose";
import { AppError } from "../errors/AppError";
import { HTTP_STATUS } from "../constants/http-status";

export const assertValidObjectId = (value: string, fieldName = "id"): Types.ObjectId => {
  if (!Types.ObjectId.isValid(value)) {
    throw new AppError(`Invalid ${fieldName}`, HTTP_STATUS.BAD_REQUEST, {
      code: "INVALID_ID",
      details: [{ path: fieldName, message: "Must be a valid ObjectId" }],
    });
  }
  return new Types.ObjectId(value);
};

export const toObjectId = (value: string | Types.ObjectId): Types.ObjectId =>
  typeof value === "string" ? assertValidObjectId(value) : value;
