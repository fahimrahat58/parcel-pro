import { OAuth2Client, type TokenPayload } from "google-auth-library";
import { env } from "../../config";
import { AppError } from "../../errors/AppError";
import { HTTP_STATUS } from "../../constants/http-status";
import { normalizeEmail } from "../../utils/security";
import { GOOGLE_AUTH_INVALID_MESSAGE, GOOGLE_AUTH_NOT_CONFIGURED_MESSAGE } from "./auth.constant";

export interface VerifiedGoogleIdentity {
  subject: string;
  email: string;
  emailVerified: true;
}

type VerifyIdTokenFn = (input: { idToken: string; audience: string }) => Promise<{ getPayload(): TokenPayload | undefined }>;

const defaultClient = new OAuth2Client();

const getVerifier = (): VerifyIdTokenFn => {
  // Narrow seam for tests; production uses google-auth-library.
  const maybe = (globalThis as { __parcelproVerifyGoogleIdToken?: VerifyIdTokenFn }).__parcelproVerifyGoogleIdToken;
  return typeof maybe === "function" ? maybe : defaultClient.verifyIdToken.bind(defaultClient);
};

const invalidGoogleToken = (): AppError =>
  new AppError(GOOGLE_AUTH_INVALID_MESSAGE, HTTP_STATUS.UNAUTHORIZED, {
    code: "GOOGLE_AUTH_INVALID",
  });

const isAcceptedIssuer = (iss: unknown): boolean => iss === "accounts.google.com" || iss === "https://accounts.google.com";

export const verifyGoogleIdToken = async (idToken: string): Promise<VerifiedGoogleIdentity> => {
  const audience = env.GOOGLE_CLIENT_ID?.trim();
  if (!audience) {
    throw new AppError(GOOGLE_AUTH_NOT_CONFIGURED_MESSAGE, HTTP_STATUS.SERVICE_UNAVAILABLE, {
      code: "GOOGLE_AUTH_NOT_CONFIGURED",
      isOperational: true,
    });
  }

  let payload: TokenPayload | undefined;
  try {
    const ticket = await getVerifier()({ idToken, audience });
    payload = ticket.getPayload();
  } catch (error) {
    // Server-side diagnostic only; never log the raw token or full claim payload.
    const reason = error instanceof Error ? error.message : "unknown_error";
    console.warn("[auth.google] Google ID token verification rejected", { reason });
    throw invalidGoogleToken();
  }

  if (!payload) throw invalidGoogleToken();

  const subject = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const email = typeof payload.email === "string" ? normalizeEmail(payload.email) : "";
  const emailVerified = payload.email_verified === true;
  const issuerOk = isAcceptedIssuer(payload.iss);

  // google-auth-library verifies signature/expiry/audience; we enforce required claims and issuer.
  if (!subject || !email || !emailVerified || !issuerOk) {
    throw invalidGoogleToken();
  }

  return { subject, email, emailVerified: true };
};
