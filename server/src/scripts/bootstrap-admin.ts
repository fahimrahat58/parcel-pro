import mongoose from "mongoose";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { env } from "../config";
import { connectDatabase, disconnectDatabase } from "../database/connect";
import { User } from "../modules/users/user.model";
import { AuditLog } from "../modules/audit/audit-log.model";
import { hashPassword } from "../utils/password";
import { normalizeEmail } from "../utils/security";
import { runInTransaction } from "../utils/mongo-transaction";
import { SystemLock } from "../modules/system/system-lock.model";
import { AUTH_AUDIT_ACTIONS } from "../modules/auth/auth.constant";

const BOOTSTRAP_LOCK_KEY = "bootstrap-admin";

export interface BootstrapAdminInput {
  name: string;
  email: string;
  password: string;
}

const isInteractive = (): boolean => Boolean(input.isTTY && output.isTTY);

const promptHidden = async (rl: ReturnType<typeof createInterface>, question: string): Promise<string> => {
  // Minimal hidden-input prompt: mute echo by overriding _writeToOutput while typing.
  const anyRl = rl as unknown as { _writeToOutput?: (s: string) => void; stdoutMuted?: boolean; output?: NodeJS.WritableStream };
  const original = anyRl._writeToOutput;
  anyRl.stdoutMuted = true;
  anyRl._writeToOutput = function writeToOutput(stringToWrite: string) {
    if (anyRl.stdoutMuted) {
      // Allow the question/prompt itself; mask other chars.
      if (stringToWrite.includes(question) || stringToWrite === "\n" || stringToWrite === "\r\n") {
        output.write(stringToWrite);
      }
      return;
    }
    if (typeof original === "function") original.call(this, stringToWrite);
    else output.write(stringToWrite);
  };
  try {
    const answer = await rl.question(question);
    output.write("\n");
    return answer;
  } finally {
    anyRl.stdoutMuted = false;
    if (original) {
      anyRl._writeToOutput = original;
    } else {
      delete (anyRl as { _writeToOutput?: (s: string) => void })._writeToOutput;
    }
  }
};

const readInput = async (): Promise<BootstrapAdminInput> => {
  const envName = process.env.ADMIN_BOOTSTRAP_NAME?.trim();
  const envEmail = process.env.ADMIN_BOOTSTRAP_EMAIL?.trim();
  const envPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD;

  if (envEmail && envPassword) {
    return {
      name: envName && envName.length >= 2 ? envName : "System Admin",
      email: envEmail,
      password: envPassword,
    };
  }

  if (!isInteractive()) {
    throw new Error(
      "Missing bootstrap credentials. Set ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD (and optionally ADMIN_BOOTSTRAP_NAME) environment variables.",
    );
  }

  const rl = createInterface({ input, output });
  try {
    const name = (await rl.question("Admin name (min 2 chars): ")).trim();
    const email = (await rl.question("Admin email: ")).trim();
    const password = await promptHidden(rl, "Admin password (min 8 chars): ");
    const confirm = await promptHidden(rl, "Confirm password: ");
    if (password !== confirm) {
      throw new Error("Passwords do not match.");
    }
    return { name, email, password };
  } finally {
    rl.close();
  }
};

const validateInput = (inputData: BootstrapAdminInput): { name: string; email: string; password: string } => {
  const name = inputData.name.trim();
  const email = normalizeEmail(inputData.email);
  const password = inputData.password;

  if (name.length < 2 || name.length > 100) {
    throw new Error("Admin name must be between 2 and 100 characters.");
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error("A valid admin email is required.");
  }
  if (password.length < 8 || password.length > 128) {
    throw new Error("Admin password must be between 8 and 128 characters.");
  }
  return { name, email, password };
};

export const bootstrapAdmin = async (rawInput?: BootstrapAdminInput): Promise<{ email: string; userId: string }> => {
  const validated = validateInput(rawInput ?? (await readInput()));

  const shouldManageConnection = mongoose.connection.readyState !== 1;
  if (shouldManageConnection) {
    await connectDatabase();
  }

  try {
    const result = await runInTransaction(async (session) => {
      // Serialize bootstrap attempts.
      await SystemLock.updateOne(
        { key: BOOTSTRAP_LOCK_KEY },
        { $setOnInsert: { key: BOOTSTRAP_LOCK_KEY, version: 0 } },
        { upsert: true, session },
      ).exec();
      const lock = await SystemLock.findOneAndUpdate(
        { key: BOOTSTRAP_LOCK_KEY },
        { $inc: { version: 1 } },
        { new: true, session },
      ).exec();
      if (!lock) {
        throw new Error("Failed to acquire bootstrap lock.");
      }

      const existingActiveAdmin = await User.findOne({ role: "admin", status: "active" })
        .select("_id email")
        .session(session)
        .lean()
        .exec();
      if (existingActiveAdmin) {
        throw new Error("BOOTSTRAP_REFUSED_ACTIVE_ADMIN_EXISTS");
      }

      const existingByEmail = await User.findOne({ email: validated.email })
        .select("_id role status")
        .session(session)
        .exec();
      if (existingByEmail) {
        throw new Error("BOOTSTRAP_REFUSED_EMAIL_EXISTS");
      }

      const passwordHash = await hashPassword(validated.password);

      const [created] = await User.create(
        [
          {
            name: validated.name,
            email: validated.email,
            passwordHash,
            role: "admin",
            status: "active",
            authProviders: ["local"],
            isEmailVerified: true,
            mustChangePassword: false,
            failedLoginCount: 0,
            tokenVersion: 0,
          },
        ],
        { session },
      );

      if (!created) {
        throw new Error("Failed to create admin user.");
      }

      await AuditLog.create(
        [
          {
            action: AUTH_AUDIT_ACTIONS.bootstrapAdmin,
            actorRole: "system",
            entityType: "user",
            entityId: String(created._id),
            summary: "Initial admin account bootstrapped",
            metadata: { role: "admin" },
          },
        ],
        { session },
      );

      return { email: String(created.email), userId: String(created._id) };
    });

    return result;
  } finally {
    if (shouldManageConnection) {
      await disconnectDatabase();
    }
  }
};

const run = async (): Promise<void> => {
  try {
    const result = await bootstrapAdmin();
    // Never print the password.
    console.log(`Admin bootstrap completed for ${result.email} (id: ${result.userId}).`);
    process.exit(0);
  } catch (error) {
    const message =
      error instanceof Error && error.message === "BOOTSTRAP_REFUSED_ACTIVE_ADMIN_EXISTS"
        ? "Bootstrap refused: an active admin account already exists."
        : error instanceof Error && error.message === "BOOTSTRAP_REFUSED_EMAIL_EXISTS"
          ? "Bootstrap refused: a user with this email already exists."
          : error instanceof Error
            ? error.message
            : "Bootstrap failed.";

    // Never print raw input/password; only safe messages.
    console.error(`Admin bootstrap failed: ${message}`);
    process.exit(1);
  }
};

const isDirectRun = (): boolean => {
  const argv1 = process.argv[1];
  if (!argv1) return false;
  return argv1.replace(/\\/g, "/").endsWith("/src/scripts/bootstrap-admin.ts") || argv1.replace(/\\/g, "/").endsWith("/dist/scripts/bootstrap-admin.js");
};

if (isDirectRun()) {
  void run();
}
