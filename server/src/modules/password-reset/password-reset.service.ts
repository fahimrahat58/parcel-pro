import { Types } from "mongoose";
import { AUTH_CONSTANTS } from "../../constants/auth";
import { AppError } from "../../errors/AppError";
import { HTTP_STATUS } from "../../constants/http-status";
import { assertValidObjectId } from "../../utils/object-id";
import { generateOpaqueToken, sha256 } from "../../utils/security";
import { PasswordResetToken } from "./password-reset.model";
import type { IPasswordResetToken } from "./password-reset.interface";
import type { PasswordResetPurpose } from "./password-reset.constant";

export interface CreatePasswordResetTokenInput {
  userId: string | Types.ObjectId;
  purpose: PasswordResetPurpose;
  expiresAt: Date;
  requestedBy?: string | Types.ObjectId;
  requestedIp?: string;
  userAgent?: string;
  now?: Date;
}

export interface CreatedPasswordResetToken {
  token: string; // plaintext returned to caller for delivery; NEVER persisted
  record: IPasswordResetToken & { _id: Types.ObjectId };
}

export interface ConsumePasswordResetTokenInput {
  token: string;
  purpose: PasswordResetPurpose;
  now?: Date;
}

const toObjectId = (id: string | Types.ObjectId, field = "id"): Types.ObjectId =>
  typeof id === "string" ? assertValidObjectId(id, field) : id;

export class PasswordResetTokenService {
  async createToken(input: CreatePasswordResetTokenInput): Promise<CreatedPasswordResetToken> {
    const now = input.now ?? new Date();
    if (input.expiresAt.getTime() <= now.getTime()) {
      throw new AppError("Reset token expiry must be in the future", HTTP_STATUS.BAD_REQUEST, {
        code: "INVALID_TOKEN_EXPIRY",
      });
    }

    const token = generateOpaqueToken(
      input.purpose === "staff_invite"
        ? AUTH_CONSTANTS.staffInviteTokenBytes
        : AUTH_CONSTANTS.passwordResetTokenBytes,
    );
    const tokenHash = sha256(token);

    const [record] = await PasswordResetToken.create([
      {
        userId: toObjectId(input.userId, "userId"),
        tokenHash,
        purpose: input.purpose,
        expiresAt: input.expiresAt,
        ...(input.requestedBy ? { requestedBy: toObjectId(input.requestedBy, "requestedBy") } : {}),
        ...(input.requestedIp ? { requestedIp: input.requestedIp } : {}),
        ...(input.userAgent ? { userAgent: input.userAgent } : {}),
      },
    ]);
    if (!record) {
      throw new AppError("Failed to create password reset token", HTTP_STATUS.INTERNAL_SERVER_ERROR, {
        code: "PASSWORD_RESET_TOKEN_CREATE_FAILED",
      });
    }

    return { token, record: record.toObject() as IPasswordResetToken & { _id: Types.ObjectId } };
  }

  async findValidTokenByToken(token: string, purpose: PasswordResetPurpose, now = new Date()) {
    const tokenHash = sha256(token);
    return PasswordResetToken.findOne({
      tokenHash,
      purpose,
      usedAt: { $exists: false },
      invalidatedAt: { $exists: false },
      expiresAt: { $gt: now },
    })
      .select("+tokenHash")
      .exec();
  }

  async consumeToken(input: ConsumePasswordResetTokenInput) {
    const now = input.now ?? new Date();
    const tokenHash = sha256(input.token);

    // Atomic one-time use: only an unused, uninvalidated, unexpired token can be consumed.
    const consumed = await PasswordResetToken.findOneAndUpdate(
      {
        tokenHash,
        purpose: input.purpose,
        usedAt: { $exists: false },
        invalidatedAt: { $exists: false },
        expiresAt: { $gt: now },
      },
      { $set: { usedAt: now } },
      { new: true },
    ).exec();

    if (!consumed) {
      // Distinguish "not found/invalid" generically to avoid leaking token state.
      throw new AppError("Reset token is invalid, expired, or already used", HTTP_STATUS.BAD_REQUEST, {
        code: "INVALID_RESET_TOKEN",
      });
    }

    return consumed;
  }

  async invalidateOutstandingTokensForUser(
    userId: string | Types.ObjectId,
    purpose: PasswordResetPurpose,
    now = new Date(),
  ): Promise<number> {
    const res = await PasswordResetToken.updateMany(
      {
        userId: toObjectId(userId, "userId"),
        purpose,
        usedAt: { $exists: false },
        invalidatedAt: { $exists: false },
        expiresAt: { $gt: now },
      },
      { $set: { invalidatedAt: now } },
    ).exec();
    return res.modifiedCount;
  }
}

export const passwordResetTokenService = new PasswordResetTokenService();
