import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import { env } from "../config";
import type { UserRole } from "../constants/auth";

export interface AccessTokenClaims {
  sub: string;
  role: UserRole;
  tokenVersion: number;
  sid: string;
  type: "access";
}

export interface SignAccessTokenInput {
  userId: string;
  role: UserRole;
  tokenVersion: number;
  sessionId: string;
}

const ACCESS_TOKEN_TYPE = "access";

type ExpiresIn = NonNullable<SignOptions["expiresIn"]>;

export const signAccessToken = (input: SignAccessTokenInput): string => {
  const payload: AccessTokenClaims = {
    sub: input.userId,
    role: input.role,
    tokenVersion: input.tokenVersion,
    sid: input.sessionId,
    type: ACCESS_TOKEN_TYPE,
  };

  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    algorithm: "HS256",
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as ExpiresIn,
  });
};

const isUserRole = (value: unknown): value is UserRole =>
  value === "customer" || value === "operator" || value === "admin";

export const verifyAccessToken = (token: string): AccessTokenClaims => {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] });

  if (typeof decoded === "string") {
    throw new Error("Invalid access token payload");
  }

  const payload = decoded as JwtPayload & Partial<AccessTokenClaims>;

  if (
    payload.type !== ACCESS_TOKEN_TYPE ||
    typeof payload.sub !== "string" ||
    !payload.sub ||
    !isUserRole(payload.role) ||
    typeof payload.tokenVersion !== "number" ||
    !Number.isInteger(payload.tokenVersion) ||
    payload.tokenVersion < 0 ||
    typeof payload.sid !== "string" ||
    !payload.sid
  ) {
    throw new Error("Invalid access token payload");
  }

  return {
    sub: payload.sub,
    role: payload.role,
    tokenVersion: payload.tokenVersion,
    sid: payload.sid,
    type: ACCESS_TOKEN_TYPE,
  };
};

export const getAccessTokenExpiresInSeconds = (): number => {
  // Decode a freshly issued token so the reported lifetime always matches the
  // configured expiry format (e.g. "15m", "900s", "1h").
  const token = jwt.sign({ type: ACCESS_TOKEN_TYPE }, env.JWT_ACCESS_SECRET, {
    algorithm: "HS256",
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as ExpiresIn,
  });
  const decoded = jwt.decode(token);

  if (!decoded || typeof decoded === "string" || typeof decoded.exp !== "number" || typeof decoded.iat !== "number") {
    return 0;
  }

  return Math.max(0, decoded.exp - decoded.iat);
};
