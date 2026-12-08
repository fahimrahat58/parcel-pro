export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface MailSendResult {
  messageId?: string;
}

export interface MailTransport {
  sendMail(message: MailMessage & { from: string }): Promise<MailSendResult>;
}

export interface PasswordResetMailerConfig {
  host: string;
  port: number;
  secure: boolean;
  from: string;
  user?: string;
  pass?: string;
}

export interface PasswordResetMailer {
  isConfigured(): boolean;
  assertConfigured(): void;
  sendPasswordResetEmail(input: { to: string; resetUrl: string; expiresInMinutes: number }): Promise<void>;
}

export type PasswordResetMailerDependencies = {
  transport?: MailTransport;
  config?: PasswordResetMailerConfig | null;
  now?: () => Date;
};
