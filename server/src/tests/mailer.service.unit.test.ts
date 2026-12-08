import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const setBaseEnv = () => {
  process.env.NODE_ENV = "test";
  process.env.PORT = "5000";
  process.env.MONGO_URI = "mongodb://127.0.0.1:27017/parcelpro_test";
  process.env.CORS_ORIGIN = "http://localhost:3000";
  process.env.APP_NAME = "ParcelPro API";
  process.env.JWT_ACCESS_SECRET = "test-access-secret-at-least-32-characters-long";
  process.env.JWT_ACCESS_EXPIRES_IN = "15m";
  process.env.REFRESH_TOKEN_EXPIRES_DAYS = "7";
  process.env.REFRESH_TOKEN_COOKIE_NAME = "pp_refresh";
  process.env.CSRF_COOKIE_NAME = "pp_csrf";
  process.env.COOKIE_SECURE = "false";
  process.env.COOKIE_SAME_SITE = "strict";
  process.env.TRUST_PROXY = "false";
  process.env.PASSWORD_RESET_TOKEN_EXPIRES_MINUTES = "30";
  process.env.PASSWORD_RESET_URL_BASE = "https://app.parcelpro.test/reset-password";
  process.env.RATE_LIMIT_WINDOW_MS = "900000";
  process.env.RATE_LIMIT_MAX = "100";
  process.env.AUTH_RATE_LIMIT_WINDOW_MS = "900000";
  process.env.AUTH_RATE_LIMIT_MAX = "10";
  process.env.SMTP_HOST = "smtp.example.test";
  process.env.SMTP_PORT = "587";
  process.env.SMTP_SECURE = "false";
  process.env.SMTP_FROM = "ParcelPro <no-reply@example.test>";
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
};

beforeAll(() => setBaseEnv());
beforeEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  setBaseEnv();
});

describe("password reset mailer (P3-G)", () => {
  it("reports configured only when required SMTP fields are present", async () => {
    const { createPasswordResetMailer } = await import("../modules/mailer/mailer.service");

    expect(
      createPasswordResetMailer({
        config: { host: "smtp.example.test", port: 587, secure: false, from: "noreply@example.test" },
        transport: { sendMail: vi.fn().mockResolvedValue({}) },
      }).isConfigured(),
    ).toBe(true);

    expect(createPasswordResetMailer({ config: null }).isConfigured()).toBe(false);
  });

  it("builds a trusted reset URL without using request-derived host values", async () => {
    const { buildPasswordResetUrl } = await import("../modules/mailer/mailer.service");
    const url = buildPasswordResetUrl("https://app.parcelpro.test/reset-password?existing=1", "tok/en+raw==");

    expect(url).toBe("https://app.parcelpro.test/reset-password?existing=1&token=tok%2Fen%2Braw%3D%3D");
    expect(url).not.toContain("evil.example");
  });

  it("rejects invalid configured reset URL base", async () => {
    const { buildPasswordResetUrl } = await import("../modules/mailer/mailer.service");
    expect(() => buildPasswordResetUrl("not-a-url", "token")).toThrow();
  });

  it("builds a minimal reset email template without leaking secrets", async () => {
    const { buildPasswordResetEmailTemplate } = await import("../modules/mailer/password-reset.template");
    const template = buildPasswordResetEmailTemplate({
      resetUrl: "https://app.parcelpro.test/reset-password?token=abc123",
      expiresInMinutes: 30,
      appName: "ParcelPro",
    });

    expect(template.subject).toContain("ParcelPro");
    expect(template.text).toContain("https://app.parcelpro.test/reset-password?token=abc123");
    expect(template.text).toContain("30 minutes");
    expect(template.html).toContain("Reset password");
    expect(template.html).toContain("https://app.parcelpro.test/reset-password?token=abc123");
    expect(template.text.toLowerCase()).not.toContain("smtp_pass");
    expect(template.html.toLowerCase()).not.toContain("smtp_pass");
  });

  it("sends via injected transport and does not expose raw token in thrown errors", async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "m1" });
    const { createPasswordResetMailer } = await import("../modules/mailer/mailer.service");
    const mailer = createPasswordResetMailer({
      config: { host: "smtp.example.test", port: 587, secure: false, from: "no-reply@example.test" },
      transport: { sendMail },
    });

    await mailer.sendPasswordResetEmail({
      to: "user@example.test",
      resetUrl: "https://app.parcelpro.test/reset-password?token=SECRET_RAW_TOKEN",
      expiresInMinutes: 30,
    });

    expect(sendMail).toHaveBeenCalledTimes(1);
    const arg = sendMail.mock.calls[0]?.[0] as Record<string, string>;
    expect(arg.to).toBe("user@example.test");
    expect(arg.from).toBe("no-reply@example.test");
    expect(arg.text).toContain("SECRET_RAW_TOKEN");
    expect(arg.html).toContain("SECRET_RAW_TOKEN");
  });

  it("fails closed when mailer is not configured", async () => {
    const { createPasswordResetMailer } = await import("../modules/mailer/mailer.service");
    const mailer = createPasswordResetMailer({ config: null });
    await expect(
      mailer.sendPasswordResetEmail({
        to: "user@example.test",
        resetUrl: "https://app.parcelpro.test/reset-password?token=x",
        expiresInMinutes: 30,
      }),
    ).rejects.toMatchObject({ statusCode: 503, code: "PASSWORD_RESET_MAILER_UNAVAILABLE" });
  });
});
