import mongoose, { type ClientSession } from "mongoose";
import { AppError } from "../errors/AppError";
import { HTTP_STATUS } from "../constants/http-status";

const isTransactionNotSupportedError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: number; codeName?: string; message?: string };
  const message = e.message ?? "";
  return (
    e.code === 20 ||
    e.codeName === "IllegalOperation" ||
    /Transaction numbers are only allowed on a replica set member or mongos/i.test(message) ||
    /transactions are not supported/i.test(message)
  );
};

export const assertTransactionsSupported = async (): Promise<void> => {
  // Lightweight probe is avoided; actual transaction start will fail fast on unsupported deployments.
  // This helper exists for explicit preflight checks when needed.
  if (mongoose.connection.readyState !== 1) {
    throw new AppError("Database connection is required for transactional operations", HTTP_STATUS.SERVICE_UNAVAILABLE, {
      code: "DB_NOT_CONNECTED",
    });
  }
};

export const runInTransaction = async <T>(fn: (session: ClientSession) => Promise<T>): Promise<T> => {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError("Database connection is required for transactional operations", HTTP_STATUS.SERVICE_UNAVAILABLE, {
      code: "DB_NOT_CONNECTED",
    });
  }

  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (error) {
    if (isTransactionNotSupportedError(error)) {
      throw new AppError(
        "MongoDB transactions are required but not supported by the current deployment. Use a replica set or mongos.",
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        {
          code: "MONGODB_TRANSACTIONS_REQUIRED",
          isOperational: true,
        },
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }
};
