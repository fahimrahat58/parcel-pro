import type { Server } from "node:http";
import { createApp } from "./app";
import { env } from "./config";
import { connectDatabase, disconnectDatabase } from "./database/connect";

let isShuttingDown = false;

const closeHttpServer = (server: Server): Promise<void> => {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
};

export const startServer = async (): Promise<Server> => {
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`[server] ${env.APP_NAME} listening on port ${env.PORT}`);
  });

  const shutdown = async (signal: string, exitCode = 0): Promise<void> => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;
    console.log(`[server] Received ${signal}. Starting graceful shutdown...`);

    try {
      await closeHttpServer(server);
      console.log("[server] HTTP server closed");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown server close error";
      console.error(`[server] Error closing HTTP server: ${message}`);
      exitCode = 1;
    }

    try {
      await disconnectDatabase();
      console.log("[database] MongoDB disconnected cleanly");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown database disconnect error";
      console.error(`[server] Error disconnecting MongoDB: ${message}`);
      exitCode = 1;
    }

    process.exit(exitCode);
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });

  try {
    await connectDatabase();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown database error";
    console.error(`[server] Initial MongoDB connection failed: ${message}`);
    console.error("[server] API will continue running; /api/v1/health/db will report disconnected.");
  }

  return server;
};

if (require.main === module) {
  void startServer().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Unknown startup error";
    console.error(`[server] Failed to start: ${message}`);
    process.exit(1);
  });
}
