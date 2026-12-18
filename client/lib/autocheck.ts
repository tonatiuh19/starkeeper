import type { AutoCheckFlags } from "@shared/api";

/** Hub error codes grouped into what staff should read. Keys live under vehicleReport.errors.* */
export type HubErrorGroup =
  "noRecord" | "waiting" | "deadline" | "cancelled" | "generic";

const WAITING = new Set([
  "login_required",
  "mfa_required",
  "captcha",
  "session_expired",
]);

export function hubErrorGroup(code: string | null | undefined): HubErrorGroup {
  if (code === "vin_not_found" || code === "no_records") return "noRecord";
  if (code && WAITING.has(code)) return "waiting";
  if (code === "deadline_exceeded") return "deadline";
  if (code === "cancelled") return "cancelled";
  return "generic";
}

/** Whole minutes for the pending line. Never below 1 so it does not read as "done". */
export function etaMinutes(seconds: number | null | undefined): number | null {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds))
    return null;
  return Math.max(1, Math.ceil(seconds / 60));
}

/** For each flag, true is either good (clean title) or a concern (accident). */
export const AUTOCHECK_FLAGS: {
  key: Exclude<keyof AutoCheckFlags, "score" | "scoreRange">;
  goodWhen: boolean;
}[] = [
  { key: "titleBrandClean", goodWhen: true },
  { key: "accidentReported", goodWhen: false },
  { key: "structuralDamage", goodWhen: false },
  { key: "airbagDeployed", goodWhen: false },
  { key: "odometerIssue", goodWhen: false },
  { key: "lienReported", goodWhen: false },
  { key: "rentalUse", goodWhen: false },
  { key: "openRecall", goodWhen: false },
  { key: "buybackEligible", goodWhen: true },
];

export function flagTone(
  value: boolean | null | undefined,
  goodWhen: boolean,
): "good" | "concern" | "unknown" {
  if (value === null || value === undefined) return "unknown";
  return value === goodWhen ? "good" : "concern";
}
