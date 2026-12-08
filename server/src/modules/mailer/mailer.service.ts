import nodemailer from "nodemailer";
import { env, isPasswordResetMailerConfigured } from "../../config/env";
import { AppError } from "../../errors/AppError";
import { HTTP_STATUS } from "../../constants/http-status";
import { buildPasswordResetEmailTemplate } from "./password-reset.template";
import type {
  MailTransport,
  PasswordResetMailer,
  PasswordResetMailerConfig,
  PasswordResetMailerDependencies,
} from "./mailer.types";

export const PASSWORD_RESET_MAILER_UNAVAILABLE_MESSAGE = "Password reset is temporarily unavailable";

export const getPasswordResetMailerConfig = (): PasswordResetMailerConfig | null => {
  if (!isPasswordResetMailerConfigured(env)) return null;
  const host = env.SMTP_HOST;
  const port = env.SMTP_PORT;
  const from = env.SMTP_FROM;
  if (!host || !port || !from) return null;

  const config: PasswordResetMailerConfig = {
    host,
    port,
    secure: env.SMTP_SECURE,
    from,
  };

  if (env.SMTP_USER && env.SMTP_PASS) {
    config.user = env.SMTP_USER;
    config.pass = env.SMTP_PASS;
  }

  return config;
};

export const buildPasswordResetUrl = (baseUrl: string, rawToken: string): string => {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new AppError("Password reset configuration is invalid", HTTP_STATUS.SERVICE_UNAVAILABLE, {
      code: "PASSWORD_RESET_CONFIG_INVALID",
      isOperational: true,
    });
  }

  // Never allow callers to inject/reset other params from untrusted values.
  url.searchParams.set("token", rawToken);
  return url.toString();
};

const toSmtpTransport = (config: PasswordResetMailerConfig): MailTransport =>
  nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    ...(config.user && config.pass
      ? {
          auth: {
            user: config.user,
            pass: config.pass,
          },
        }
      : {}),
  });

export const createPasswordResetMailer = (
  deps: PasswordResetMailerDependencies = {},
): PasswordResetMailer => {
  const resolveConfig = (): PasswordResetMailerConfig | null =>
    deps.config === undefined ? getPasswordResetMailerConfig() : deps.config;

  const resolveTransport = (config: PasswordResetMailerConfig | null): MailTransport | null => {
    if (deps.transport) return deps.transport;
    return config ? toSmtpTransport(config) : null;
  };

  return {
    isConfigured(): boolean {
      const config = resolveConfig();
      return Boolean(config && resolveTransport(config));
    },

    assertConfigured(): void {
      if (this.isConfigured()) return;
      throw new AppError(PASSWORD_RESET_MAILER_UNAVAILABLE_MESSAGE, HTTP_STATUS.SERVICE_UNAVAILABLE, {
        code: "PASSWORD_RESET_MAILER_UNAVAILABLE",
        isOperational: true,
      });
    },

    async sendPasswordResetEmail(input): Promise<void> {
      const config = resolveConfig();
      const transport = resolveTransport(config);
      if (!config || !transport) {
        throw new AppError(PASSWORD_RESET_MAILER_UNAVAILABLE_MESSAGE, HTTP_STATUS.SERVICE_UNAVAILABLE, {
          code: "PASSWORD_RESET_MAILER_UNAVAILABLE",
          isOperational: true,
        });
      }

      const template = buildPasswordResetEmailTemplate({
        resetUrl: input.resetUrl,
        expiresInMinutes: input.expiresInMinutes,
        appName: env.APP_NAME,
      });

      await transport.sendMail({
        from: config.from,
        to: input.to,
        subject: template.subject,
        text: template.text,
        html: template.html,
      });
    },
  };
};

export const passwordResetMailer = createPasswordResetMailer();
