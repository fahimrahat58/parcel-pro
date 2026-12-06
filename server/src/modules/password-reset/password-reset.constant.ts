export const PASSWORD_RESET_PURPOSES = ["password_reset", "staff_invite"] as const;
export type PasswordResetPurpose = (typeof PASSWORD_RESET_PURPOSES)[number];
