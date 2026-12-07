export interface PaginationInfo {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export type TenantRole = "owner" | "manager" | "counter" | "technician" | "viewer";
export type PlatformRole = "platform_owner";
export type RiskLevel = "very_high" | "high" | "moderate" | "low_moderate" | "low";
export type VisitStatus =
  | "checked_in"
  | "awaiting_inspection"
  | "in_inspection"
  | "awaiting_signoff"
  | "complete"
  | "cancelled";

export interface MembershipSummary {
  tenantId: number;
  tenantSlug: string;
  tenantName: string;
  role: TenantRole;
}

export interface AuthUser {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  platformRole: PlatformRole | null;
  role: TenantRole | null;
  tenantId: number | null;
  tenantSlug: string | null;
  tenantName: string | null;
  memberships: MembershipSummary[];
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface FailEstimate {
  modelYear: number;
  subject: boolean;
  testType: "BAR-97" | "OIS" | null;
  failRatePct: number | null;
  riskLevel: RiskLevel | null;
  matchedYear: number | null;
  exact: boolean;
  note: string;
}

export interface GridResponse<T> {
  data: T[];
  pagination: PaginationInfo;
}

export interface DashboardBayCar {
  id: number;
  plate: string;
  status: string;
  checkedInAt: string;
  firstName: string;
  lastName: string;
  result: string | null;
}

export interface DashboardSummary {
  checkedInToday: number;
  awaitingInspection: number;
  openReminders: number;
  draftReceipts: number;
  bay?: DashboardBayCar[];
  stuck?: { noSales: number; pendingDiscounts: number; remindersDue: number } | null;
}

export interface ReportSummary extends DashboardSummary {
  customers: number;
  vehicles: number;
  visits: number;
  issuedReceiptsCents: number;
}
