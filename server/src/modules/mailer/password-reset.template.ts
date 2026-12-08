type PasswordResetTemplateInput = {
  resetUrl: string;
  expiresInMinutes: number;
  appName?: string;
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const buildPasswordResetEmailTemplate = (
  input: PasswordResetTemplateInput,
): { subject: string; text: string; html: string } => {
  const appName = input.appName?.trim() || "ParcelPro";
  const minutes = Math.max(1, Math.floor(input.expiresInMinutes));
  const safeUrl = input.resetUrl;
  const safeUrlHtml = escapeHtml(safeUrl);
  const subject = `${appName} password reset`;
  const text = [
    `${appName} password reset`,
    "",
    "We received a request to reset your password.",
    `This link expires in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    "",
    "Reset your password using this link:",
    safeUrl,
    "",
    "If you did not request this, you can ignore this email.",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:24px;font-family:Arial,Helvetica,sans-serif;background:#f6f7f9;color:#111;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:8px;padding:24px;">
      <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;">${escapeHtml(appName)} password reset</h1>
      <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">We received a request to reset your password.</p>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;">This link expires in ${minutes} minute${minutes === 1 ? "" : "s"}.</p>
      <p style="margin:0 0 20px;">
        <a href="${safeUrlHtml}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:6px;font-size:14px;">Reset password</a>
      </p>
      <p style="margin:0 0 8px;font-size:12px;line-height:1.6;color:#444;">If the button does not work, copy and paste this link into your browser:</p>
      <p style="margin:0 0 16px;font-size:12px;line-height:1.6;word-break:break-all;"><a href="${safeUrlHtml}" style="color:#0f766e;">${safeUrlHtml}</a></p>
      <p style="margin:0;font-size:12px;line-height:1.6;color:#555;">If you did not request this, you can ignore this email.</p>
    </div>
  </body>
</html>`;

  return { subject, text, html };
};
