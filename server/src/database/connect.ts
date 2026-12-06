import mongoose from "mongoose";
import { env } from "../config";

let hasConnectionListeners = false;

const registerConnectionListeners = (): void => {
  if (hasConnectionListeners) {
    return;
  }

  hasConnectionListeners = true;

  mongoose.connection.on("connected", () => {
    console.log("[database] MongoDB connected");
  });

  mongoose.connection.on("disconnected", () => {
    console.warn("[database] MongoDB disconnected");
  });

  mongoose.connection.on("error", (error: unknown) => {
    const message = error instanceof Error ? error.message : "Unknown MongoDB error";
    console.error(`[database] MongoDB connection error: ${message}`);
  });
};

export const connectDatabase = async (): Promise<void> => {
  registerConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    return;
  }

  await mongoose.connect(env.MONGO_URI, {
    serverSelectionTimeoutMS: 5000,
  });
};

export const disconnectDatabase = async (): Promise<void> => {
  if (mongoose.connection.readyState === 0) {
    return;
  }

  await mongoose.disconnect();
};

export const getDatabaseHealth = (): {
  connected: boolean;
  state: "disconnected" | "connected" | "connecting" | "disconnecting" | "unknown";
  readyState: number;
} => {
  const stateMap: Record<number, "disconnected" | "connected" | "connecting" | "disconnecting"> = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };

  const readyState = mongoose.connection.readyState;
  const state = stateMap[readyState] ?? "unknown";

  return {
    connected: readyState === 1,
    state,
    readyState,
  };
};
