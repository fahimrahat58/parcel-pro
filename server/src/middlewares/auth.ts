import type { NextFunction, Request, Response } from "express";
import type { UserRole } from "../constants/auth";
import { HTTP_STATUS } from "../constants/http-status";
import { AppError } from "../errors/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { verifyAccessToken } from "../utils/jwt";
import { userService, type SafeUserRecord } from "../modules/users/user.service";

export interface AuthContext {
  userId: string;
  role: UserRole;
  tokenVersion: number;
  user: SafeUserRecord;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

const authRequired = (): AppError =>
  new AppError("Authentication required", HTTP_STATUS.UNAUTHORIZED, { code: "AUTH_REQUIRED" });

const invalidAccessToken = (): AppError =>
  new AppError("Invalid or expired access token", HTTP_STATUS.UNAUTHORIZED, {
    code: "ACCESS_TOKEN_INVALID",
  });

export const requireAuth = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const header = req.get("authorization");
    if (!header || !/^Bearer\s+/i.test(header)) {
      throw authRequired();
    }

    const token = header.replace(/^Bearer\s+/i, "").trim();
    if (!token) throw authRequired();

    let claims;
    try {
      claims = verifyAccessToken(token);
    } catch {
      throw invalidAccessToken();
    }

    const user = await userService.findById(claims.sub);
    if (!user) throw invalidAccessToken();

    if (user.status !== "active") {
      throw new AppError("Account is not available", HTTP_STATUS.FORBIDDEN, {
        code: "ACCOUNT_NOT_ACTIVE",
      });
    }

    if (user.tokenVersion !== claims.tokenVersion) {
      throw new AppError("Access token has been invalidated", HTTP_STATUS.UNAUTHORIZED, {
        code: "ACCESS_TOKEN_INVALIDATED",
      });
    }

    req.auth = {
      userId: String(user._id),
      role: user.role,
      tokenVersion: user.tokenVersion,
      user,
    };

    next();
  },
);

export const requireCustomer = (req: Request, _res: Response, next: NextFunction): void => {
  if (!req.auth) {
    next(authRequired());
    return;
  }

  if (req.auth.role !== "customer") {
    next(
      new AppError("Customer account required", HTTP_STATUS.FORBIDDEN, {
        code: "CUSTOMER_ACCOUNT_REQUIRED",
      }),
    );
    return;
  }

  next();
};
