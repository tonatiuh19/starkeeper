export const TECHNICIAN_PATHS = [
  "/admin/check-in",
  "/admin/vehicles",
  "/admin/customers",
  "/admin/inspections",
  "/admin/history",
];

type Session = { platformRole?: string | null; role?: string | null } | null;

export function holdsShop(user: Session): boolean {
  return user?.platformRole === "platform_owner" || user?.role === "owner";
}

export function effectiveRole(user: Session, pinRole: string | null): string | null {
  // A personal email keeps its own menu. A PIN on that session cannot raise it.
  // The shop session (owner email, or the platform owner) follows the PIN.
  if (pinRole && holdsShop(user)) return pinRole;
  return user?.role ?? null;
}

export function canSwitchShop(user: Session, pinRole: string | null): boolean {
  if (!holdsShop(user)) return false;
  if (pinRole) return pinRole === "owner";
  return true;
}

export function technicianLimited(user: Session, pinRole: string | null): boolean {
  if (!pinRole && user?.platformRole === "platform_owner") return false;
  const role = effectiveRole(user, pinRole);
  return role === "technician" || role === "counter";
}

export function counterLive(user: Session, pinRole: string | null): boolean {
  if (technicianLimited(user, pinRole)) return true;
  return holdsShop(user) && !!pinRole && pinRole !== "owner";
}

export function pathAllowed(pathname: string, user: Session, pinRole: string | null): boolean {
  if (!technicianLimited(user, pinRole)) return true;
  if (pathname === "/admin") return true;
  return TECHNICIAN_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

