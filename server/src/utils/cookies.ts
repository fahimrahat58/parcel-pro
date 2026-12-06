import type { CookieOptions, Response } from "express";
import { env } from "../config";

export const getRefreshCookieOptions = (): CookieOptions => {
  const options: CookieOptions = {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: "/api/v1/auth",
    maxAge: env.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
  };
  if (env.COOKIE_DOMAIN) {
    options.domain = env.COOKIE_DOMAIN;
  }
  return options;
};

export const getCsrfCookieOptions = (): CookieOptions => {
  const options: CookieOptions = {
    httpOnly: false,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: "/",
    maxAge: env.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
  };
  if (env.COOKIE_DOMAIN) {
    options.domain = env.COOKIE_DOMAIN;
  }
  return options;
};

const getClearCookieOptions = (options: CookieOptions): CookieOptions => {
  // clearCookie must receive the same matching attributes (path/domain/secure/
  // sameSite/httpOnly) but must not carry a positive maxAge.
  const { maxAge: _maxAge, ...clearOptions } = options;
  return clearOptions;
};

export interface AuthCookieTokens {
  refreshToken: string;
  csrfToken: string;
}

export const setAuthCookies = (res: Response, tokens: AuthCookieTokens): void => {
  res.cookie(env.REFRESH_TOKEN_COOKIE_NAME, tokens.refreshToken, getRefreshCookieOptions());
  res.cookie(env.CSRF_COOKIE_NAME, tokens.csrfToken, getCsrfCookieOptions());
};

export const clearAuthCookies = (res: Response): void => {
  res.clearCookie(env.REFRESH_TOKEN_COOKIE_NAME, getClearCookieOptions(getRefreshCookieOptions()));
  res.clearCookie(env.CSRF_COOKIE_NAME, getClearCookieOptions(getCsrfCookieOptions()));
};
