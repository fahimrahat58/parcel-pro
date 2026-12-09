import type { NextFunction, Request, Response } from "express";
import type { UserRole } from "../constants/auth";
import { HTTP_STATUS } from "../constants/http-status";
import { AppError } from "../errors/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { verifyAccessToken } from "../utils/jwt";
import { branchService } from "../modules/branches/branch.service";
import { userService, type SafeUserRecord } from "../modules/users/user.service";
import { sessionService } from "../modules/sessions/session.service";

export interface AuthContext {
  userId: string;
  role: UserRole;
  tokenVersion: number;
  sessionId: string;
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

    // `sid` is required by verifyAccessToken and must be a real, active session
    // belonging to the JWT subject. Never accept session IDs from request input.
    const session = await sessionService.validateActiveSessionById(claims.sid, claims.sub);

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
      sessionId: String(session._id),
      user,
    };

    next();
  },
);

const forbidden = (message: string, code: string): AppError =>
  new AppError(message, HTTP_STATUS.FORBIDDEN, { code });

export const requireRole = (...roles: UserRole[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(authRequired());
      return;
    }
    if (!roles.includes(req.auth.role)) {
      next(forbidden("Insufficient permissions", "FORBIDDEN"));
      return;
    }
    next();
  };
};

export const requireCustomer = (req: Request, _res: Response, next: NextFunction): void => {
  if (!req.auth) {
    next(authRequired());
    return;
  }

  if (req.auth.role !== "customer") {
    next(forbidden("Customer account required", "CUSTOMER_ACCOUNT_REQUIRED"));
    return;
  }

  next();
};

export const requireAdmin = (req: Request, _res: Response, next: NextFunction): void => {
  if (!req.auth) {
    next(authRequired());
    return;
  }
  if (req.auth.role !== "admin") {
    next(forbidden("Admin account required", "ADMIN_ACCOUNT_REQUIRED"));
    return;
  }
  next();
};

export const requireOperator = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (!req.auth) {
      throw authRequired();
    }
    if (req.auth.role !== "operator") {
      throw forbidden("Operator account required", "OPERATOR_ACCOUNT_REQUIRED");
    }

    // Fail closed: operator must have a stored branch assignment AND the real
    // Branch module must validate that the branch exists and is active.
    // Never trust branch from request body/query/params; use authenticated DB user context.
    const branchId = req.auth.user.branchId;
    if (!branchId) {
      throw forbidden("Operator branch assignment is required", "OPERATOR_BRANCH_REQUIRED");
    }

    await branchService.assertActiveBranchForOperatorAuth(branchId);
    next();
  },
);
