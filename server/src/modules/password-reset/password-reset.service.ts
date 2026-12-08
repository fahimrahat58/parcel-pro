import { Types, type ClientSession } from "mongoose";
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

type PasswordResetTokenSessionOptions = {
  session?: ClientSession;
};

const toObjectId = (id: string | Types.ObjectId, field = "id"): Types.ObjectId =>
  typeof id === "string" ? assertValidObjectId(id, field) : id;

const isActiveTokenFilter = (purpose: PasswordResetPurpose, now: Date) => ({
  purpose,
  usedAt: { $exists: false },
  invalidatedAt: { $exists: false },
  expiresAt: { $gt: now },
});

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

  async createTokenInTransaction(
    input: CreatePasswordResetTokenInput,
    options: PasswordResetTokenSessionOptions & { session: ClientSession },
  ): Promise<CreatedPasswordResetToken> {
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

    const [record] = await PasswordResetToken.create(
      [
        {
          userId: toObjectId(input.userId, "userId"),
          tokenHash,
          purpose: input.purpose,
          expiresAt: input.expiresAt,
          ...(input.requestedBy ? { requestedBy: toObjectId(input.requestedBy, "requestedBy") } : {}),
          ...(input.requestedIp ? { requestedIp: input.requestedIp } : {}),
          ...(input.userAgent ? { userAgent: input.userAgent } : {}),
        },
      ],
      { session: options.session },
    );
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
      ...isActiveTokenFilter(purpose, now),
    })
      .select("+tokenHash")
      .exec();
  }

  async findCandidateByTokenHash(
    tokenHash: string,
    purpose: PasswordResetPurpose,
    options: PasswordResetTokenSessionOptions = {},
  ) {
    return PasswordResetToken.findOne({ tokenHash, purpose })
      .select("+tokenHash")
      .session(options.session ?? null)
      .exec();
  }

  async consumeToken(input: ConsumePasswordResetTokenInput) {
    const now = input.now ?? new Date();
    const tokenHash = sha256(input.token);

    // Atomic one-time use: only an unused, uninvalidated, unexpired token can be consumed.
    const consumed = await PasswordResetToken.findOneAndUpdate(
      {
        tokenHash,
        ...isActiveTokenFilter(input.purpose, now),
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

  async consumeTokenForUserInTransaction(input: {
    tokenHash: string;
    userId: string | Types.ObjectId;
    purpose: PasswordResetPurpose;
    now?: Date;
    session: ClientSession;
  }) {
    const now = input.now ?? new Date();
    return PasswordResetToken.findOneAndUpdate(
      {
        tokenHash: input.tokenHash,
        userId: toObjectId(input.userId, "userId"),
        ...isActiveTokenFilter(input.purpose, now),
      },
      { $set: { usedAt: now } },
      { new: true },
    )
      .session(input.session)
      .exec();
  }

  async invalidateOutstandingTokensForUser(
    userId: string | Types.ObjectId,
    purpose: PasswordResetPurpose,
    now = new Date(),
  ): Promise<number> {
    const res = await PasswordResetToken.updateMany(
      {
        userId: toObjectId(userId, "userId"),
        ...isActiveTokenFilter(purpose, now),
      },
      { $set: { invalidatedAt: now } },
    ).exec();
    return res.modifiedCount;
  }

  async invalidateOutstandingTokensForUserInTransaction(input: {
    userId: string | Types.ObjectId;
    purpose: PasswordResetPurpose;
    now?: Date;
    session: ClientSession;
    excludeTokenId?: string | Types.ObjectId;
  }): Promise<number> {
    const now = input.now ?? new Date();
    const filter: Record<string, unknown> = {
      userId: toObjectId(input.userId, "userId"),
      ...isActiveTokenFilter(input.purpose, now),
    };
    if (input.excludeTokenId) {
      filter._id = { $ne: toObjectId(input.excludeTokenId, "tokenId") };
    }

    const res = await PasswordResetToken.updateMany(filter, { $set: { invalidatedAt: now } })
      .session(input.session)
      .exec();
    return res.modifiedCount;
  }

  async invalidateTokenById(input: {
    tokenId: string | Types.ObjectId;
    now?: Date;
    session?: ClientSession;
  }): Promise<boolean> {
    const now = input.now ?? new Date();
    const res = await PasswordResetToken.updateOne(
      {
        _id: toObjectId(input.tokenId, "tokenId"),
        usedAt: { $exists: false },
        invalidatedAt: { $exists: false },
      },
      { $set: { invalidatedAt: now } },
      input.session ? { session: input.session } : undefined,
    ).exec();
    return res.modifiedCount > 0;
  }
}

export const passwordResetTokenService = new PasswordResetTokenService();
