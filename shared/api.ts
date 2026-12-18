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

// ── Gomez Report Hub (AutoCheck vehicle history) ─────────────────────────────
// The hub copies AutoCheck text exactly as shown. Every field is nullable: null = not on the page.

export type HubJobStatus = "queued" | "claimed" | "completed" | "failed" | "expired" | "cancelled";

export interface HubReportJob {
  jobId: string | null;
  status: HubJobStatus;
  attempts?: number | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  reportId?: string | null;
  queuePosition?: number | null;
  etaSeconds?: number | null;
  merged?: boolean | null;
  reused?: boolean | null;
  requestedAt?: string | null;
  claimedAt?: string | null;
  completedAt?: string | null;
  deadlineAt?: string | null;
}

export interface AutoCheckEvent {
  date: string | null;
  location: string | null;
  odometer: string | number | null;
  source: string | null;
  details: string | null;
}

export interface AutoCheckInspection {
  date: string | null;
  odometer: number | null;
  result: "pass" | "fail" | "other" | null;
}

export interface AutoCheckVehicle {
  year: string | number | null;
  make: string | null;
  model: string | null;
  trim: string | null;
  description: string | null;
  class: string | null;
  countryOfAssembly: string | null;
  estimatedInService: string | null;
  vehicleUse: string | null;
  lastReportedOdometer: string | number | null;
}

export interface AutoCheckScore {
  value: number | null;
  rangeLow: number | null;
  rangeHigh: number | null;
}

export interface AutoCheckFlags {
  score: number | null;
  scoreRange: { low: number | null; high: number | null } | null;
  titleBrandClean: boolean | null;
  lienReported: boolean | null;
  rentalUse: boolean | null;
  accidentReported: boolean | null;
  structuralDamage: boolean | null;
  airbagDeployed: boolean | null;
  openRecall: boolean | null;
  odometerIssue: boolean | null;
  buybackEligible: boolean | null;
}

export interface AutoCheckReport {
  reportId: string | null;
  schemaVersion: string | null;
  data: {
    vin: string | null;
    pulledAt: string | null;
    reportDate: string | null;
    noRecords: boolean | null;
    vehicle: Partial<AutoCheckVehicle> | null;
    score: Partial<AutoCheckScore> | null;
    glance: Record<string, unknown> | null;
    damage: Record<string, unknown> | null;
    odometerChecks: Record<string, unknown> | null;
    events: Partial<AutoCheckEvent>[] | null;
    inspections: Partial<AutoCheckInspection>[] | null;
    sections: Record<string, unknown> | null;
  } | null;
  flags: Partial<AutoCheckFlags> | null;
  signals: Record<string, unknown> | null;
}

export type VehicleReportStatus = "pending" | "ready" | "failed" | "purged";

export interface VehicleReportRow {
  id: number;
  mode: "sandbox" | "live";
  vin: string;
  consent_name: string;
  status: VehicleReportStatus;
  job_status: HubJobStatus | null;
  error_code: string | null;
  eta_seconds: number | null;
  expires_at: string;
  created_at: string;
  completed_at: string | null;
  first_name?: string | null;
  last_name?: string | null;
}

export interface VehicleReportDetail {
  report: VehicleReportRow;
  /** Structured AutoCheck data for live reports once ready. Sandbox reports only print. */
  data: AutoCheckReport | null;
}
