/**
 * Registration responses are deliberately generic and identical for both new
 * and duplicate emails so the endpoint cannot be used for account enumeration.
 */
export const REGISTER_GENERIC_MESSAGE = "Registration successful. You can now sign in.";

export const INVALID_CREDENTIALS_MESSAGE = "Invalid email or password";

export const ACCOUNT_NOT_ACTIVE_MESSAGE = "Account is not available";

export const AUTH_AUDIT_ACTIONS = {
  register: "auth.register",
  registerDuplicate: "auth.register_duplicate",
  login: "auth.login",
  loginFailed: "auth.login_failed",
  googleLogin: "auth.google_login",
  googleLoginFailed: "auth.google_login_failed",
  googleRegister: "auth.google_register",
  googleLink: "auth.google_link",
  staffLogin: "auth.staff_login",
  staffLoginFailed: "auth.staff_login_failed",
  refresh: "auth.refresh",
  refreshFailed: "auth.refresh_failed",
  logout: "auth.logout",
  logoutAll: "auth.logout_all",
  bootstrapAdmin: "auth.bootstrap_admin",
  passwordResetRequested: "auth.password_reset_requested",
  passwordResetCompleted: "auth.password_reset_completed",
  passwordResetFailed: "auth.password_reset_failed",
  passwordResetDeliveryFailed: "auth.password_reset_delivery_failed",
} as const;

export const OPERATOR_BRANCH_VALIDATION_UNAVAILABLE_MESSAGE =
  "Operator authentication is unavailable until branch assignment is validated";

export const GOOGLE_AUTH_INVALID_MESSAGE = "Google authentication failed";
export const GOOGLE_AUTH_NOT_CONFIGURED_MESSAGE = "Google authentication is not configured";

export const PASSWORD_RESET_REQUEST_GENERIC_MESSAGE = "If an account matches, a password reset link has been sent.";
export const PASSWORD_RESET_SUCCESS_MESSAGE = "Password reset successful. Please sign in.";
export const PASSWORD_RESET_INVALID_TOKEN_MESSAGE = "Reset token is invalid or has expired.";
