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
  staffLogin: "auth.staff_login",
  staffLoginFailed: "auth.staff_login_failed",
  refresh: "auth.refresh",
  refreshFailed: "auth.refresh_failed",
  logout: "auth.logout",
  logoutAll: "auth.logout_all",
  bootstrapAdmin: "auth.bootstrap_admin",
} as const;

export const OPERATOR_BRANCH_VALIDATION_UNAVAILABLE_MESSAGE =
  "Operator authentication is unavailable until branch assignment is validated";
