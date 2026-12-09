import type { UserRole } from "@/types/api";

/** Landing route for each authenticated role. */
export function getDefaultRoute(role: UserRole): string {
  if (role === "admin") return "/admin";
  if (role === "operator") return "/operator";
  return "/dashboard";
}
