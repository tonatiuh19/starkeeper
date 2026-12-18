/**
 * StarKeeper — Vercel serverless Express monolith.
 * Keep all runtime API logic inline in this file (no relative value imports).
 * `import type` from shared/ is allowed.
 */
import "dotenv/config";
import crypto from "crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import cors from "cors";
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import rateLimit from "express-rate-limit";
import { put as blobPut, del as blobDel, get as blobGet } from "@vercel/blob";
import fs from "fs";
import path from "path";
import jwt from "jsonwebtoken";
import mysql, {
  type Pool,
  type RowDataPacket,
  type ResultSetHeader,
} from "mysql2/promise";
import { Resend } from "resend";
import { z } from "zod";
import type {
  AuthUser,
  AutoCheckReport,
  AutoCheckScore,
  AutoCheckVehicle,
  HubJobStatus,
  HubReportJob,
  DashboardSummary,
  FailEstimate,
  MembershipSummary,
  PaginationInfo,
  PlatformRole,
  ReportSummary,
  RiskLevel,
  TenantRole,
  VisitStatus,
} from "../shared/api";

const APP_NAME = "StarKeeper";
const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const BAR_SOURCE = "BAR Smog Check Executive Summary Report 2025";

type FailRateRow = {
  model_year: number;
  test_type: "BAR-97" | "OIS";
  fail_rate_pct: number;
};

type JwtPayload = {
  sub: number;
  email: string;
  firstName: string;
  lastName: string;
  platformRole: PlatformRole | null;
  role: TenantRole | null;
  tenantId: number | null;
  tenantSlug: string | null;
  tenantName: string | null;
};

type AuthedRequest = Request & {
  auth?: JwtPayload;
  bearer?: string;
  pinRole?: TenantRole;
};

let pool: Pool | null = null;

function getPool(): Pool {
  if (pool) return pool;
  const ssl =
    process.env.DB_SSL === "false"
      ? undefined
      : { minVersion: "TLSv1.2" as const };
  pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 4000),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl,
    waitForConnections: true,
    connectionLimit: 8,
    enableKeepAlive: true,
    connectTimeout: 20_000,
    timezone: "Z",
  });
  return pool;
}

function jwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) throw new Error("JWT_SECRET is not set");
  return secret;
}

function notifySandbox(): boolean {
  if (process.env.VITEST === "true") return true;
  // Never log OTPs or skip reminders on production, even if the flag is left on.
  if (process.env.VERCEL_ENV === "production") return false;
  return process.env.NOTIFY_SANDBOX === "true";
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function qstr(value: unknown): string {
  if (Array.isArray(value)) return String(value[0] ?? "");
  if (value == null) return "";
  return String(value);
}

function friendlyDbError(error: unknown): { status: number; error: string } {
  const code = (error as { code?: string })?.code;
  if (code === "ER_DUP_ENTRY")
    return { status: 409, error: "That record already exists." };
  if (code === "ER_NO_REFERENCED_ROW_2" || code === "ER_ROW_IS_REFERENCED_2") {
    return { status: 400, error: "That record is linked to other data." };
  }
  console.error("[db]", error instanceof Error ? error.message : error);
  return { status: 500, error: "Something went wrong. Try again." };
}

export function classifyRisk(rate: number): RiskLevel {
  if (rate >= 18) return "very_high";
  if (rate >= 10) return "high";
  if (rate >= 6) return "moderate";
  if (rate >= 4) return "low_moderate";
  return "low";
}

/** Calendar date for a MySQL DATE. Uses local parts so a US timezone does not shift the day. */
export function formatDueDate(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${value.getFullYear()}-${month}-${day}`;
  }
  const match = String(value ?? "").match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : String(value ?? "").slice(0, 10);
}

/** Population fail-rate lookup. Never an official inspection result. */
export function estimateFromTable(
  modelYear: number,
  rows: FailRateRow[],
): FailEstimate {
  const empty = (
    note: string,
    subject: boolean,
    testType: FailEstimate["testType"] = null,
  ): FailEstimate => ({
    modelYear,
    subject,
    testType,
    failRatePct: null,
    riskLevel: null,
    matchedYear: null,
    exact: false,
    note,
  });

  if (!Number.isInteger(modelYear)) {
    return empty("Enter a whole model year.", false);
  }
  if (modelYear < 1976) {
    return empty(
      "Model years before 1976 are not subject to this Smog Check estimator.",
      false,
    );
  }

  const testType: "BAR-97" | "OIS" = modelYear < 2000 ? "BAR-97" : "OIS";
  const table = rows.filter((row) => row.test_type === testType);
  if (!table.length) {
    return empty(
      "No published rate is loaded for this test type.",
      true,
      testType,
    );
  }

  const exactRow = table.find((row) => Number(row.model_year) === modelYear);
  const chosen =
    exactRow ??
    [...table].sort((a, b) => {
      const distance =
        Math.abs(Number(a.model_year) - modelYear) -
        Math.abs(Number(b.model_year) - modelYear);
      if (distance !== 0) return distance;
      return Number(b.model_year) - Number(a.model_year);
    })[0];

  const failRatePct = Number(chosen.fail_rate_pct);
  const exact = Boolean(exactRow);
  const note = exact
    ? "Population average from the BAR 2025 report. This is not a prediction for this vehicle, and it is not an official result."
    : `No exact rate is published for ${modelYear}. Showing ${chosen.model_year} (${testType}) as the nearest published year. This is not a prediction for this vehicle, and it is not an official result.`;

  return {
    modelYear,
    subject: true,
    testType,
    failRatePct,
    riskLevel: classifyRisk(failRatePct),
    matchedYear: Number(chosen.model_year),
    exact,
    note,
  };
}

async function loadFailRates(): Promise<FailRateRow[]> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT model_year, test_type, fail_rate_pct FROM smog_fail_rates",
  );
  return rows.map((row) => ({
    model_year: Number(row.model_year),
    test_type: row.test_type,
    fail_rate_pct: Number(row.fail_rate_pct),
  }));
}

function parseGrid(
  req: Request,
  sortMap: Record<string, string>,
  defaultSort: string,
) {
  const page = Math.max(1, Number(qstr(req.query.page)) || 1);
  const limit = Math.min(100, Math.max(1, Number(qstr(req.query.limit)) || 25));
  const sortDir =
    qstr(req.query.sortDir).toUpperCase() === "ASC" ? "ASC" : "DESC";
  const requested = qstr(req.query.sortBy);
  const sortBy = sortMap[requested] ? requested : defaultSort;
  const sortExpr = sortMap[sortBy] ?? sortMap[defaultSort];
  const q = qstr(req.query.q).trim().slice(0, 80);
  return {
    page,
    limit,
    offset: (page - 1) * limit,
    sortDir,
    sortBy,
    sortExpr,
    q,
  };
}

function likeTerm(q: string): string {
  return `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

async function runPaged(
  selectSql: string,
  fromWhere: string,
  params: unknown[],
  grid: ReturnType<typeof parseGrid>,
): Promise<{ data: RowDataPacket[]; pagination: PaginationInfo }> {
  const db = getPool();
  const [countRows] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total ${fromWhere}`,
    params,
  );
  const total = Number(countRows[0]?.total ?? 0);
  const [data] = await db.query<RowDataPacket[]>(
    `${selectSql} ${fromWhere} ORDER BY ${grid.sortExpr} ${grid.sortDir} LIMIT ? OFFSET ?`,
    [...params, grid.limit, grid.offset],
  );
  return {
    data,
    pagination: {
      page: grid.page,
      limit: grid.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / grid.limit)),
    },
  };
}

function searchClause(columns: string[], q: string, params: unknown[]): string {
  if (!q || !columns.length) return "";
  const like = likeTerm(q);
  columns.forEach(() => params.push(like));
  return ` AND (${columns.map((column) => `${column} LIKE ? ESCAPE '\\\\'`).join(" OR ")})`;
}

function appendFilters(
  where: string,
  params: unknown[],
  req: Request,
  columns: { date?: string; status?: string; employee?: string },
): string {
  const from = qstr(req.query.from);
  const to = qstr(req.query.to);
  const status = qstr(req.query.status);
  const employeeId = qstr(req.query.employeeId);
  if (columns.date && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
    where += ` AND ${columns.date} >= ?`;
    params.push(from);
  }
  if (columns.date && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    where += ` AND ${columns.date} < DATE_ADD(?, INTERVAL 1 DAY)`;
    params.push(to);
  }
  if (columns.status && status && /^[a-z0-9_]{2,40}$/i.test(status)) {
    where += ` AND ${columns.status} = ?`;
    params.push(status);
  }
  if (columns.employee && /^\d+$/.test(employeeId)) {
    where += ` AND ${columns.employee} = ?`;
    params.push(Number(employeeId));
  }
  return where;
}

export type DriveFlag =
  "failed_then_passed_elsewhere" | "zigzag" | "gen3" | "shop_make_fails";
export type CounterRisk = "low" | "medium" | "high";

/** Counter risk for a car that may be driven to a STAR station. Flags are not a test result. */
export function interpretDriveRisk(input: {
  modelYear: number;
  results: Array<"pass" | "fail" | "other">;
  shopTestedVin: boolean;
  shopMakeFailCount: number;
}): { counterRisk: CounterRisk; flags: DriveFlag[] } {
  const flags: DriveFlag[] = [];
  const results = input.results.filter(
    (item) => item === "pass" || item === "fail",
  );
  const failThenPass = results.some(
    (item, index) =>
      item === "fail" && results.slice(index + 1).includes("pass"),
  );
  if (failThenPass && !input.shopTestedVin)
    flags.push("failed_then_passed_elsewhere");
  if (results.join(",").includes("pass,pass,fail,pass")) flags.push("zigzag");
  if (input.modelYear >= 1976 && input.modelYear <= 1999) flags.push("gen3");
  if (input.shopMakeFailCount > 0) flags.push("shop_make_fails");
  const counterRisk: CounterRisk = flags.length
    ? "high"
    : results.length
      ? "low"
      : "medium";
  return { counterRisk, flags };
}

export type BarTest = {
  result: "pass" | "fail" | "other";
  testDate: string | null;
  certificate: string | null;
  referee: boolean;
};

export type BarProgram = {
  starRequired: boolean;
  refereeDirected: boolean;
  programArea: string | null;
  make: string | null;
  model: string | null;
  year: number | null;
};

function yesFlag(value: unknown): boolean {
  const text = String(value ?? "")
    .trim()
    .toLowerCase();
  return text === "y" || text === "yes" || text === "true" || text === "1";
}

function barResult(value: unknown): "pass" | "fail" | "other" {
  const text = String(value ?? "")
    .trim()
    .toLowerCase();
  if (text.startsWith("p") || text === "pass") return "pass";
  if (text.startsWith("f") || text === "fail") return "fail";
  return "other";
}

/** Reads the public BAR Inspection History payload. Newer signed-in versions may add fields. */
export function parseBarHistory(payload: unknown): {
  tests: BarTest[];
  program: BarProgram | null;
} {
  const body =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};
  const history = Array.isArray(body.VehicleTestHistory)
    ? body.VehicleTestHistory
    : [];
  const tests = history.map((item) => {
    const row =
      item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const date = String(row.TestDate ?? "").slice(0, 10);
    return {
      result: barResult(row.Result),
      testDate: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
      certificate: row.Certificate ? String(row.Certificate) : null,
      referee: yesFlag(row.RefereeInspection),
    };
  });
  const info = body.VehicleProgramInfo;
  if (!info || typeof info !== "object") return { tests, program: null };
  const program = info as Record<string, unknown>;
  const year = Number(program.Year);
  return {
    tests,
    program: {
      starRequired: yesFlag(program.StarRequired),
      refereeDirected: yesFlag(program.RefereeDirected),
      programArea: program.ProgramArea ? String(program.ProgramArea) : null,
      make: program.Make ? String(program.Make) : null,
      model: program.Model ? String(program.Model) : null,
      year: Number.isInteger(year) ? year : null,
    },
  };
}

/** History typed from the public BAR inspection page, in the same shape as the API. Oldest test first. */
export function manualBarRecord(input: {
  starRequired: boolean;
  refereeDirected?: boolean;
  tests?: Array<{ result: "pass" | "fail"; testDate?: string }>;
}): {
  VehicleTestHistory: Array<Record<string, string>>;
  VehicleProgramInfo: Record<string, string>;
} {
  const tests = [...(input.tests ?? [])].sort((left, right) =>
    (left.testDate || "9999").localeCompare(right.testDate || "9999"),
  );
  return {
    VehicleTestHistory: tests.map((test) => ({
      Result: test.result,
      TestDate: test.testDate ?? "",
      Certificate: "",
      RefereeInspection: "N",
    })),
    VehicleProgramInfo: {
      StarRequired: input.starRequired ? "Y" : "N",
      RefereeDirected: input.refereeDirected ? "Y" : "N",
    },
  };
}

const BAR_HISTORY_URL_DEFAULT =
  "https://dca-3scale-public.apps.fdcop4b.ext.dca.ca.gov/api/barinspectionhistory/Vehicle/GetTestHistory";

export async function fetchBarHistory(
  vin: string,
  userId: string,
): Promise<
  | { configured: false }
  | { configured: true; tests: BarTest[]; program: BarProgram | null }
> {
  const appId = process.env.BAR_APP_ID?.trim();
  const appKey = process.env.BAR_APP_KEY?.trim();
  if (!appId || !appKey || process.env.VITEST === "true")
    return { configured: false };
  const response = await fetch(
    process.env.BAR_HISTORY_URL?.trim() || BAR_HISTORY_URL_DEFAULT,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        app_id: appId,
        app_key: appKey,
      },
      body: JSON.stringify({ Vin: vin, UserId: userId }),
    },
  );
  if (!response.ok) throw new Error(`BAR history ${response.status}`);
  const parsed = parseBarHistory(await response.json());
  return { configured: true, ...parsed };
}

export async function fetchAutoCheck(
  vin: string,
): Promise<{ configured: false } | { configured: true; summary: string }> {
  const url = process.env.AUTOCHECK_API_URL?.trim();
  const key = process.env.AUTOCHECK_API_KEY?.trim();
  if (!url || !key || process.env.VITEST === "true")
    return { configured: false };
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({ vin }),
  });
  if (!response.ok) throw new Error(`AutoCheck ${response.status}`);
  const body = (await response.json()) as { summary?: unknown };
  return {
    configured: true,
    summary: String(body.summary ?? "AutoCheck lookup completed.").slice(
      0,
      500,
    ),
  };
}

type VinAuditReport = {
  id?: unknown;
  vin?: unknown;
  clean?: unknown;
  success?: unknown;
  error?: unknown;
  error_message?: unknown;
  attributes?: Record<string, unknown> | null;
  titles?: unknown;
  jsi?: unknown;
  checks?: unknown;
  accidents?: unknown;
  thefts?: unknown;
  salvage?: unknown;
};

function vinauditCreds(): {
  key: string;
  user: string;
  pass: string;
  base: string;
  mode: string;
} | null {
  const key = process.env.VINAUDIT_API_KEY?.trim();
  const user = process.env.VINAUDIT_USER?.trim();
  const pass = process.env.VINAUDIT_PASS?.trim();
  if (!key || !user || !pass || process.env.VITEST === "true") return null;
  return {
    key,
    user,
    pass,
    base: (
      process.env.VINAUDIT_BASE_URL?.trim() || "https://api.vinaudit.com"
    ).replace(/\/$/, ""),
    mode: process.env.VINAUDIT_MODE?.trim() === "test" ? "test" : "",
  };
}

function isVinAuditOk(body: VinAuditReport): boolean {
  return (
    body.success === true ||
    body.success === 1 ||
    body.success === "1" ||
    body.success === "true"
  );
}

function countList(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

/** Short counter note from a VinAudit report. Guidance only. Never an official Smog Check result. */
export function summarizeVinAudit(report: VinAuditReport): string {
  const attrs =
    report.attributes && typeof report.attributes === "object"
      ? report.attributes
      : {};
  const vehicle =
    [attrs.year, attrs.make, attrs.model]
      .filter(Boolean)
      .map(String)
      .join(" ") || "Vehicle";
  const brands = countList(report.checks);
  const junk = countList(report.jsi);
  const accidents = countList(report.accidents);
  const thefts = countList(report.thefts);
  const salvage = countList(report.salvage);
  const clean =
    report.clean === true ||
    report.clean === "true" ||
    (brands === 0 && junk === 0 && salvage === 0);
  const titles = Array.isArray(report.titles) ? report.titles : [];
  const current = titles.find((row) => {
    if (!row || typeof row !== "object") return false;
    const flag = (row as { current?: unknown }).current;
    return flag === true || flag === "true" || flag === 1 || flag === "1";
  }) as { state?: unknown; meter?: unknown } | undefined;
  const parts = [`${vehicle}.`];
  if (clean) parts.push("No title brands or salvage on file.");
  else {
    if (brands) parts.push(`${brands} title brand${brands === 1 ? "" : "s"}.`);
    if (junk)
      parts.push(`${junk} junk or salvage record${junk === 1 ? "" : "s"}.`);
    if (salvage)
      parts.push(
        `${salvage} salvage auction record${salvage === 1 ? "" : "s"}.`,
      );
  }
  if (accidents)
    parts.push(`${accidents} accident record${accidents === 1 ? "" : "s"}.`);
  if (thefts) parts.push(`${thefts} theft record${thefts === 1 ? "" : "s"}.`);
  if (current?.state || current?.meter) {
    parts.push(
      `Latest title${current.state ? ` in ${String(current.state)}` : ""}${current.meter ? ` at ${String(current.meter)} miles` : ""}.`,
    );
  }
  parts.push("Guidance only. Not a Smog Check result.");
  return parts.join(" ").slice(0, 500);
}

async function vinauditRequest(
  path: string,
  params: Record<string, string>,
): Promise<VinAuditReport> {
  const url = new URL(path);
  for (const [name, value] of Object.entries(params)) {
    if (value) url.searchParams.set(name, value);
  }
  const response = await fetch(url.toString(), { method: "GET" });
  if (!response.ok) throw new Error(`VinAudit ${response.status}`);
  return (await response.json()) as VinAuditReport;
}

/**
 * VinAudit Vehicle History: /v2/query then /v2/pullreport.
 * Pass a prior report id within 90 days to reuse /v2/report and avoid a second bill.
 */
export async function fetchVinAudit(
  vin: string,
  options?: { reportId?: string },
): Promise<
  | { configured: false }
  | {
      configured: true;
      summary: string;
      reportId: string;
      report: VinAuditReport;
      reused: boolean;
    }
> {
  const creds = vinauditCreds();
  if (!creds) return { configured: false };
  const upper = vin.toUpperCase();
  const priorId = options?.reportId?.trim() || "";
  if (priorId) {
    const cached = await vinauditRequest(`${creds.base}/v2/report`, {
      id: priorId,
      key: creds.key,
      format: "json",
      mode: creds.mode,
    });
    if (
      isVinAuditOk(cached) &&
      String(cached.vin || "").toUpperCase() === upper
    ) {
      return {
        configured: true,
        summary: summarizeVinAudit(cached),
        reportId: String(cached.id || priorId),
        report: cached,
        reused: true,
      };
    }
  }
  const query = await vinauditRequest(`${creds.base}/v2/query`, {
    vin: upper,
    key: creds.key,
    user: creds.user,
    pass: creds.pass,
    format: "json",
    mode: creds.mode,
  });
  if (!isVinAuditOk(query) || !query.id) {
    throw new Error(
      String(
        query.error_message ||
          query.error ||
          "VinAudit could not read that VIN.",
      ),
    );
  }
  const reportId = String(query.id);
  const pulled = await vinauditRequest(`${creds.base}/v2/pullreport`, {
    id: reportId,
    vin: upper,
    key: creds.key,
    user: creds.user,
    pass: creds.pass,
    format: "json",
    mode: creds.mode,
  });
  if (!isVinAuditOk(pulled)) {
    if (String(pulled.error || "") === "no_records") {
      const empty = {
        ...pulled,
        id: pulled.id || reportId,
        attributes: pulled.attributes || query.attributes || null,
      };
      return {
        configured: true,
        summary: summarizeVinAudit(empty),
        reportId: String(empty.id),
        report: empty,
        reused: false,
      };
    }
    throw new Error(
      String(
        pulled.error_message ||
          pulled.error ||
          "VinAudit could not build a report.",
      ),
    );
  }
  const finalId = String(pulled.id || reportId);
  return {
    configured: true,
    summary: summarizeVinAudit(pulled),
    reportId: finalId,
    report: pulled,
    reused: false,
  };
}

export function hashPin(
  pin: string,
  salt = crypto.randomBytes(16).toString("hex"),
): { hash: string; salt: string } {
  const hash = crypto.scryptSync(pin, salt, 32).toString("hex");
  return { hash, salt };
}

/** DB-backed attempt counter. Serverless instances share no memory, so limits live in TiDB. */
async function attemptsInWindow(
  scope: string,
  subject: string,
  minutes: number,
): Promise<number> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n FROM auth_attempts
      WHERE scope = ? AND subject = ? AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? MINUTE)`,
    [scope, subject, minutes],
  );
  return Number(rows[0]?.n ?? 0);
}

async function recordAttempt(scope: string, subject: string): Promise<void> {
  await getPool().query(
    "INSERT INTO auth_attempts (scope, subject, created_at) VALUES (?, ?, UTC_TIMESTAMP())",
    [scope, subject],
  );
  if (Math.random() < 0.02) {
    await getPool().query(
      "DELETE FROM auth_attempts WHERE created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)",
    );
  }
}

async function overLimit(
  scope: string,
  subject: string,
  max: number,
  minutes: number,
): Promise<boolean> {
  if (process.env.VITEST === "true" && process.env.SK_TEST_LIMITS !== "true")
    return false;
  return (await attemptsInWindow(scope, subject, minutes)) >= max;
}

async function visitInShop(shopId: number, visitId: number): Promise<boolean> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT id FROM visits WHERE id = ? AND tenant_id = ? LIMIT 1",
    [visitId, shopId],
  );
  return Boolean(rows[0]);
}

async function pinTakenInShop(
  shopId: number,
  pin: string,
  exceptUserId: number,
): Promise<boolean> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT m.user_id AS id, m.pin_hash, m.pin_salt
       FROM tenant_memberships m
      WHERE m.tenant_id = ? AND m.status = 'active' AND m.pin_hash IS NOT NULL AND m.user_id <> ?`,
    [shopId, exceptUserId],
  );
  return rows.some((row) =>
    pinMatches(pin, String(row.pin_hash), String(row.pin_salt)),
  );
}

export function pinMatches(pin: string, hash: string, salt: string): boolean {
  const next = crypto.scryptSync(pin, salt, 32);
  const current = Buffer.from(hash, "hex");
  if (next.length !== current.length) return false;
  return crypto.timingSafeEqual(next, current);
}

function pacificMinutes(date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(
    parts.find((part) => part.type === "minute")?.value ?? "0",
  );
  return hour * 60 + minute;
}

function clockMinutes(value: unknown): number | null {
  const match = String(value ?? "").match(/(\d{2}):(\d{2})/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

async function writeAudit(
  tenantId: number | null,
  actorId: number | null,
  action: string,
  entityType: string,
  entityId: string | number | null,
  metadata?: Record<string, unknown>,
) {
  await getPool().query(
    `INSERT INTO audit_log (tenant_id, actor_user_id, action, entity_type, entity_id, metadata)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      tenantId,
      actorId,
      action,
      entityType,
      entityId == null ? null : String(entityId),
      metadata ? JSON.stringify(metadata) : null,
    ],
  );
}

function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, jwtSecret(), { expiresIn: "12h" });
}

async function membershipsFor(userId: number): Promise<MembershipSummary[]> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT m.role, t.id AS tenant_id, t.slug, t.name
       FROM tenant_memberships m
       JOIN tenants t ON t.id = m.tenant_id
      WHERE m.user_id = ? AND m.status = 'active' AND t.status = 'active'
      ORDER BY t.slug ASC`,
    [userId],
  );
  return rows.map((row) => ({
    tenantId: Number(row.tenant_id),
    tenantSlug: String(row.slug),
    tenantName: String(row.name),
    role: row.role as TenantRole,
  }));
}

/** Keeps the station on the token when that station still exists. Otherwise the first station. */
export function membershipForToken(
  memberships: MembershipSummary[],
  tenantId: number | null,
): MembershipSummary | null {
  const current =
    tenantId == null
      ? undefined
      : memberships.find((item) => item.tenantId === tenantId);
  return current ?? memberships[0] ?? null;
}

async function managerClaimedElsewhere(
  userId: number,
  shopId: number,
): Promise<boolean> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT id FROM tenant_memberships
      WHERE user_id = ? AND role = 'manager' AND status = 'active' AND tenant_id <> ?
      LIMIT 1`,
    [userId, shopId],
  );
  return Boolean(rows[0]);
}

function payloadFrom(
  user: RowDataPacket,
  membership: MembershipSummary | null,
): JwtPayload {
  return {
    sub: Number(user.id),
    email: String(user.email),
    firstName: String(user.first_name),
    lastName: String(user.last_name),
    platformRole: (user.platform_role as PlatformRole | null) ?? null,
    role: membership?.role ?? null,
    tenantId: membership?.tenantId ?? null,
    tenantSlug: membership?.tenantSlug ?? null,
    tenantName: membership?.tenantName ?? null,
  };
}

function toAuthUser(
  payload: JwtPayload,
  memberships: MembershipSummary[],
): AuthUser {
  return {
    id: payload.sub,
    email: payload.email,
    firstName: payload.firstName,
    lastName: payload.lastName,
    platformRole: payload.platformRole,
    role: payload.role,
    tenantId: payload.tenantId,
    tenantSlug: payload.tenantSlug,
    tenantName: payload.tenantName,
    memberships,
  };
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Branded station email. Colors match the console: paper, brown, and star gold. */
export function renderStationEmail(input: {
  eyebrow: string;
  title: string;
  paragraphs: string[];
  code?: string;
  footnote: string;
}): { html: string; text: string } {
  const code = (input.code ?? "").replace(/\D/g, "").slice(0, 6);
  const codeBlock = code
    ? `<p style="margin:0 0 6px;font:700 32px/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:0.28em;color:#2E261F;-webkit-user-select:all;user-select:all;">${code}</p>
              <p style="margin:0 0 16px;font:400 13px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#5C5148;">Select the code to copy it.</p>`
    : "";
  const paragraphs = input.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 14px;font:400 15px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#5C5148;">${escapeHtml(paragraph)}</p>`,
    )
    .join("");
  const html = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#FBF8F4;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF8F4;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#FFFFFF;border:1px solid #E7DDD2;">
          <tr><td style="height:8px;background:#754E32;line-height:8px;font-size:0;">&nbsp;</td></tr>
          <tr><td style="height:4px;background:#C99A62;line-height:4px;font-size:0;">&nbsp;</td></tr>
          <tr>
            <td style="padding:32px 28px 28px;">
              <p style="margin:0 0 22px;font:800 18px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;letter-spacing:-0.03em;color:#2E261F;">${APP_NAME}</p>
              <p style="margin:0 0 8px;font:700 11px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;letter-spacing:0.16em;text-transform:uppercase;color:#C99A62;">${escapeHtml(input.eyebrow)}</p>
              <h1 style="margin:0 0 16px;font:800 28px/1.15 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;letter-spacing:-0.03em;color:#2E261F;">${escapeHtml(input.title)}</h1>
              ${paragraphs}
              ${codeBlock}
              <p style="margin:8px 0 0;font:400 13px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#5C5148;">${escapeHtml(input.footnote)}</p>
            </td>
          </tr>
        </table>
        <p style="max-width:480px;margin:16px 0 0;font:400 12px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#8A7B70;">${APP_NAME}. Staff and customer mail from your station.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
  const text = [
    code || "",
    input.title,
    ...input.paragraphs,
    code ? "Select the code above to copy it." : "",
    input.footnote,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { html, text };
}

export function otpEmailSubject(code: string): string {
  const digits = code.replace(/\D/g, "").slice(0, 6);
  return digits
    ? `${digits} is your ${APP_NAME} sign-in code`
    : `${APP_NAME} sign-in code`;
}

async function sendOtpEmail(to: string, code: string) {
  if (notifySandbox()) {
    console.info(`[notify-sandbox] OTP for ${to}: ${code}`);
    return;
  }
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) throw new Error("RESEND_API_KEY is not set");
  const resend = new Resend(key);
  const from =
    process.env.SMTP_FROM?.trim() || "StarKeeper <no-reply@disruptinglabs.com>";
  const message = renderStationEmail({
    eyebrow: "Sign in",
    title: "Your code is ready.",
    paragraphs: [
      `Use this code to open the station. It expires in ${OTP_TTL_MINUTES} minutes.`,
      "If you did not ask for this, you can ignore the email.",
    ],
    code,
    footnote: "Check your spam folder if this message is not in your inbox.",
  });
  const result = await resend.emails.send({
    from,
    to,
    subject: otpEmailSubject(code),
    text: message.text,
    html: message.html,
  });
  if (result.error) throw new Error(result.error.message);
}

const INSIGHT_ROLES: TenantRole[] = ["owner", "manager", "viewer"];
const READ_ROLES: TenantRole[] = [
  "owner",
  "manager",
  "counter",
  "technician",
  "viewer",
];
const FLOOR_WRITE: TenantRole[] = ["owner", "manager", "technician", "counter"];
const INSPECT_WRITE: TenantRole[] = [
  "owner",
  "manager",
  "technician",
  "counter",
];
const RESULT_ROLES: TenantRole[] = [
  "owner",
  "manager",
  "technician",
  "counter",
];
const SIGNOFF_ROLES: TenantRole[] = [
  "owner",
  "manager",
  "technician",
  "counter",
];
const MONEY_WRITE: TenantRole[] = ["owner", "manager", "technician", "counter"];
const MONEY_READ: TenantRole[] = [
  "owner",
  "manager",
  "technician",
  "counter",
  "viewer",
];
const STAFF_ROLES: TenantRole[] = ["owner", "manager"];
const ADMIN_ROLES: TenantRole[] = ["owner", "manager"];
const SETTINGS_ROLES: TenantRole[] = ["owner"];
const APPROVE_ROLES: TenantRole[] = ["owner", "manager"];

function tokenHash(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function consoleIsLocked(token: string) {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT token_hash FROM console_locks WHERE token_hash = ? LIMIT 1",
    [tokenHash(token)],
  );
  return Boolean(rows[0]);
}

async function lockConsole(token: string, userId: number) {
  const db = getPool();
  await db.query(
    "DELETE FROM console_locks WHERE created_at < UTC_TIMESTAMP() - INTERVAL 13 HOUR",
  );
  await db.query(
    `INSERT INTO console_locks (token_hash, user_id) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)`,
    [tokenHash(token), userId],
  );
}

async function unlockConsole(token: string) {
  await getPool().query("DELETE FROM console_locks WHERE token_hash = ?", [
    tokenHash(token),
  ]);
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = qstr(req.headers.authorization);
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return res.status(401).json({ error: "Sign in required." });
  try {
    req.auth = jwt.verify(token, jwtSecret()) as unknown as JwtPayload;
  } catch {
    return res.status(401).json({ error: "Sign in required." });
  }
  req.bearer = token;
  if (!req.path.startsWith("/api/admin")) return next();
  void consoleIsLocked(token)
    .then((locked) => {
      if (res.headersSent) return;
      if (locked)
        return res.status(423).json({
          error: "Enter a PIN to open the counter.",
          code: "console_locked",
        });
      return next();
    })
    .catch((error) => {
      console.error(
        "[auth] console lock check failed:",
        error instanceof Error ? error.message : error,
      );
      if (!res.headersSent)
        res.status(500).json({ error: "Something went wrong. Try again." });
    });
}

type PinClaim = {
  sub: number;
  tenantId: number;
  role: TenantRole;
  purpose: string;
};

function shopSession(req: AuthedRequest): boolean {
  return (
    req.auth?.platformRole === "platform_owner" || req.auth?.role === "owner"
  );
}

function readPin(req: AuthedRequest): PinClaim | null | "bad" {
  const header = qstr(req.headers["x-station-pin"]);
  if (!header) return null;
  try {
    const pin = jwt.verify(header, jwtSecret()) as unknown as PinClaim;
    if (
      pin.purpose !== "pin" ||
      Number(pin.tenantId) !== tenantId(req) ||
      !pin.role
    )
      return "bad";
    return {
      sub: Number(pin.sub),
      tenantId: Number(pin.tenantId),
      role: req.pinRole ?? pin.role,
      purpose: pin.purpose,
    };
  } catch {
    return "bad";
  }
}

function pinFitsSession(req: AuthedRequest, pin: PinClaim): boolean {
  if (shopSession(req)) return true;
  return pin.sub === Number(req.auth?.sub);
}

function actingUserId(
  req: AuthedRequest,
): number | { status: number; error: string; code: string } {
  const pin = readPin(req);
  if (pin === "bad")
    return { status: 401, error: "Enter your PIN.", code: "pin_required" };
  if (pin && !pinFitsSession(req, pin))
    return {
      status: 403,
      error: "You do not have access to this.",
      code: "pin_role",
    };
  return pin ? pin.sub : Number(req.auth!.sub);
}

async function liveRole(
  shopId: number,
  userId: number,
): Promise<TenantRole | null> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT m.role FROM tenant_memberships m JOIN users u ON u.id = m.user_id
      WHERE m.tenant_id = ? AND m.user_id = ? AND m.status = 'active' AND u.status = 'active' LIMIT 1`,
    [shopId, userId],
  );
  return rows[0] ? (String(rows[0].role) as TenantRole) : null;
}

/** Tokens live 12h. Re-read roles from the DB so removed or demoted staff lose access right away. */
async function refreshClaims(req: AuthedRequest): Promise<"ok" | "gone"> {
  const auth = req.auth!;
  const [users] = await getPool().query<RowDataPacket[]>(
    "SELECT platform_role, status FROM users WHERE id = ? LIMIT 1",
    [auth.sub],
  );
  if (!users[0] || users[0].status !== "active") return "gone";
  auth.platformRole =
    users[0].platform_role === "platform_owner" ? "platform_owner" : null;
  if (auth.platformRole !== "platform_owner") {
    const role = await liveRole(Number(auth.tenantId), Number(auth.sub));
    if (!role) return "gone";
    auth.role = role;
  }
  const header = qstr(req.headers["x-station-pin"]);
  if (header) {
    const pin = readPin(req);
    if (pin && pin !== "bad") {
      const role = await liveRole(pin.tenantId, pin.sub);
      if (!role) return "gone";
      req.pinRole = role;
    }
  }
  return "ok";
}

function requireTenant(roles: TenantRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth?.tenantId)
      return res.status(403).json({ error: "Choose a station first." });
    refreshClaims(req)
      .then((state) => {
        if (res.headersSent) return;
        if (state === "gone")
          return res
            .status(403)
            .json({ error: "You do not have access to this." });
        return checkTenantRole(req, res, next, roles);
      })
      .catch((error) => {
        console.error(
          "[auth] membership check failed:",
          error instanceof Error ? error.message : error,
        );
        if (!res.headersSent)
          res.status(500).json({ error: "Something went wrong. Try again." });
      });
  };
}

function checkTenantRole(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
  roles: TenantRole[],
) {
  {
    const pin = readPin(req);
    if (pin === "bad")
      return res
        .status(401)
        .json({ error: "Enter your PIN.", code: "pin_required" });
    if (pin && !pinFitsSession(req, pin))
      return res
        .status(403)
        .json({ error: "You do not have access to this.", code: "pin_role" });
    if (pin) {
      if (!roles.includes(pin.role))
        return res
          .status(403)
          .json({ error: "You do not have access to this." });
      return next();
    }
    if (req.auth!.platformRole === "platform_owner") return next();
    if (!req.auth!.role || !roles.includes(req.auth!.role)) {
      return res.status(403).json({ error: "You do not have access to this." });
    }
    return next();
  }
}

function tenantId(req: AuthedRequest): number {
  return Number(req.auth?.tenantId);
}

type Actor = { id: number; role: TenantRole | null; platform: boolean };

async function resolveActor(
  req: AuthedRequest,
): Promise<Actor | { status: number; error: string; code: string }> {
  const pin = readPin(req);
  if (pin === "bad")
    return { status: 401, error: "Enter your PIN.", code: "pin_required" };
  if (pin) {
    if (!pinFitsSession(req, pin))
      return {
        status: 403,
        error: "You do not have access to this.",
        code: "pin_role",
      };
    return { id: pin.sub, role: pin.role, platform: false };
  }
  return {
    id: req.auth!.sub,
    role: req.auth!.role,
    platform: req.auth!.platformRole === "platform_owner",
  };
}

function isActor(value: Actor | { status: number }): value is Actor {
  return !("status" in value);
}

export async function seedTestTenant(label: string): Promise<{
  tenantId: number;
  ownerEmail: string;
  technicianEmail: string;
}> {
  if (process.env.VITEST !== "true")
    throw new Error("Test seed is unavailable.");
  const slug = `sktest-${label}`.replace(/[^a-z0-9-]/gi, "").slice(0, 60);
  const ownerEmail = `${slug}-owner@example.test`;
  const technicianEmail = `${slug}-tech@example.test`;
  const db = getPool();
  const [tenant] = await db.query<ResultSetHeader>(
    `INSERT INTO tenants (slug, name, status, timezone) VALUES (?, ?, 'active', 'America/Los_Angeles')`,
    [slug, `Test ${label}`],
  );
  const insertUser = async (email: string, role: TenantRole) => {
    const [user] = await db.query<ResultSetHeader>(
      `INSERT INTO users (email, first_name, last_name, status) VALUES (?, 'Test', 'User', 'active')`,
      [email],
    );
    await db.query(
      `INSERT INTO tenant_memberships (tenant_id, user_id, role, status) VALUES (?, ?, ?, 'active')`,
      [tenant.insertId, user.insertId, role],
    );
  };
  await insertUser(ownerEmail, "owner");
  await insertUser(technicianEmail, "technician");
  return { tenantId: tenant.insertId, ownerEmail, technicianEmail };
}

/** Tests only: direct DB access for fixture time travel. */
export function getPoolForTests(): Pool {
  if (process.env.VITEST !== "true")
    throw new Error("Test helper is unavailable.");
  return getPool();
}

export async function purgeTestFixtures(): Promise<{
  tenants: number;
  users: number;
}> {
  const db = getPool();
  const [tenants] = await db.query<ResultSetHeader>(
    "DELETE FROM tenants WHERE slug LIKE 'sktest-%'",
  );
  await db.query(
    "DELETE FROM console_locks WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@example.test')",
  );
  const [users] = await db.query<ResultSetHeader>(
    "DELETE FROM users WHERE email LIKE '%@example.test'",
  );
  return { tenants: tenants.affectedRows ?? 0, users: users.affectedRows ?? 0 };
}

// ── AutoCheck vehicle history reports ────────────────────────────────────────
// AUTOCHECK_MODE=sandbox (default) returns a watermarked SAMPLE report built locally.
// AUTOCHECK_MODE=live pulls real reports through the Gomez Report Hub (see "Gomez Report Hub" below).
// Report HTML lives in Vercel Blob (US, iad1). TiDB keeps only the VIN, consent and a pointer.

export const VEHICLE_REPORT_RETENTION_DAYS = 90;

export function autoCheckMode(): "sandbox" | "live" {
  return process.env.AUTOCHECK_MODE?.trim() === "live" ? "live" : "sandbox";
}

/** Small deterministic hash so the same VIN always shows the same sample. */
function vinSeed(vin: string): number {
  let h = 2166136261;
  for (const ch of vin) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

export type ReportContext = {
  vin: string;
  year: number | null;
  make: string;
  model: string;
  odometer: number | null;
  shopName: string;
  consentName: string;
  ranBy: string;
  createdAt: Date;
  expiresAt: Date;
};

/** Sandbox report. Every page says SAMPLE: it is never Experian data. */
export function sampleAutoCheckHtml(c: ReportContext): string {
  const seed = vinSeed(c.vin);
  const owners = 1 + (seed % 3);
  const score = 70 + (seed % 25);
  const currentYear = c.createdAt.getUTCFullYear();
  const firstYear = c.year ?? currentYear - 8;
  const miles = c.odometer ?? 60_000 + (seed % 70_000);
  const readings = [0.25, 0.5, 0.75, 1].map((f, i) => ({
    year: Math.min(
      currentYear,
      firstYear + Math.round((currentYear - firstYear) * f),
    ),
    miles: Math.round(miles * f),
    source: [
      "Dealer service",
      "State inspection",
      "Inspection station",
      "This visit",
    ][i],
  }));
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const row = (label: string, value: string, ok = true) =>
    `<tr><th>${escapeHtml(label)}</th><td class="${ok ? "ok" : "warn"}">${escapeHtml(value)}</td></tr>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>AutoCheck SAMPLE ${escapeHtml(c.vin)}</title>
<style>
body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:32px;max-width:760px}
.banner{background:#b91c1c;color:#fff;font-weight:700;padding:10px 14px;text-align:center;letter-spacing:.04em}
h1{font-size:22px;margin:18px 0 4px}h2{font-size:15px;margin:22px 0 6px;border-bottom:2px solid #111;padding-bottom:4px}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #ddd}
th{width:45%;font-weight:600}.ok{color:#166534}.warn{color:#b45309}.score{font-size:40px;font-weight:700}
.muted{color:#555;font-size:12px}.wm{position:fixed;top:40%;left:0;right:0;text-align:center;font-size:96px;color:rgba(185,28,28,.08);transform:rotate(-20deg);pointer-events:none}
@media print{body{margin:12mm}}
</style></head><body>
<div class="wm">SAMPLE</div>
<div class="banner">SAMPLE REPORT &middot; SANDBOX &middot; NOT EXPERIAN DATA</div>
<h1>Vehicle History Report</h1>
<p class="muted">Format preview of the AutoCheck report StarKeeper will print once Experian access is approved.</p>
<h2>Vehicle</h2><table>
${row("VIN", c.vin)}${row("Year / Make / Model", [c.year, c.make, c.model].filter(Boolean).join(" ") || "Unknown")}
</table>
<h2>Summary</h2><table>
<tr><th>Score (sample)</th><td><span class="score">${score}</span></td></tr>
${row("Owners", String(owners))}
${row("Accidents reported", "None in sample")}
${row("Title brands (salvage, flood, lemon)", "None in sample")}
${row("Odometer problems", "None in sample")}
</table>
<h2>Odometer readings (sample)</h2><table>
<tr><th>Year</th><td><b>Miles</b> &middot; source</td></tr>
${readings.map((r) => `<tr><th>${r.year}</th><td>${r.miles.toLocaleString("en-US")} &middot; ${escapeHtml(r.source)}</td></tr>`).join("")}
</table>
<h2>Provided to</h2><table>
${row("Customer (requested the report)", c.consentName)}
${row("Shop", c.shopName)}
${row("Run by", c.ranBy)}
${row("Run on", fmt(c.createdAt))}
${row("Deleted from StarKeeper on", fmt(c.expiresAt))}
</table>
<p class="muted">Only the VIN is sent to the report provider. No driver or owner personal information is requested.
This report is guidance for the customer. It is not an inspection result.</p>
</body></html>`;
}

function localReportDir(): string {
  return path.join(process.cwd(), ".data", "reports");
}

/** US object storage: a private Vercel Blob store (iad1), read only through the API with the store token.
 * Local disk only outside production when no Blob token is set (dev / demo).
 * Sandbox reports are HTML. Live (hub) reports are the AutoCheck JSON. */
async function storeReportContent(
  key: string,
  content: string,
  ext: "html" | "json" = "html",
): Promise<string> {
  if (process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    const blob = await blobPut(`vehicle-reports/${key}.${ext}`, content, {
      access: "private",
      addRandomSuffix: true,
      contentType:
        ext === "json"
          ? "application/json; charset=utf-8"
          : "text/html; charset=utf-8",
    });
    return blob.url;
  }
  if (process.env.VERCEL_ENV === "production")
    throw new Error("Report storage is not configured.");
  fs.mkdirSync(localReportDir(), { recursive: true });
  const file = `${key}-${crypto.randomBytes(8).toString("hex")}.${ext}`;
  fs.writeFileSync(path.join(localReportDir(), file), content, "utf8");
  return `local:${file}`;
}

async function loadReportContent(ref: string): Promise<string | null> {
  if (ref.startsWith("local:")) {
    const file = path.join(localReportDir(), path.basename(ref.slice(6)));
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  }
  const result = await blobGet(ref, { access: "private", useCache: false });
  if (!result || result.statusCode !== 200) return null;
  return await new Response(result.stream).text();
}

async function deleteReportContent(ref: string): Promise<void> {
  if (ref.startsWith("local:")) {
    fs.rmSync(path.join(localReportDir(), path.basename(ref.slice(6))), {
      force: true,
    });
    return;
  }
  await blobDel(ref);
}

/** Deletes report content past its retention date. Keeps the audit row (VIN, who, when). */
export async function purgeExpiredVehicleReports(): Promise<number> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT id, tenant_id, storage_ref FROM vehicle_reports
      WHERE status IN ('ready','pending','failed') AND expires_at <= UTC_TIMESTAMP() ORDER BY id LIMIT 500`,
  );
  let purged = 0;
  for (const row of rows) {
    try {
      if (row.storage_ref) await deleteReportContent(String(row.storage_ref));
      await getPool().query(
        "UPDATE vehicle_reports SET status = 'purged', storage_ref = NULL, purged_at = UTC_TIMESTAMP() WHERE id = ?",
        [row.id],
      );
      await writeAudit(
        Number(row.tenant_id),
        null,
        "vehicle_report.purge",
        "vehicle_report",
        Number(row.id),
      );
      purged++;
    } catch (error) {
      console.error(
        "[reports] purge failed:",
        row.id,
        error instanceof Error ? error.message : error,
      );
    }
  }
  return purged;
}

// ── Gomez Report Hub (AUTOCHECK_MODE=live) ──────────────────────────────────
// Async: POST queues a job, an agent pulls AutoCheck in a browser (1-4 min), then the report is fetched.
// A logged-out AutoCheck account makes the job wait (not fail) up to the hub's 24 h deadline.
// Server only: the browser never talks to the hub and the key is never logged.

const HUB_WAITING_CODES = new Set([
  "login_required",
  "mfa_required",
  "captcha",
  "session_expired",
]);
const HUB_NO_RECORD_CODES = new Set(["vin_not_found", "no_records"]);

export class HubError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "HubError";
  }
}

/** Null when no key. Under Vitest only a *.test host is allowed, so tests never reach the real hub. */
export function hubConfig(): { base: string; key: string } | null {
  const key = process.env.GOMEZ_HUB_API_KEY?.trim();
  if (!key) return null;
  let url: URL;
  try {
    url = new URL(
      process.env.GOMEZ_HUB_URL?.trim() || "https://www.go-mez.com",
    );
  } catch {
    return null;
  }
  if (process.env.VITEST === "true" && !url.hostname.endsWith(".test"))
    return null;
  return { base: `${url.origin}/api/hub/v1`, key };
}

function hubMaxAgeHours(): number {
  const value = Number(process.env.GOMEZ_HUB_MAX_AGE_HOURS ?? 24);
  return Number.isFinite(value)
    ? Math.min(720, Math.max(1, Math.round(value)))
    : 24;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function hubRequest<T>(
  method: "GET" | "POST",
  pathname: string,
  options: {
    body?: unknown;
    idempotencyKey?: string;
    timeoutMs?: number;
    attempts?: number;
  } = {},
): Promise<{ status: number; body: T }> {
  const config = hubConfig();
  if (!config)
    throw new HubError(
      503,
      "hub_not_configured",
      "Report hub is not configured.",
    );
  const attempts = options.attempts ?? 3;
  for (let attempt = 1; ; attempt++) {
    let response: globalThis.Response;
    try {
      response = await fetch(`${config.base}${pathname}`, {
        method,
        headers: {
          authorization: `Bearer ${config.key}`,
          accept: "application/json",
          ...(options.body !== undefined
            ? { "content-type": "application/json" }
            : {}),
          ...(options.idempotencyKey
            ? { "idempotency-key": options.idempotencyKey }
            : {}),
        },
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
      });
    } catch {
      // Network error or timeout. A retried POST reuses its Idempotency-Key, so no duplicate job.
      if (attempt < attempts) {
        await sleep(400 * attempt);
        continue;
      }
      throw new HubError(0, "network_error", "Report hub did not answer.");
    }
    if (response.status === 429 && attempt < attempts) {
      const retryAfter = Number(response.headers.get("retry-after"));
      await sleep(
        Math.min(
          Number.isFinite(retryAfter) && retryAfter >= 0
            ? retryAfter * 1000
            : 2000,
          10_000,
        ),
      );
      continue;
    }
    const body = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (!response.ok)
      throw new HubError(
        response.status,
        String(body.code || `http_${response.status}`),
        String(body.error || `Report hub ${response.status}`),
      );
    return { status: response.status, body: body as T };
  }
}

function toHubJob(raw: Record<string, unknown>): HubReportJob {
  const num = (v: unknown) =>
    v === null || v === undefined || !Number.isFinite(Number(v))
      ? null
      : Number(v);
  const str = (v: unknown) =>
    v === null || v === undefined || v === "" ? null : String(v);
  return {
    jobId: str(raw.jobId),
    status: String(raw.status || "queued") as HubJobStatus,
    attempts: num(raw.attempts),
    errorCode: str(raw.errorCode),
    errorMessage: str(raw.errorMessage),
    reportId: str(raw.reportId),
    queuePosition: num(raw.queuePosition),
    etaSeconds: num(raw.etaSeconds),
    merged: raw.merged === undefined ? null : Boolean(raw.merged),
    reused: raw.reused === undefined ? null : Boolean(raw.reused),
    requestedAt: str(raw.requestedAt),
    claimedAt: str(raw.claimedAt),
    completedAt: str(raw.completedAt),
    deadlineAt: str(raw.deadlineAt),
  };
}

export async function createHubReportJob(input: {
  vin: string;
  idempotencyKey: string;
  externalRef?: string;
  currentOdometer?: number | null;
  maxAgeHours?: number;
}): Promise<HubReportJob> {
  const { body } = await hubRequest<Record<string, unknown>>(
    "POST",
    "/report-jobs",
    {
      idempotencyKey: input.idempotencyKey,
      body: {
        provider: "autocheck",
        kind: "vehicle_history",
        vin: input.vin,
        ...(input.externalRef ? { externalRef: input.externalRef } : {}),
        ...(input.currentOdometer && input.currentOdometer > 0
          ? { currentOdometer: Math.round(input.currentOdometer) }
          : {}),
        maxAgeHours: input.maxAgeHours ?? hubMaxAgeHours(),
      },
    },
  );
  return toHubJob(body);
}

/** One long-poll. The hub answers as soon as the job changes, or after waitSeconds. */
export async function getHubReportJob(
  jobId: string,
  waitSeconds = 0,
): Promise<HubReportJob> {
  const wait = Math.min(25, Math.max(0, Math.round(waitSeconds)));
  const { body } = await hubRequest<Record<string, unknown>>(
    "GET",
    `/report-jobs/${encodeURIComponent(jobId)}${wait ? `?wait=${wait}` : ""}`,
    { timeoutMs: (wait + 10) * 1000, attempts: 1 },
  );
  return toHubJob(body);
}

export async function getHubReport(reportId: string): Promise<AutoCheckReport> {
  const { body } = await hubRequest<Record<string, unknown>>(
    "GET",
    `/reports/${encodeURIComponent(reportId)}`,
    { timeoutMs: 20_000 },
  );
  return normalizeAutoCheckReport(body, reportId);
}

/** queued/claimed keep waiting (also while AutoCheck is signed out); completed needs a reportId. */
export function hubJobOutcome(
  job: Pick<HubReportJob, "status" | "errorCode" | "reportId">,
): "pending" | "ready" | "failed" {
  if (job.status === "queued" || job.status === "claimed") return "pending";
  if (job.status === "completed") return job.reportId ? "ready" : "failed";
  return "failed";
}

/** Staff-facing text for a hub error code. The console translates the same groups itself. */
export function hubErrorMessage(code: string | null | undefined): string {
  if (code && HUB_NO_RECORD_CODES.has(code))
    return "AutoCheck has no record for this VIN.";
  if (code && HUB_WAITING_CODES.has(code))
    return "Waiting for the AutoCheck account to be signed in.";
  if (code === "deadline_exceeded")
    return "The report could not be pulled within 24 h. Try again.";
  if (code === "cancelled") return "Cancelled.";
  return "The report could not be pulled. Try again later.";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Every field nullable. Handles autocheck.vehicle_history.v1 and the older v0-draft shape. */
export function normalizeAutoCheckReport(
  raw: unknown,
  fallbackId: string | null = null,
): AutoCheckReport {
  const r = asRecord(raw) ?? {};
  const data = asRecord(r.data) ?? (r.vin || r.vehicle ? r : null);
  const list = (v: unknown) =>
    Array.isArray(v)
      ? (v.filter((x) => asRecord(x)) as Record<string, unknown>[])
      : null;
  return {
    reportId: r.reportId
      ? String(r.reportId)
      : r.id
        ? String(r.id)
        : fallbackId,
    schemaVersion: r.schemaVersion ? String(r.schemaVersion) : null,
    data: data
      ? {
          vin: data.vin ? String(data.vin) : null,
          pulledAt: data.pulledAt ? String(data.pulledAt) : null,
          reportDate: data.reportDate ? String(data.reportDate) : null,
          noRecords:
            typeof data.noRecords === "boolean" ? data.noRecords : null,
          vehicle: asRecord(data.vehicle) as Partial<AutoCheckVehicle> | null,
          score: asRecord(data.score) as Partial<AutoCheckScore> | null,
          glance: asRecord(data.glance),
          damage: asRecord(data.damage),
          odometerChecks: asRecord(data.odometerChecks),
          events: list(data.events),
          inspections: list(data.inspections),
          sections: asRecord(data.sections),
        }
      : null,
    flags: asRecord(r.flags),
    signals: asRecord(r.signals),
  };
}

const yesNo = (value: unknown) =>
  value === true ? "Yes" : value === false ? "No" : "Not shown";

/** Printable copy of a live AutoCheck report for the customer who asked for it. */
export function autoCheckReportHtml(
  report: AutoCheckReport,
  c: Pick<
    ReportContext,
    "vin" | "shopName" | "consentName" | "ranBy" | "createdAt" | "expiresAt"
  >,
): string {
  const d = report.data;
  const v = d?.vehicle ?? {};
  const f = report.flags ?? {};
  const fmt = (date: Date) => date.toISOString().slice(0, 10);
  const cell = (value: unknown) =>
    value === null || value === undefined || value === ""
      ? "—"
      : escapeHtml(String(value));
  const row = (label: string, value: unknown) =>
    `<tr><th>${escapeHtml(label)}</th><td>${cell(value)}</td></tr>`;
  const score = f.score ?? d?.score?.value ?? null;
  const low = f.scoreRange?.low ?? d?.score?.rangeLow ?? null;
  const high = f.scoreRange?.high ?? d?.score?.rangeHigh ?? null;
  const flagRows: [string, unknown][] = [
    ["Title brand clean", f.titleBrandClean],
    ["Accident reported", f.accidentReported],
    ["Structural damage", f.structuralDamage],
    ["Airbag deployed", f.airbagDeployed],
    ["Odometer issue", f.odometerIssue],
    ["Lien reported", f.lienReported],
    ["Rental use", f.rentalUse],
    ["Open recall", f.openRecall],
    ["Buyback protection eligible", f.buybackEligible],
  ];
  const events = d?.events ?? [];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>AutoCheck ${escapeHtml(c.vin)}</title>
<style>
body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:32px;max-width:860px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 6px;border-bottom:2px solid #111;padding-bottom:4px}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:5px 8px;border-bottom:1px solid #ddd;vertical-align:top}
th{width:40%;font-weight:600}.score{font-size:40px;font-weight:700}.muted{color:#555;font-size:12px}
.events th{width:auto;background:#f3f3f3}
@media print{body{margin:12mm}}
</style></head><body>
<h1>AutoCheck Vehicle History Report</h1>
<p class="muted">VIN ${escapeHtml(c.vin)}${d?.reportDate ? ` &middot; report date ${escapeHtml(d.reportDate)}` : ""}</p>
${d?.noRecords ? "<p><b>AutoCheck has no record for this VIN.</b></p>" : ""}
<h2>Vehicle</h2><table>
${row("Year / Make / Model", [v.year, v.make, v.model, v.trim].filter(Boolean).join(" ") || null)}
${row("Description", v.description)}${row("Class", v.class)}${row("Country of assembly", v.countryOfAssembly)}
${row("Estimated in service", v.estimatedInService)}${row("Vehicle use", v.vehicleUse)}
${row("Last reported odometer", v.lastReportedOdometer)}
</table>
<h2>AutoCheck score</h2><table>
<tr><th>Score</th><td><span class="score">${cell(score)}</span>${low !== null || high !== null ? ` &nbsp;similar vehicles ${cell(low)} to ${cell(high)}` : ""}</td></tr>
${flagRows.map(([label, value]) => row(label, yesNo(value))).join("")}
</table>
${
  events.length
    ? `<h2>History (${events.length} events)</h2><table class="events"><tr><th>Date</th><th>Location</th><th>Odometer</th><th>Source</th><th>Details</th></tr>
${events.map((e) => `<tr><td>${cell(e.date)}</td><td>${cell(e.location)}</td><td>${cell(e.odometer)}</td><td>${cell(e.source)}</td><td>${cell(e.details)}</td></tr>`).join("")}
</table>`
    : ""
}
<h2>Provided to</h2><table>
${row("Customer (requested the report)", c.consentName)}
${row("Shop", c.shopName)}
${row("Run by", c.ranBy)}
${row("Run on", fmt(c.createdAt))}
${row("Deleted from StarKeeper on", fmt(c.expiresAt))}
</table>
<p class="muted">Only the VIN is sent to the report provider. No driver or owner personal information is requested.
This report is guidance for the customer. It is not an inspection result.</p>
</body></html>`;
}

/** Applies one hub check to a pending row. Safe when two tablets poll at once. */
async function refreshVehicleReport(
  row: RowDataPacket,
  waitSeconds: number,
): Promise<void> {
  if (row.status !== "pending" || row.mode !== "live") return;
  let reportId = row.hub_report_id ? String(row.hub_report_id) : "";
  try {
    if (!reportId) {
      if (!row.hub_job_id) return;
      const job = await getHubReportJob(String(row.hub_job_id), waitSeconds);
      const outcome = hubJobOutcome(job);
      if (outcome === "pending") {
        await getPool().query(
          `UPDATE vehicle_reports SET job_status = ?, error_code = ?, eta_seconds = ?
            WHERE id = ? AND status = 'pending'`,
          [job.status, job.errorCode, job.etaSeconds, row.id],
        );
        return;
      }
      if (outcome === "failed") {
        await failVehicleReport(row, job.errorCode || job.status, job.status);
        return;
      }
      reportId = String(job.reportId);
    }
    await completeVehicleReport(row, reportId);
  } catch (error) {
    if (error instanceof HubError && [404, 410].includes(error.status)) {
      await failVehicleReport(
        row,
        error.code === "purged" ? "purged" : "not_found",
        null,
      );
      return;
    }
    // Network trouble or 5xx: stay pending, the console asks again.
    console.error(
      "[reports] hub check failed:",
      row.id,
      error instanceof HubError
        ? `${error.status} ${error.code}`
        : error instanceof Error
          ? error.message
          : error,
    );
  }
}

async function failVehicleReport(
  row: RowDataPacket,
  code: string,
  jobStatus: string | null,
): Promise<void> {
  const [result] = await getPool().query<ResultSetHeader>(
    `UPDATE vehicle_reports SET status = 'failed', job_status = ?, error_code = ?, eta_seconds = NULL
      WHERE id = ? AND status = 'pending'`,
    [jobStatus, code.slice(0, 40), row.id],
  );
  if (result.affectedRows)
    await writeAudit(
      Number(row.tenant_id),
      null,
      "vehicle_report.failed",
      "vehicle_report",
      Number(row.id),
      { errorCode: code },
    );
}

async function completeVehicleReport(
  row: RowDataPacket,
  reportId: string,
): Promise<void> {
  const report = await getHubReport(reportId);
  const ref = await storeReportContent(
    `t${row.tenant_id}-v${row.visit_id}-r${row.id}`,
    JSON.stringify(report),
    "json",
  );
  const [result] = await getPool().query<ResultSetHeader>(
    `UPDATE vehicle_reports
        SET status = 'ready', storage_ref = ?, hub_report_id = ?, job_status = 'completed',
            error_code = NULL, eta_seconds = NULL, completed_at = UTC_TIMESTAMP()
      WHERE id = ? AND status = 'pending'`,
    [ref, reportId.slice(0, 64), row.id],
  );
  // Another tablet stored it first: drop our copy.
  if (!result.affectedRows)
    await deleteReportContent(ref).catch(() => undefined);
}

function allowedOrigin(
  origin: string | undefined,
  cb: (err: Error | null, allow?: boolean) => void,
) {
  if (!origin) return cb(null, true);
  const allow = new Set(
    [
      process.env.PUBLIC_APP_URL,
      process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`,
      "http://localhost:8080",
    ]
      .filter(Boolean)
      .map((value) => String(value).replace(/\/$/, "")),
  );
  return cb(
    null,
    allow.has(origin) ||
      /^https:\/\/starkeeper(-[a-z0-9]+)?-alex-gomez-s-dislabs\.vercel\.app$/.test(
        origin,
      ),
  );
}

function buildApp(): Express {
  const app = express();
  app.set("trust proxy", 1);
  app.use(cors({ origin: allowedOrigin, credentials: true }));
  app.use(express.json({ limit: "4mb" }));

  const otpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.VITEST === "true",
    message: {
      error: "Too many sign-in attempts. Wait a few minutes and try again.",
    },
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: APP_NAME });
  });

  app.post("/api/auth/otp/request", otpLimiter, async (req, res) => {
    const parsed = z
      .object({ email: z.string().trim().email().max(255) })
      .safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: "Enter a valid email." });
    const email = parsed.data.email.toLowerCase();
    try {
      if (await overLimit("otp_request", email, 5, 60)) {
        return res.status(429).json({
          error: "Too many sign-in attempts. Wait a few minutes and try again.",
        });
      }
      await recordAttempt("otp_request", email);
      const [users] = await getPool().query<RowDataPacket[]>(
        "SELECT id, status FROM users WHERE email = ? LIMIT 1",
        [email],
      );
      const user = users[0];
      if (!user || user.status !== "active") {
        return res.json({ ok: true });
      }
      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
      await getPool().query(
        `INSERT INTO otp_codes (user_id, email, code_hash, purpose, expires_at, ip_address)
         VALUES (?, ?, ?, 'login', DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE), ?)`,
        [user.id, email, sha256(code), OTP_TTL_MINUTES, req.ip ?? null],
      );
      await sendOtpEmail(email, code);
      return res.json({
        ok: true,
        ...(process.env.VITEST === "true" ? { debugCode: code } : {}),
      });
    } catch (error) {
      console.error(
        "[auth] otp request failed:",
        error instanceof Error ? error.message : error,
      );
      return res
        .status(502)
        .json({ error: "We could not send the sign-in code. Try again." });
    }
  });

  app.post("/api/auth/otp/verify", otpLimiter, async (req, res) => {
    const parsed = z
      .object({
        email: z.string().trim().email(),
        code: z.string().regex(/^\d{6}$/),
      })
      .safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: "Enter the 6-digit code." });
    const email = parsed.data.email.toLowerCase();
    const code = parsed.data.code;
    try {
      if (await overLimit("otp_fail", email, 10, 60)) {
        return res.status(429).json({
          error: "Too many tries. Wait an hour and request a new code.",
        });
      }
      const [otps] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM otp_codes
          WHERE email = ? AND purpose = 'login' AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP()
          ORDER BY id DESC LIMIT 1`,
        [email],
      );
      const otp = otps[0];
      if (!otp)
        return res
          .status(400)
          .json({ error: "That code is expired or incorrect." });
      if (Number(otp.attempts) >= OTP_MAX_ATTEMPTS) {
        return res
          .status(400)
          .json({ error: "Too many tries. Request a new code." });
      }
      if (otp.code_hash !== sha256(code)) {
        await getPool().query(
          "UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?",
          [otp.id],
        );
        await recordAttempt("otp_fail", email);
        return res
          .status(400)
          .json({ error: "That code is expired or incorrect." });
      }
      await getPool().query(
        "UPDATE otp_codes SET consumed_at = UTC_TIMESTAMP() WHERE id = ? AND code_hash = ?",
        [otp.id, sha256(code)],
      );
      const [users] = await getPool().query<RowDataPacket[]>(
        "SELECT * FROM users WHERE email = ? AND status = 'active' LIMIT 1",
        [email],
      );
      const user = users[0];
      if (!user)
        return res
          .status(400)
          .json({ error: "That code is expired or incorrect." });
      await getPool().query(
        "UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?",
        [user.id],
      );
      const memberships = await membershipsFor(Number(user.id));
      const payload = payloadFrom(user, memberships[0] ?? null);
      return res.json({
        token: signToken(payload),
        user: toAuthUser(payload, memberships),
      });
    } catch (error) {
      console.error(
        "[auth] otp verify failed:",
        error instanceof Error ? error.message : error,
      );
      return res
        .status(500)
        .json({ error: "Something went wrong. Try again." });
    }
  });

  app.get("/api/auth/me", requireAuth, async (req: AuthedRequest, res) => {
    const memberships = await membershipsFor(Number(req.auth!.sub));
    const consoleLocked = req.bearer
      ? await consoleIsLocked(req.bearer)
      : false;
    const active = membershipForToken(memberships, req.auth!.tenantId);
    if (active && active.tenantId === req.auth!.tenantId) {
      return res.json({
        user: toAuthUser(req.auth!, memberships),
        consoleLocked,
      });
    }
    const [users] = await getPool().query<RowDataPacket[]>(
      "SELECT * FROM users WHERE id = ? LIMIT 1",
      [req.auth!.sub],
    );
    if (!users[0]) return res.status(401).json({ error: "Sign in required." });
    const payload = payloadFrom(users[0], active);
    const token = signToken(payload);
    if (consoleLocked && req.bearer) {
      await lockConsole(token, Number(req.auth!.sub));
      await unlockConsole(req.bearer);
    }
    res.json({ token, user: toAuthUser(payload, memberships), consoleLocked });
  });

  app.post(
    "/api/auth/console/lock",
    requireAuth,
    async (req: AuthedRequest, res) => {
      if (!req.bearer)
        return res.status(401).json({ error: "Sign in required." });
      await lockConsole(req.bearer, Number(req.auth!.sub));
      res.json({ ok: true });
    },
  );

  app.post(
    "/api/auth/switch-tenant",
    requireAuth,
    async (req: AuthedRequest, res) => {
      if (req.bearer && (await consoleIsLocked(req.bearer))) {
        return res.status(423).json({
          error: "Enter a PIN to open the counter.",
          code: "console_locked",
        });
      }
      const parsed = z
        .object({ tenantId: z.number().int().positive() })
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: "Choose a station." });
      const memberships = await membershipsFor(Number(req.auth!.sub));
      const membership = memberships.find(
        (item) => item.tenantId === parsed.data.tenantId,
      );
      if (!membership && req.auth!.platformRole !== "platform_owner") {
        return res
          .status(403)
          .json({ error: "You do not have access to this station." });
      }
      let active = membership ?? null;
      if (!active && req.auth!.platformRole === "platform_owner") {
        const [rows] = await getPool().query<RowDataPacket[]>(
          "SELECT id, slug, name FROM tenants WHERE id = ? AND status = 'active' LIMIT 1",
          [parsed.data.tenantId],
        );
        if (!rows[0])
          return res.status(404).json({ error: "Station not found." });
        active = {
          tenantId: Number(rows[0].id),
          tenantSlug: String(rows[0].slug),
          tenantName: String(rows[0].name),
          role: "owner",
        };
      }
      const [users] = await getPool().query<RowDataPacket[]>(
        "SELECT * FROM users WHERE id = ? LIMIT 1",
        [req.auth!.sub],
      );
      const payload = payloadFrom(users[0], active);
      res.json({
        token: signToken(payload),
        user: toAuthUser(payload, memberships),
      });
    },
  );

  app.get(
    "/api/admin/tenants",
    requireAuth,
    async (req: AuthedRequest, res) => {
      if (req.auth!.platformRole !== "platform_owner") {
        const memberships = await membershipsFor(req.auth!.sub);
        return res.json({
          data: memberships.map((item) => ({
            id: item.tenantId,
            slug: item.tenantSlug,
            name: item.tenantName,
            role: item.role,
          })),
        });
      }
      const [rows] = await getPool().query<RowDataPacket[]>(
        "SELECT id, slug, name, status FROM tenants ORDER BY name ASC",
      );
      res.json({ data: rows });
    },
  );

  app.get(
    "/api/admin/dashboard",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req: AuthedRequest, res) => {
      const id = tenantId(req);
      const db = getPool();
      const [[visits], [awaiting], [reminders], [drafts]] = await Promise.all([
        db.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS n FROM visits WHERE tenant_id = ? AND checked_in_at >= UTC_DATE()`,
          [id],
        ),
        db.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS n FROM visits WHERE tenant_id = ? AND status IN ('checked_in','awaiting_inspection','in_inspection','awaiting_signoff')`,
          [id],
        ),
        db.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS n FROM reminders WHERE tenant_id = ? AND status = 'scheduled'`,
          [id],
        ),
        db.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS n FROM receipts WHERE tenant_id = ? AND status = 'draft'`,
          [id],
        ),
      ]);
      const [bay] = await db.query<RowDataPacket[]>(
        `SELECT v.id, v.status, v.checked_in_at, veh.plate, c.first_name, c.last_name, i.result AS inspection_result
         FROM visits v
         JOIN vehicles veh ON veh.id = v.vehicle_id
         LEFT JOIN customers c ON c.id = v.customer_id
         LEFT JOIN (
           SELECT visit_id, MAX(id) AS inspection_id FROM inspections GROUP BY visit_id
         ) latest ON latest.visit_id = v.id
         LEFT JOIN inspections i ON i.id = latest.inspection_id
        WHERE v.tenant_id = ? AND v.status IN ('checked_in','awaiting_inspection','in_inspection','awaiting_signoff')
        ORDER BY v.checked_in_at ASC
        LIMIT 30`,
        [id],
      );
      const pin = readPin(req);
      const acting = pin && pin !== "bad" ? pin.role : req.auth?.role;
      const showStuck =
        (!pin && req.auth?.platformRole === "platform_owner") ||
        acting === "owner" ||
        acting === "manager" ||
        acting === "viewer";
      let stuck: {
        noSales: number;
        pendingDiscounts: number;
        remindersDue: number;
      } | null = null;
      if (showStuck) {
        const [[noSales], [discounts], [due]] = await Promise.all([
          db.query<RowDataPacket[]>(
            "SELECT COUNT(*) AS n FROM visits WHERE tenant_id = ? AND no_sale_at >= UTC_DATE()",
            [id],
          ),
          db.query<RowDataPacket[]>(
            "SELECT COUNT(*) AS n FROM receipts WHERE tenant_id = ? AND approval_status = 'pending'",
            [id],
          ),
          db.query<RowDataPacket[]>(
            "SELECT COUNT(*) AS n FROM reminders WHERE tenant_id = ? AND status = 'scheduled' AND due_on <= UTC_DATE()",
            [id],
          ),
        ]);
        stuck = {
          noSales: Number(noSales[0]?.n ?? 0),
          pendingDiscounts: Number(discounts[0]?.n ?? 0),
          remindersDue: Number(due[0]?.n ?? 0),
        };
      }
      const summary: DashboardSummary = {
        checkedInToday: Number(visits[0]?.n ?? 0),
        awaitingInspection: Number(awaiting[0]?.n ?? 0),
        openReminders: Number(reminders[0]?.n ?? 0),
        draftReceipts: Number(drafts[0]?.n ?? 0),
        bay: bay.map((row) => ({
          id: Number(row.id),
          plate: String(row.plate || ""),
          status: String(row.status || ""),
          checkedInAt: String(row.checked_in_at || ""),
          firstName: String(row.first_name || ""),
          lastName: String(row.last_name || ""),
          result: row.inspection_result ? String(row.inspection_result) : null,
        })),
        stuck,
      };
      res.json(summary);
    },
  );

  app.get(
    "/api/admin/reports/summary",
    requireAuth,
    requireTenant(INSIGHT_ROLES),
    async (req, res) => {
      const id = tenantId(req as AuthedRequest);
      const db = getPool();
      const queries = await Promise.all([
        db.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS n FROM customers WHERE tenant_id = ?`,
          [id],
        ),
        db.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS n FROM vehicles WHERE tenant_id = ?`,
          [id],
        ),
        db.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS n FROM visits WHERE tenant_id = ?`,
          [id],
        ),
        db.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS n FROM visits WHERE tenant_id = ? AND checked_in_at >= UTC_DATE()`,
          [id],
        ),
        db.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS n FROM visits WHERE tenant_id = ? AND status IN ('checked_in','awaiting_inspection','in_inspection','awaiting_signoff')`,
          [id],
        ),
        db.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS n FROM reminders WHERE tenant_id = ? AND status = 'scheduled'`,
          [id],
        ),
        db.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS n FROM receipts WHERE tenant_id = ? AND status = 'draft'`,
          [id],
        ),
        db.query<RowDataPacket[]>(
          `SELECT COALESCE(SUM(amount_cents), 0) AS n FROM receipts WHERE tenant_id = ? AND status = 'issued'`,
          [id],
        ),
      ]);
      const n = (index: number) =>
        Number((queries[index][0] as RowDataPacket[])[0]?.n ?? 0);
      const summary: ReportSummary = {
        customers: n(0),
        vehicles: n(1),
        visits: n(2),
        checkedInToday: n(3),
        awaitingInspection: n(4),
        openReminders: n(5),
        draftReceipts: n(6),
        issuedReceiptsCents: n(7),
      };
      res.json(summary);
    },
  );

  app.get(
    "/api/admin/estimator",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req, res) => {
      const rawYear = qstr(req.query.year).trim();
      const year = Number(rawYear);
      if (!/^-?\d+$/.test(rawYear) || !Number.isInteger(year))
        return res.status(400).json({ error: "Enter a model year." });
      try {
        const estimate = estimateFromTable(year, await loadFailRates());
        res.json({
          ...estimate,
          source: BAR_SOURCE,
          overallInitialFailRate: 8.51,
          disclaimer:
            "Make and model are not in the public BAR tables. Full-electric vehicles, many diesels, and some new vehicles may be exempt.",
        });
      } catch (error) {
        const mapped = friendlyDbError(error);
        res.status(mapped.status).json({ error: mapped.error });
      }
    },
  );

  app.get(
    "/api/admin/vehicles",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req, res) => {
      const grid = parseGrid(
        req,
        {
          plate: "v.plate",
          modelYear: "v.model_year",
          make: "v.make",
          createdAt: "v.created_at",
          odometer: "v.odometer",
        },
        "createdAt",
      );
      const params: unknown[] = [tenantId(req as AuthedRequest)];
      let where =
        "FROM vehicles v LEFT JOIN customers c ON c.id = v.customer_id WHERE v.tenant_id = ?";
      where = appendFilters(where, params, req, { date: "v.created_at" });
      where += searchClause(
        [
          "v.plate",
          "v.vin",
          "v.make",
          "v.model",
          "c.first_name",
          "c.last_name",
        ],
        grid.q,
        params,
      );
      try {
        const page = await runPaged(
          `SELECT v.id, v.plate, v.plate_state, v.vin, v.model_year, v.make, v.model, v.odometer, v.created_at,
                c.first_name, c.last_name`,
          where,
          params,
          grid,
        );
        res.json(page);
      } catch (error) {
        const mapped = friendlyDbError(error);
        res.status(mapped.status).json({ error: mapped.error });
      }
    },
  );

  app.get(
    "/api/admin/customers",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req, res) => {
      const grid = parseGrid(
        req,
        { name: "c.last_name", phone: "c.phone", createdAt: "c.created_at" },
        "createdAt",
      );
      const params: unknown[] = [tenantId(req as AuthedRequest)];
      let where = "FROM customers c WHERE c.tenant_id = ?";
      where = appendFilters(where, params, req, { date: "c.created_at" });
      where += searchClause(
        ["c.first_name", "c.last_name", "c.phone", "c.email"],
        grid.q,
        params,
      );
      const page = await runPaged(
        "SELECT c.id, c.first_name, c.last_name, c.phone, c.email, c.created_at",
        where,
        params,
        grid,
      );
      res.json(page);
    },
  );

  app.post(
    "/api/admin/customers",
    requireAuth,
    requireTenant(FLOOR_WRITE),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          firstName: z.string().trim().min(1).max(80),
          lastName: z.string().trim().min(1).max(80),
          phone: z.string().trim().min(7).max(32),
          email: z
            .string()
            .trim()
            .email()
            .max(255)
            .optional()
            .or(z.literal("")),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: "Check the customer name and phone." });
      const actor = actingUserId(req);
      if (typeof actor !== "number")
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      try {
        const [result] = await getPool().query<ResultSetHeader>(
          `INSERT INTO customers (tenant_id, first_name, last_name, phone, email) VALUES (?, ?, ?, ?, ?)`,
          [
            tenantId(req),
            parsed.data.firstName,
            parsed.data.lastName,
            parsed.data.phone,
            parsed.data.email || null,
          ],
        );
        await writeAudit(
          tenantId(req),
          actor,
          "customer.create",
          "customer",
          result.insertId,
        );
        res.status(201).json({ id: result.insertId });
      } catch (error) {
        const mapped = friendlyDbError(error);
        res.status(mapped.status).json({ error: mapped.error });
      }
    },
  );

  app.patch(
    "/api/admin/customers/:id",
    requireAuth,
    requireTenant(FLOOR_WRITE),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          firstName: z.string().trim().min(1).max(80),
          lastName: z.string().trim().min(1).max(80),
          phone: z.string().trim().min(7).max(32),
          email: z
            .string()
            .trim()
            .email()
            .max(255)
            .optional()
            .or(z.literal("")),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: "Check the customer name and phone." });
      const actor = actingUserId(req);
      if (typeof actor !== "number")
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      const [result] = await getPool().query<ResultSetHeader>(
        `UPDATE customers SET first_name = ?, last_name = ?, phone = ?, email = ? WHERE id = ? AND tenant_id = ?`,
        [
          parsed.data.firstName,
          parsed.data.lastName,
          parsed.data.phone,
          parsed.data.email || null,
          qstr(req.params.id),
          tenantId(req),
        ],
      );
      if (!result.affectedRows)
        return res.status(404).json({ error: "Customer not found." });
      await writeAudit(
        tenantId(req),
        actor,
        "customer.update",
        "customer",
        qstr(req.params.id),
      );
      res.json({ ok: true });
    },
  );

  app.get(
    "/api/admin/visits",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req, res) => {
      const grid = parseGrid(
        req,
        {
          checkedInAt: "v.checked_in_at",
          status: "v.status",
          plate: "veh.plate",
        },
        "checkedInAt",
      );
      const params: unknown[] = [tenantId(req as AuthedRequest)];
      let where = `FROM visits v
       JOIN vehicles veh ON veh.id = v.vehicle_id
       LEFT JOIN customers c ON c.id = v.customer_id
       LEFT JOIN (
         SELECT visit_id, MAX(id) AS inspection_id FROM inspections GROUP BY visit_id
       ) latest ON latest.visit_id = v.id
       LEFT JOIN inspections i ON i.id = latest.inspection_id
       WHERE v.tenant_id = ?`;
      where = appendFilters(where, params, req, {
        date: "v.checked_in_at",
        status: "v.status",
        employee: "v.checked_in_by",
      });
      where += searchClause(
        ["veh.plate", "veh.vin", "c.first_name", "c.last_name"],
        grid.q,
        params,
      );
      const page = await runPaged(
        `SELECT v.id, v.status, v.odometer, v.checked_in_at, v.risk_level, v.no_sale_reason, v.after_hours, v.repeat_vin,
              veh.plate, veh.model_year, veh.make, veh.model,
              veh.vin, c.first_name, c.last_name, i.result AS inspection_result, i.test_type, i.is_official, i.fail_reason`,
        where,
        params,
        grid,
      );
      res.json(page);
    },
  );

  app.patch(
    "/api/admin/visits/:id",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          status: z
            .enum([
              "checked_in",
              "awaiting_inspection",
              "in_inspection",
              "awaiting_signoff",
              "complete",
              "cancelled",
            ])
            .optional(),
          result: z.enum(["pending", "pass", "fail", "aborted"]).optional(),
          failReason: z
            .enum(["emissions", "visual", "functional", "obd", "other", "brakes", "lamps", "tires", "steering"])
            .optional(),
          retestAt: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/)
            .optional(),
          retestNotes: z.string().trim().max(500).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success || (!parsed.data?.status && !parsed.data?.result)) {
        return res
          .status(400)
          .json({ error: "Choose a valid status or station result." });
      }
      const actor = await resolveActor(req);
      if (!isActor(actor))
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      const status = parsed.data.status as VisitStatus | undefined;
      const resultValue = parsed.data.result;
      const role = actor.role;
      const platform = actor.platform;
      if (!platform && role === "viewer")
        return res
          .status(403)
          .json({ error: "You do not have access to this." });
      if (resultValue && !platform && (!role || !RESULT_ROLES.includes(role))) {
        return res
          .status(403)
          .json({ error: "You do not have access to this." });
      }
      if (
        status === "complete" &&
        !platform &&
        (!role || !SIGNOFF_ROLES.includes(role))
      ) {
        return res.status(403).json({
          error:
            "An owner or manager must sign off before this visit is complete.",
        });
      }
      if (
        status &&
        status !== "complete" &&
        !platform &&
        role === "technician" &&
        !["awaiting_inspection", "in_inspection", "awaiting_signoff"].includes(
          status,
        )
      ) {
        return res
          .status(403)
          .json({ error: "You do not have access to this." });
      }
      const conn = await getPool().getConnection();
      try {
        await conn.beginTransaction();
        const [visits] = await conn.query<RowDataPacket[]>(
          `SELECT v.id, v.status, i.id AS inspection_id, i.result
           FROM visits v
           LEFT JOIN inspections i ON i.visit_id = v.id
          WHERE v.id = ? AND v.tenant_id = ?
          ORDER BY i.id DESC
          LIMIT 1`,
          [qstr(req.params.id), tenantId(req)],
        );
        const visit = visits[0];
        if (!visit) {
          await conn.rollback();
          return res.status(404).json({ error: "Visit not found." });
        }
        if (!visit.inspection_id) {
          await conn.rollback();
          return res
            .status(400)
            .json({ error: "This visit has no inspection record." });
        }
        const audits: { action: string; metadata: Record<string, unknown> }[] =
          [];
        let stationResult = String(visit.result || "pending");
        if (resultValue) {
          if (visit.status === "complete") {
            await conn.rollback();
            return res
              .status(409)
              .json({ error: "This visit is already signed off." });
          }
          if (visit.status === "cancelled") {
            await conn.rollback();
            return res.status(400).json({ error: "This visit is cancelled." });
          }
          if (
            resultValue === "fail" &&
            (!parsed.data.failReason || !parsed.data.retestAt)
          ) {
            const [shop] = await conn.query<RowDataPacket[]>(
              "SELECT enforce_close FROM tenants WHERE id = ? LIMIT 1",
              [tenantId(req)],
            );
            if (Number(shop[0]?.enforce_close) === 1) {
              await conn.rollback();
              return res.status(400).json({
                error: "A fail needs the reason and the retest day and time.",
              });
            }
          }
          await conn.query(
            `UPDATE inspections
              SET result = ?, technician_user_id = ?, is_official = 0,
                  fail_reason = COALESCE(?, fail_reason),
                  retest_at = COALESCE(?, retest_at),
                  retest_notes = COALESCE(?, retest_notes)
            WHERE id = ? AND tenant_id = ?`,
            [
              resultValue,
              actor.id,
              parsed.data.failReason ?? null,
              parsed.data.retestAt
                ? parsed.data.retestAt.replace("T", " ").slice(0, 16) + ":00"
                : null,
              parsed.data.retestNotes ?? null,
              visit.inspection_id,
              tenantId(req),
            ],
          );
          stationResult = resultValue;
          if (
            resultValue !== "pending" &&
            visit.status !== "awaiting_signoff"
          ) {
            await conn.query(
              "UPDATE visits SET status = 'awaiting_signoff' WHERE id = ? AND tenant_id = ?",
              [visit.id, tenantId(req)],
            );
          }
          audits.push({
            action: "visit.result",
            metadata: { result: resultValue, official: false },
          });
        }
        if (status === "complete") {
          if (!["pass", "fail", "aborted"].includes(stationResult)) {
            await conn.rollback();
            return res
              .status(400)
              .json({ error: "Record a station result before sign-off." });
          }
          await conn.query(
            "UPDATE visits SET status = 'complete' WHERE id = ? AND tenant_id = ?",
            [visit.id, tenantId(req)],
          );
          await conn.query(
            `UPDATE inspections
              SET signed_off_by = ?, signed_off_at = UTC_TIMESTAMP(), is_official = 0
            WHERE id = ? AND tenant_id = ?`,
            [actor.id, visit.inspection_id, tenantId(req)],
          );
          audits.push({
            action: "visit.signoff",
            metadata: { result: stationResult, official: false },
          });
        } else if (status) {
          await conn.query(
            "UPDATE visits SET status = ? WHERE id = ? AND tenant_id = ?",
            [status, visit.id, tenantId(req)],
          );
          audits.push({ action: "visit.status", metadata: { status } });
        }
        await conn.commit();
        for (const entry of audits) {
          await writeAudit(
            tenantId(req),
            actor.id,
            entry.action,
            "visit",
            visit.id,
            entry.metadata,
          );
        }
        res.json({ ok: true, official: false });
      } catch (error) {
        await conn.rollback();
        const mapped = friendlyDbError(error);
        res.status(mapped.status).json({ error: mapped.error });
      } finally {
        conn.release();
      }
    },
  );

  app.post(
    "/api/admin/check-ins",
    requireAuth,
    requireTenant(FLOOR_WRITE),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          plate: z
            .string()
            .trim()
            .regex(/^[A-Za-z0-9]{2,8}$/),
          vin: z
            .string()
            .trim()
            .regex(/^[A-HJ-NPR-Za-hj-npr-z0-9]{17}$/),
          modelYear: z
            .number()
            .int()
            .min(1975)
            .max(new Date().getFullYear() + 1),
          make: z.string().trim().min(1).max(80),
          model: z.string().trim().min(1).max(80),
          odometer: z.number().int().nonnegative().max(9_999_999).optional(),
          firstName: z.string().trim().min(1).max(80),
          lastName: z.string().trim().min(1).max(80),
          phone: z.string().trim().min(7).max(32),
          email: z.string().trim().email().optional().or(z.literal("")),
          bodyType: z.string().trim().max(40).optional().or(z.literal("")),
          stationRequirement: z.enum(["star", "smog"]).optional(),
          dueOn: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional(),
          amountDueCents: z.number().int().nonnegative().optional(),
          renewalId: z.string().trim().max(32).optional().or(z.literal("")),
          starDestinationTenantId: z.number().int().positive().optional(),
          customerTold: z.boolean().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: "Check the plate, VIN, year, and customer phone." });
      const actor = await resolveActor(req);
      if (!isActor(actor))
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      if (
        !actor.platform &&
        (!actor.role || !FLOOR_WRITE.includes(actor.role))
      ) {
        return res
          .status(403)
          .json({ error: "You do not have access to this." });
      }
      const body = parsed.data;
      const plate = body.plate.toUpperCase();
      const vin = body.vin.toUpperCase();
      const id = tenantId(req);
      const conn = await getPool().getConnection();
      try {
        await conn.beginTransaction();
        const [shopRows] = await conn.query<RowDataPacket[]>(
          "SELECT shop_type, enforce_close, opens_at, closes_at, no_sale_daily_limit FROM tenants WHERE id = ? LIMIT 1",
          [id],
        );
        const shop = (shopRows[0] ?? {}) as RowDataPacket;
        if (Number(shop.enforce_close) === 1) {
          const [open] = await conn.query<RowDataPacket[]>(
            `SELECT v.id
             FROM visits v
             LEFT JOIN receipts r ON r.visit_id = v.id AND r.status = 'issued'
            WHERE v.tenant_id = ? AND v.checked_in_by = ?
              AND v.status NOT IN ('complete', 'cancelled')
              AND v.no_sale_reason IS NULL AND r.id IS NULL
            LIMIT 1`,
            [id, actor.id],
          );
          if (open[0]) {
            await conn.rollback();
            return res.status(409).json({
              error:
                "Close the open visit with an invoice or a no-sale reason before the next customer.",
              code: "open_visit",
              visitId: Number(open[0].id),
            });
          }
        }
        const [customers] = await conn.query<RowDataPacket[]>(
          "SELECT id FROM customers WHERE tenant_id = ? AND phone = ? ORDER BY id DESC LIMIT 1",
          [id, body.phone],
        );
        let customerId = customers[0] ? Number(customers[0].id) : 0;
        if (!customerId) {
          const [created] = await conn.query<ResultSetHeader>(
            `INSERT INTO customers (tenant_id, first_name, last_name, phone, email) VALUES (?, ?, ?, ?, ?)`,
            [id, body.firstName, body.lastName, body.phone, body.email || null],
          );
          customerId = created.insertId;
        } else {
          await conn.query(
            `UPDATE customers SET first_name = ?, last_name = ?, email = COALESCE(?, email) WHERE id = ? AND tenant_id = ?`,
            [body.firstName, body.lastName, body.email || null, customerId, id],
          );
        }
        const [vehicles] = await conn.query<RowDataPacket[]>(
          "SELECT id FROM vehicles WHERE tenant_id = ? AND vin = ? LIMIT 1",
          [id, vin],
        );
        let vehicleId = vehicles[0] ? Number(vehicles[0].id) : 0;
        if (!vehicleId) {
          const [created] = await conn.query<ResultSetHeader>(
            `INSERT INTO vehicles (tenant_id, customer_id, plate, vin, model_year, make, model, body_type, odometer)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              id,
              customerId,
              plate,
              vin,
              body.modelYear,
              body.make,
              body.model,
              body.bodyType || null,
              body.odometer ?? null,
            ],
          );
          vehicleId = created.insertId;
        } else {
          await conn.query(
            `UPDATE vehicles SET customer_id = ?, plate = ?, model_year = ?, make = ?, model = ?, odometer = COALESCE(?, odometer)
            WHERE id = ? AND tenant_id = ?`,
            [
              customerId,
              plate,
              body.modelYear,
              body.make,
              body.model,
              body.odometer ?? null,
              vehicleId,
              id,
            ],
          );
        }
        const [priorShop] = await conn.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS total FROM inspections i
           JOIN visits v ON v.id = i.visit_id
           JOIN vehicles veh ON veh.id = v.vehicle_id
          WHERE i.tenant_id = ? AND veh.vin = ? AND i.result IN ('pass','fail')`,
          [id, vin],
        );
        const [makeFails] = await conn.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS total FROM inspections i
           JOIN visits v ON v.id = i.visit_id
           JOIN vehicles veh ON veh.id = v.vehicle_id
          WHERE i.tenant_id = ? AND i.result = 'fail'
            AND veh.make = ? AND veh.model_year BETWEEN ? AND ?`,
          [id, body.make, body.modelYear - 2, body.modelYear + 2],
        );
        const [recent] = await conn.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS total FROM visits v JOIN vehicles veh ON veh.id = v.vehicle_id
          WHERE v.tenant_id = ? AND veh.vin = ? AND v.checked_in_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)`,
          [id, vin],
        );
        const [latestLookup] = await conn.query<RowDataPacket[]>(
          `SELECT raw_json FROM lookup_log WHERE tenant_id = ? AND vin = ? AND provider = 'bar'
          ORDER BY id DESC LIMIT 1`,
          [id, vin],
        );
        const lookedUp = latestLookup[0]?.raw_json
          ? parseBarHistory(
              typeof latestLookup[0].raw_json === "string"
                ? JSON.parse(String(latestLookup[0].raw_json))
                : latestLookup[0].raw_json,
            )
          : { tests: [], program: null };
        const drive = interpretDriveRisk({
          modelYear: body.modelYear,
          results: lookedUp.tests.map((test) => test.result),
          shopTestedVin: Number(priorShop[0]?.total ?? 0) > 0,
          shopMakeFailCount: Number(makeFails[0]?.total ?? 0),
        });
        const nowMinutes = pacificMinutes();
        const openMinutes = clockMinutes(shop.opens_at);
        const closeMinutes = clockMinutes(shop.closes_at);
        const afterHours =
          openMinutes != null &&
          closeMinutes != null &&
          (nowMinutes < openMinutes || nowMinutes >= closeMinutes)
            ? 1
            : 0;
        const repeatVin = Number(recent[0]?.total ?? 0) > 0 ? 1 : 0;
        const starDirected =
          body.stationRequirement === "star" ||
          Boolean(lookedUp.program?.starRequired);
        if (
          starDirected &&
          shop.shop_type === "non_star" &&
          !body.starDestinationTenantId
        ) {
          await conn.rollback();
          return res.status(400).json({
            error: "Choose the STAR station this car will be driven to.",
          });
        }
        const [visit] = await conn.query<ResultSetHeader>(
          `INSERT INTO visits (
           tenant_id, vehicle_id, customer_id, status, odometer, checked_in_by,
           station_requirement, risk_level, risk_flags, star_destination_tenant_id, driver_user_id,
           customer_told, after_hours, repeat_vin, departed_at
         ) VALUES (?, ?, ?, 'checked_in', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${body.starDestinationTenantId ? "UTC_TIMESTAMP()" : "NULL"})`,
          [
            id,
            vehicleId,
            customerId,
            body.odometer ?? null,
            actor.id,
            body.stationRequirement ?? null,
            drive.counterRisk,
            JSON.stringify(drive.flags),
            body.starDestinationTenantId ?? null,
            body.starDestinationTenantId ? actor.id : null,
            body.customerTold ? 1 : 0,
            afterHours,
            repeatVin,
          ],
        );
        const estimate = estimateFromTable(
          body.modelYear,
          await loadFailRates(),
        );
        await conn.query(
          `INSERT INTO inspections (tenant_id, visit_id, test_type, result, guidance_fail_rate_pct, guidance_risk_level, odometer, rule_version, is_official)
         VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, 0)`,
          [
            id,
            visit.insertId,
            estimate.testType,
            estimate.failRatePct,
            estimate.riskLevel,
            body.odometer ?? null,
            BAR_SOURCE,
          ],
        );
        if (
          body.dueOn &&
          body.amountDueCents != null &&
          body.stationRequirement
        ) {
          const [reminder] = await conn.query<ResultSetHeader>(
            `INSERT INTO reminders (tenant_id, customer_id, vehicle_id, kind, due_on, amount_due_cents, created_by)
           VALUES (?, ?, ?, 'registration_renewal', ?, ?, ?)`,
            [
              id,
              customerId,
              vehicleId,
              body.dueOn,
              body.amountDueCents,
              actor.id,
            ],
          );
          await conn.query(
            `INSERT INTO registration_notices
             (tenant_id, vehicle_id, customer_id, reminder_id, plate, vin, station_requirement, due_on, amount_due_cents, renewal_id, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              id,
              vehicleId,
              customerId,
              reminder.insertId,
              plate,
              vin,
              body.stationRequirement,
              body.dueOn,
              body.amountDueCents,
              body.renewalId || null,
              actor.id,
            ],
          );
        }
        await conn.commit();
        await writeAudit(
          id,
          actor.id,
          "visit.check_in",
          "visit",
          visit.insertId,
          {
            plate,
            vin,
            afterHours: Boolean(afterHours),
            repeatVin: Boolean(repeatVin),
          },
        );
        const [starShops] = await getPool().query<RowDataPacket[]>(
          `SELECT id, name, ard_number, bar_station_url FROM tenants
          WHERE shop_type = 'star' AND status = 'active' AND id <> ? ORDER BY name`,
          [id],
        );
        res.status(201).json({
          visitId: visit.insertId,
          vehicleId,
          customerId,
          guidance: estimate,
          drive,
          afterHours: Boolean(afterHours),
          repeatVin: Boolean(repeatVin),
          starShops,
        });
      } catch (error) {
        await conn.rollback();
        const mapped = friendlyDbError(error);
        res.status(mapped.status).json({ error: mapped.error });
      } finally {
        conn.release();
      }
    },
  );

  app.get(
    "/api/admin/history",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req, res) => {
      const grid = parseGrid(
        req,
        {
          testedAt: "h.tested_at",
          plate: "v.plate",
          createdAt: "h.created_at",
        },
        "createdAt",
      );
      const params: unknown[] = [tenantId(req as AuthedRequest)];
      let where = `FROM inspection_history h JOIN vehicles v ON v.id = h.vehicle_id WHERE h.tenant_id = ?`;
      where = appendFilters(where, params, req, {
        date: "h.tested_at",
        employee: "h.created_by",
      });
      where += searchClause(
        ["v.plate", "v.vin", "h.station_name", "h.result"],
        grid.q,
        params,
      );
      const page = await runPaged(
        `SELECT h.id, h.source, h.tested_at, h.result, h.station_name, h.odometer, h.notes, h.created_at,
              v.plate, v.model_year, v.make, v.model`,
        where,
        params,
        grid,
      );
      res.json(page);
    },
  );

  app.post(
    "/api/admin/history",
    requireAuth,
    requireTenant([...new Set([...INSPECT_WRITE, ...FLOOR_WRITE])]),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          plate: z.string().trim().min(2).max(16),
          testedAt: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional()
            .or(z.literal("")),
          result: z.string().trim().max(40).optional().or(z.literal("")),
          stationName: z.string().trim().max(160).optional().or(z.literal("")),
          source: z.enum(["manual", "bar", "imported"]).default("manual"),
          notes: z.string().trim().max(500).optional().or(z.literal("")),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: "Enter the plate for this history record." });
      const actor = actingUserId(req);
      if (typeof actor !== "number")
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      const plate = parsed.data.plate.toUpperCase();
      try {
        const [vehicles] = await getPool().query<RowDataPacket[]>(
          "SELECT id FROM vehicles WHERE tenant_id = ? AND plate = ? ORDER BY id DESC LIMIT 1",
          [tenantId(req), plate],
        );
        if (!vehicles[0])
          return res
            .status(404)
            .json({ error: "No vehicle with that plate is on file." });
        const [result] = await getPool().query<ResultSetHeader>(
          `INSERT INTO inspection_history (tenant_id, vehicle_id, source, tested_at, result, station_name, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            tenantId(req),
            vehicles[0].id,
            parsed.data.source,
            parsed.data.testedAt || null,
            parsed.data.result || null,
            parsed.data.stationName || null,
            parsed.data.notes || null,
            actor,
          ],
        );
        await writeAudit(
          tenantId(req),
          actor,
          "history.create",
          "inspection_history",
          result.insertId,
        );
        res.status(201).json({ id: result.insertId });
      } catch (error) {
        const mapped = friendlyDbError(error);
        res.status(mapped.status).json({ error: mapped.error });
      }
    },
  );

  app.get(
    "/api/admin/receipts",
    requireAuth,
    requireTenant(MONEY_READ),
    async (req, res) => {
      const grid = parseGrid(
        req,
        {
          createdAt: "r.created_at",
          amount: "r.amount_cents",
          status: "r.status",
        },
        "createdAt",
      );
      const params: unknown[] = [tenantId(req as AuthedRequest)];
      let where = `FROM receipts r LEFT JOIN customers c ON c.id = r.customer_id WHERE r.tenant_id = ?`;
      where = appendFilters(where, params, req, {
        date: "r.created_at",
        status: "r.status",
        employee: "r.issued_by",
      });
      where += searchClause(
        ["c.first_name", "c.last_name", "r.memo", "r.status"],
        grid.q,
        params,
      );
      const page = await runPaged(
        `SELECT r.id, r.amount_cents, r.status, r.memo, r.approval_status, r.issued_at, r.created_at, c.first_name, c.last_name`,
        where,
        params,
        grid,
      );
      res.json(page);
    },
  );

  app.post(
    "/api/admin/receipts",
    requireAuth,
    requireTenant(MONEY_WRITE),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          amountCents: z
            .number()
            .int()
            .nonnegative()
            .max(10_000_000)
            .optional(),
          memo: z.string().trim().max(255).optional().or(z.literal("")),
          status: z.enum(["draft", "issued"]).default("draft"),
          visitId: z.number().int().positive().optional(),
          paymentMethod: z.enum(["card", "cash"]).optional(),
          lines: z
            .array(
              z.object({
                kind: z.enum([
                  "smog",
                  "certificate",
                  "repair",
                  "discount",
                  "vehicle_report",
                ]),
                description: z.string().trim().max(160).optional(),
                amountCents: z.number().int().max(10_000_000),
              }),
            )
            .max(8)
            .optional(),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: "Enter a valid amount." });
      if (
        parsed.data.visitId &&
        !(await visitInShop(tenantId(req), parsed.data.visitId))
      ) {
        return res.status(404).json({ error: "Visit not found." });
      }
      const actor = await resolveActor(req);
      if (!isActor(actor))
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      if (
        !actor.platform &&
        (!actor.role || !MONEY_WRITE.includes(actor.role))
      ) {
        return res
          .status(403)
          .json({ error: "You do not have access to this." });
      }
      try {
        const lines = parsed.data.lines ?? [];
        const discount = lines.some((line) => line.kind === "discount");
        const needsApproval =
          discount &&
          !actor.platform &&
          (actor.role === "technician" || actor.role === "counter");
        const amount = lines.length
          ? lines.reduce((sum, line) => sum + line.amountCents, 0)
          : parsed.data.amountCents;
        if (amount == null || amount < 0)
          return res.status(400).json({ error: "Enter a valid amount." });
        const issued = parsed.data.status === "issued" && !needsApproval;
        const [result] = await getPool().query<ResultSetHeader>(
          `INSERT INTO receipts (tenant_id, visit_id, amount_cents, status, memo, payment_method, approval_status, issued_by, issued_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ${issued ? "UTC_TIMESTAMP()" : "NULL"})`,
          [
            tenantId(req),
            parsed.data.visitId ?? null,
            amount,
            issued ? "issued" : "draft",
            parsed.data.memo || null,
            parsed.data.paymentMethod ?? null,
            needsApproval ? "pending" : "none",
            issued ? actor.id : null,
          ],
        );
        for (const line of lines) {
          await getPool().query(
            `INSERT INTO receipt_lines (tenant_id, receipt_id, kind, description, amount_cents) VALUES (?, ?, ?, ?, ?)`,
            [
              tenantId(req),
              result.insertId,
              line.kind,
              line.description || null,
              line.amountCents,
            ],
          );
        }
        await writeAudit(
          tenantId(req),
          actor.id,
          "receipt.create",
          "receipt",
          result.insertId,
          {
            approval: needsApproval ? "pending" : "none",
          },
        );
        if (issued && parsed.data.visitId) {
          const [people] = await getPool().query<RowDataPacket[]>(
            `SELECT c.email, c.phone, c.first_name, u.first_name AS helper
             FROM visits v
             LEFT JOIN customers c ON c.id = v.customer_id
             LEFT JOIN users u ON u.id = ?
            WHERE v.id = ? AND v.tenant_id = ? LIMIT 1`,
            [actor.id, parsed.data.visitId, tenantId(req)],
          );
          const person = people[0];
          if (person && !notifySandbox()) {
            const helper = String(person.helper || "the station");
            const note = `Thank you for visiting. Who helped you today? We have ${helper} on this visit. Reply if that name is wrong.`;
            if (person.email && process.env.RESEND_API_KEY?.trim()) {
              const message = renderStationEmail({
                eyebrow: "Thank you",
                title: "Your visit is closed.",
                paragraphs: [
                  String(
                    person.first_name
                      ? `Hello ${person.first_name}.`
                      : "Hello.",
                  ),
                  note,
                ],
                footnote:
                  "This message is a receipt note. It is not an official Smog Check result.",
              });
              const resend = new Resend(process.env.RESEND_API_KEY.trim());
              const from =
                process.env.SMTP_FROM?.trim() ||
                "StarKeeper <no-reply@disruptinglabs.com>";
              await resend.emails.send({
                from,
                to: String(person.email),
                subject: `${APP_NAME} thank you`,
                text: message.text,
                html: message.html,
              });
            }
            const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
            const token = process.env.TWILIO_AUTH_TOKEN?.trim();
            const fromPhone = process.env.TWILIO_FROM?.trim();
            if (person.phone && sid && token && fromPhone) {
              await fetch(
                `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
                {
                  method: "POST",
                  headers: {
                    authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
                    "content-type": "application/x-www-form-urlencoded",
                  },
                  body: new URLSearchParams({
                    To: String(person.phone),
                    From: fromPhone,
                    Body: note,
                  }),
                },
              );
            }
          }
        }
        res.status(needsApproval ? 202 : 201).json({
          id: result.insertId,
          approval: needsApproval ? "pending" : "none",
        });
      } catch (error) {
        const mapped = friendlyDbError(error);
        res.status(mapped.status).json({ error: mapped.error });
      }
    },
  );

  app.patch(
    "/api/admin/receipts/:id",
    requireAuth,
    requireTenant(MONEY_WRITE),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          amountCents: z.number().int().nonnegative().max(10_000_000),
          memo: z.string().trim().max(255).optional().or(z.literal("")),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: "Check the amount." });
      const actor = actingUserId(req);
      if (typeof actor !== "number")
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      const [rows] = await getPool().query<RowDataPacket[]>(
        "SELECT status FROM receipts WHERE id = ? AND tenant_id = ? LIMIT 1",
        [qstr(req.params.id), tenantId(req)],
      );
      if (!rows[0])
        return res.status(404).json({ error: "Receipt not found." });
      if (rows[0].status !== "draft")
        return res
          .status(409)
          .json({ error: "An issued receipt stays as it was." });
      await getPool().query(
        "UPDATE receipts SET amount_cents = ?, memo = ? WHERE id = ? AND tenant_id = ?",
        [
          parsed.data.amountCents,
          parsed.data.memo || null,
          qstr(req.params.id),
          tenantId(req),
        ],
      );
      await writeAudit(
        tenantId(req),
        actor,
        "receipt.update",
        "receipt",
        qstr(req.params.id),
      );
      res.json({ ok: true });
    },
  );

  app.get(
    "/api/admin/reminders",
    requireAuth,
    requireTenant(MONEY_READ),
    async (req, res) => {
      const grid = parseGrid(
        req,
        { dueOn: "r.due_on", status: "r.status", kind: "r.kind" },
        "dueOn",
      );
      const params: unknown[] = [tenantId(req as AuthedRequest)];
      let where = `FROM reminders r
       LEFT JOIN vehicles v ON v.id = r.vehicle_id
       LEFT JOIN customers c ON c.id = r.customer_id
       WHERE r.tenant_id = ?`;
      where = appendFilters(where, params, req, {
        date: "r.due_on",
        status: "r.status",
        employee: "r.created_by",
      });
      where += searchClause(
        ["v.plate", "c.first_name", "c.last_name", "r.kind", "r.notes"],
        grid.q,
        params,
      );
      const page = await runPaged(
        `SELECT r.id, r.kind, r.due_on, r.status, r.channel, r.amount_due_cents, r.notes,
              v.plate, c.first_name, c.last_name`,
        where,
        params,
        grid,
      );
      res.json(page);
    },
  );

  app.post(
    "/api/admin/reminders",
    requireAuth,
    requireTenant(FLOOR_WRITE),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          kind: z.enum(["smog_due", "registration_renewal", "follow_up"]),
          dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          plate: z.string().trim().max(16).optional().or(z.literal("")),
          notes: z.string().trim().max(255).optional().or(z.literal("")),
          amountDueCents: z.number().int().nonnegative().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: "Choose a reminder type and due date." });
      const actor = actingUserId(req);
      if (typeof actor !== "number")
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      try {
        let vehicleId: number | null = null;
        let customerId: number | null = null;
        if (parsed.data.plate) {
          const [vehicles] = await getPool().query<RowDataPacket[]>(
            "SELECT id, customer_id FROM vehicles WHERE tenant_id = ? AND plate = ? ORDER BY id DESC LIMIT 1",
            [tenantId(req), parsed.data.plate.toUpperCase()],
          );
          if (!vehicles[0])
            return res
              .status(404)
              .json({ error: "No vehicle with that plate is on file." });
          vehicleId = Number(vehicles[0].id);
          customerId = vehicles[0].customer_id
            ? Number(vehicles[0].customer_id)
            : null;
        }
        const [result] = await getPool().query<ResultSetHeader>(
          `INSERT INTO reminders (tenant_id, customer_id, vehicle_id, kind, due_on, amount_due_cents, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            tenantId(req),
            customerId,
            vehicleId,
            parsed.data.kind,
            parsed.data.dueOn,
            parsed.data.amountDueCents ?? null,
            parsed.data.notes || null,
            actor,
          ],
        );
        await writeAudit(
          tenantId(req),
          actor,
          "reminder.create",
          "reminder",
          result.insertId,
        );
        res.status(201).json({ id: result.insertId });
      } catch (error) {
        const mapped = friendlyDbError(error);
        res.status(mapped.status).json({ error: mapped.error });
      }
    },
  );

  app.patch(
    "/api/admin/reminders/:id",
    requireAuth,
    requireTenant(FLOOR_WRITE),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({ dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: "Choose a due date." });
      const [rows] = await getPool().query<RowDataPacket[]>(
        "SELECT status FROM reminders WHERE id = ? AND tenant_id = ? LIMIT 1",
        [qstr(req.params.id), tenantId(req)],
      );
      if (!rows[0])
        return res.status(404).json({ error: "Reminder not found." });
      if (rows[0].status !== "scheduled")
        return res
          .status(409)
          .json({ error: "Only a scheduled reminder can change its date." });
      const actor = actingUserId(req);
      if (typeof actor !== "number")
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      await getPool().query(
        "UPDATE reminders SET due_on = ? WHERE id = ? AND tenant_id = ?",
        [parsed.data.dueOn, qstr(req.params.id), tenantId(req)],
      );
      await writeAudit(
        tenantId(req),
        actor,
        "reminder.update",
        "reminder",
        qstr(req.params.id),
      );
      res.json({ ok: true });
    },
  );

  app.get(
    "/api/admin/renewals",
    requireAuth,
    requireTenant(MONEY_READ),
    async (req, res) => {
      const grid = parseGrid(
        req,
        {
          dueOn: "n.due_on",
          plate: "n.plate",
          amount: "n.amount_due_cents",
          createdAt: "n.created_at",
        },
        "dueOn",
      );
      const params: unknown[] = [tenantId(req as AuthedRequest)];
      let where = "FROM registration_notices n WHERE n.tenant_id = ?";
      where = appendFilters(where, params, req, {
        date: "n.due_on",
        status: "n.station_requirement",
        employee: "n.created_by",
      });
      where += searchClause(
        ["n.plate", "n.vin", "n.notes", "n.station_requirement"],
        grid.q,
        params,
      );
      const page = await runPaged(
        `SELECT n.id, n.plate, n.vin, n.station_requirement, n.due_on, n.amount_due_cents, n.renewal_id, n.notes, n.created_at`,
        where,
        params,
        grid,
      );
      res.json(page);
    },
  );

  app.post(
    "/api/admin/renewals",
    requireAuth,
    requireTenant(FLOOR_WRITE),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          plate: z
            .string()
            .trim()
            .regex(/^[A-Za-z0-9]{2,8}$/),
          vin: z
            .string()
            .trim()
            .regex(/^[A-HJ-NPR-Za-hj-npr-z0-9]{17}$/)
            .optional()
            .or(z.literal("")),
          stationRequirement: z.enum(["star", "smog"]),
          dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          amountCents: z.number().int().nonnegative().max(10_000_000),
          notes: z.string().trim().max(255).optional().or(z.literal("")),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error:
            "Enter the plate, station type, due date, and amount from the notice.",
        });
      }
      const actor = actingUserId(req);
      if (typeof actor !== "number")
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      const plate = parsed.data.plate.toUpperCase();
      const vin = parsed.data.vin ? parsed.data.vin.toUpperCase() : null;
      const conn = await getPool().getConnection();
      try {
        await conn.beginTransaction();
        const [byVin] = vin
          ? await conn.query<RowDataPacket[]>(
              "SELECT id, customer_id FROM vehicles WHERE tenant_id = ? AND vin = ? ORDER BY id DESC LIMIT 1",
              [tenantId(req), vin],
            )
          : [[] as RowDataPacket[]];
        const [byPlate] = byVin[0]
          ? [[] as RowDataPacket[]]
          : await conn.query<RowDataPacket[]>(
              "SELECT id, customer_id FROM vehicles WHERE tenant_id = ? AND plate = ? ORDER BY id DESC LIMIT 1",
              [tenantId(req), plate],
            );
        const vehicle = byVin[0] ?? byPlate[0];
        const vehicleId = vehicle ? Number(vehicle.id) : null;
        const customerId = vehicle?.customer_id
          ? Number(vehicle.customer_id)
          : null;
        const [reminder] = await conn.query<ResultSetHeader>(
          `INSERT INTO reminders (tenant_id, customer_id, vehicle_id, kind, due_on, amount_due_cents, notes, created_by)
         VALUES (?, ?, ?, 'registration_renewal', ?, ?, ?, ?)`,
          [
            tenantId(req),
            customerId,
            vehicleId,
            parsed.data.dueOn,
            parsed.data.amountCents,
            parsed.data.notes || null,
            actor,
          ],
        );
        const [notice] = await conn.query<ResultSetHeader>(
          `INSERT INTO registration_notices
           (tenant_id, vehicle_id, customer_id, reminder_id, plate, vin, station_requirement, due_on, amount_due_cents, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            tenantId(req),
            vehicleId,
            customerId,
            reminder.insertId,
            plate,
            vin,
            parsed.data.stationRequirement,
            parsed.data.dueOn,
            parsed.data.amountCents,
            parsed.data.notes || null,
            actor,
          ],
        );
        await conn.commit();
        await writeAudit(
          tenantId(req),
          actor,
          "renewal.create",
          "registration_notice",
          notice.insertId,
          {
            plate,
            stationRequirement: parsed.data.stationRequirement,
          },
        );
        res
          .status(201)
          .json({ id: notice.insertId, reminderId: reminder.insertId });
      } catch (error) {
        await conn.rollback();
        const mapped = friendlyDbError(error);
        res.status(mapped.status).json({ error: mapped.error });
      } finally {
        conn.release();
      }
    },
  );

  app.get(
    "/api/admin/locations",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req, res) => {
      const grid = parseGrid(
        req,
        { name: "name", code: "code", createdAt: "created_at" },
        "name",
      );
      const params: unknown[] = [tenantId(req as AuthedRequest)];
      const where =
        "FROM locations WHERE tenant_id = ?" +
        searchClause(["name", "code", "city"], grid.q, params);
      const page = await runPaged(
        "SELECT id, name, code, star_station, city, state, phone, is_active, created_at",
        where,
        params,
        grid,
      );
      res.json(page);
    },
  );

  app.post(
    "/api/admin/locations",
    requireAuth,
    requireTenant(ADMIN_ROLES),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          name: z.string().trim().min(1).max(160),
          code: z.string().trim().min(1).max(32),
          city: z.string().trim().max(80).optional().or(z.literal("")),
          starStation: z.boolean().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: "Enter a location name and code." });
      try {
        const [result] = await getPool().query<ResultSetHeader>(
          `INSERT INTO locations (tenant_id, name, code, city, star_station) VALUES (?, ?, ?, ?, ?)`,
          [
            tenantId(req),
            parsed.data.name,
            parsed.data.code.toUpperCase(),
            parsed.data.city || null,
            parsed.data.starStation === false ? 0 : 1,
          ],
        );
        await writeAudit(
          tenantId(req),
          req.auth!.sub,
          "location.create",
          "location",
          result.insertId,
        );
        res.status(201).json({ id: result.insertId });
      } catch (error) {
        const mapped = friendlyDbError(error);
        res.status(mapped.status).json({ error: mapped.error });
      }
    },
  );

  app.patch(
    "/api/admin/locations/:id",
    requireAuth,
    requireTenant(ADMIN_ROLES),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          name: z.string().trim().min(1).max(160),
          code: z.string().trim().min(1).max(32),
          city: z.string().trim().max(80).optional().or(z.literal("")),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: "Enter a location name and code." });
      const [result] = await getPool().query<ResultSetHeader>(
        "UPDATE locations SET name = ?, code = ?, city = ? WHERE id = ? AND tenant_id = ?",
        [
          parsed.data.name,
          parsed.data.code.toUpperCase(),
          parsed.data.city || null,
          qstr(req.params.id),
          tenantId(req),
        ],
      );
      if (!result.affectedRows)
        return res.status(404).json({ error: "Location not found." });
      await writeAudit(
        tenantId(req),
        req.auth!.sub,
        "location.update",
        "location",
        qstr(req.params.id),
      );
      res.json({ ok: true });
    },
  );

  app.get(
    "/api/admin/staff",
    requireAuth,
    requireTenant(ADMIN_ROLES),
    async (req, res) => {
      const grid = parseGrid(
        req,
        { name: "u.last_name", email: "u.email", role: "m.role" },
        "name",
      );
      const params: unknown[] = [tenantId(req as AuthedRequest)];
      let where = `FROM tenant_memberships m JOIN users u ON u.id = m.user_id WHERE m.tenant_id = ?`;
      where = appendFilters(where, params, req, { status: "m.role" });
      where += searchClause(
        ["u.email", "u.first_name", "u.last_name", "m.role"],
        grid.q,
        params,
      );
      const page = await runPaged(
        "SELECT m.id, m.role, m.status, u.email, u.first_name, u.last_name, u.platform_role",
        where,
        params,
        grid,
      );
      res.json(page);
    },
  );

  app.post(
    "/api/admin/staff",
    requireAuth,
    requireTenant(STAFF_ROLES),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          email: z.string().trim().email().max(255),
          firstName: z.string().trim().min(1).max(80),
          lastName: z.string().trim().min(1).max(80),
          role: z.enum(["owner", "manager", "counter", "technician", "viewer"]),
          pin: z
            .string()
            .regex(/^\d{4,6}$/)
            .optional()
            .or(z.literal("")),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: "Enter a name, email, and role." });
      const nextPin = parsed.data.pin || "";
      if (nextPin && !shopSession(req))
        return res.status(403).json({ error: "Only an owner can set a PIN." });
      const role =
        parsed.data.role === "counter" ? "technician" : parsed.data.role;
      if (
        req.auth!.platformRole !== "platform_owner" &&
        req.auth!.role !== "owner" &&
        role === "owner"
      ) {
        return res
          .status(403)
          .json({ error: "Only an owner can add another owner." });
      }
      const email = parsed.data.email.toLowerCase();
      try {
        const [existing] = await getPool().query<RowDataPacket[]>(
          "SELECT id FROM users WHERE email = ? LIMIT 1",
          [email],
        );
        let userId = existing[0] ? Number(existing[0].id) : 0;
        if (nextPin && (await pinTakenInShop(tenantId(req), nextPin, userId))) {
          return res
            .status(409)
            .json({ error: "That PIN is already used in this shop." });
        }
        if (!userId) {
          const [created] = await getPool().query<ResultSetHeader>(
            `INSERT INTO users (email, first_name, last_name, status) VALUES (?, ?, ?, 'active')`,
            [email, parsed.data.firstName, parsed.data.lastName],
          );
          userId = created.insertId;
        }
        if (
          role === "manager" &&
          (await managerClaimedElsewhere(userId, tenantId(req)))
        ) {
          return res
            .status(409)
            .json({ error: "A manager can belong to one shop only." });
        }
        const [result] = await getPool().query<ResultSetHeader>(
          `INSERT INTO tenant_memberships (tenant_id, user_id, role, status) VALUES (?, ?, ?, 'active')`,
          [tenantId(req), userId, role],
        );
        if (nextPin) {
          const hashed = hashPin(nextPin);
          await getPool().query(
            "UPDATE tenant_memberships SET pin_hash = ?, pin_salt = ? WHERE id = ? AND tenant_id = ?",
            [hashed.hash, hashed.salt, result.insertId, tenantId(req)],
          );
        }
        await writeAudit(
          tenantId(req),
          req.auth!.sub,
          "staff.create",
          "membership",
          result.insertId,
          {
            email,
            role,
          },
        );
        res.status(201).json({ id: result.insertId });
      } catch (error) {
        const mapped = friendlyDbError(error);
        res.status(mapped.status).json({ error: mapped.error });
      }
    },
  );

  app.patch(
    "/api/admin/staff/:id",
    requireAuth,
    requireTenant(STAFF_ROLES),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          role: z.enum(["owner", "manager", "counter", "technician", "viewer"]),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: "Choose a role." });
      const role =
        parsed.data.role === "counter" ? "technician" : parsed.data.role;
      if (
        req.auth!.platformRole !== "platform_owner" &&
        req.auth!.role !== "owner" &&
        role === "owner"
      ) {
        return res
          .status(403)
          .json({ error: "Only an owner can add another owner." });
      }
      const [rows] = await getPool().query<RowDataPacket[]>(
        "SELECT id, user_id, role FROM tenant_memberships WHERE id = ? AND tenant_id = ? LIMIT 1",
        [qstr(req.params.id), tenantId(req)],
      );
      if (!rows[0])
        return res.status(404).json({ error: "Staff member not found." });
      const platform = req.auth!.platformRole === "platform_owner";
      if (!platform && Number(rows[0].user_id) === Number(req.auth!.sub)) {
        return res
          .status(403)
          .json({ error: "You cannot change your own role." });
      }
      if (!platform && req.auth!.role !== "owner" && rows[0].role === "owner") {
        return res
          .status(403)
          .json({ error: "Only an owner can change another owner." });
      }
      if (rows[0].role === "owner" && role !== "owner") {
        const [owners] = await getPool().query<RowDataPacket[]>(
          "SELECT COUNT(*) AS n FROM tenant_memberships WHERE tenant_id = ? AND role = 'owner' AND status = 'active'",
          [tenantId(req)],
        );
        if (Number(owners[0]?.n ?? 0) <= 1)
          return res
            .status(409)
            .json({ error: "A shop needs at least one owner." });
      }
      if (
        role === "manager" &&
        (await managerClaimedElsewhere(Number(rows[0].user_id), tenantId(req)))
      ) {
        return res
          .status(409)
          .json({ error: "A manager can belong to one shop only." });
      }
      await getPool().query(
        "UPDATE tenant_memberships SET role = ? WHERE id = ? AND tenant_id = ?",
        [role, qstr(req.params.id), tenantId(req)],
      );
      await writeAudit(
        tenantId(req),
        req.auth!.sub,
        "staff.update",
        "membership",
        qstr(req.params.id),
        { role },
      );
      res.json({ ok: true });
    },
  );

  app.post(
    "/api/admin/staff/:id/pin",
    requireAuth,
    requireTenant(SETTINGS_ROLES),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({ pin: z.string().regex(/^\d{4,6}$/) })
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: "Use a PIN of 4 to 6 digits." });
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT m.id, m.user_id FROM tenant_memberships m
        WHERE m.id = ? AND m.tenant_id = ? AND m.status = 'active' LIMIT 1`,
        [qstr(req.params.id), tenantId(req)],
      );
      if (!rows[0])
        return res.status(404).json({ error: "Staff member not found." });
      const userId = Number(rows[0].user_id);
      if (await pinTakenInShop(tenantId(req), parsed.data.pin, userId)) {
        return res
          .status(409)
          .json({ error: "That PIN is already used in this shop." });
      }
      const next = hashPin(parsed.data.pin);
      await getPool().query(
        "UPDATE tenant_memberships SET pin_hash = ?, pin_salt = ? WHERE id = ? AND tenant_id = ?",
        [next.hash, next.salt, rows[0].id, tenantId(req)],
      );
      await writeAudit(
        tenantId(req),
        Number(req.auth!.sub),
        "staff.pin",
        "user",
        userId,
      );
      res.json({ ok: true });
    },
  );

  app.get(
    "/api/admin/audit",
    requireAuth,
    requireTenant(ADMIN_ROLES),
    async (req, res) => {
      const grid = parseGrid(
        req,
        { createdAt: "a.created_at", action: "a.action" },
        "createdAt",
      );
      const params: unknown[] = [tenantId(req as AuthedRequest)];
      let where = `FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id WHERE a.tenant_id = ?`;
      where = appendFilters(where, params, req, {
        date: "a.created_at",
        employee: "a.actor_user_id",
      });
      where += searchClause(
        ["a.action", "a.entity_type", "u.email"],
        grid.q,
        params,
      );
      const page = await runPaged(
        `SELECT a.id, a.action, a.entity_type, a.entity_id, a.created_at, u.email, u.first_name, u.last_name`,
        where,
        params,
        grid,
      );
      res.json(page);
    },
  );

  app.post(
    "/api/auth/pin/set",
    requireAuth,
    async (req: AuthedRequest, res) => {
      if (req.bearer && (await consoleIsLocked(req.bearer))) {
        return res.status(423).json({
          error: "Enter a PIN to open the counter.",
          code: "console_locked",
        });
      }
      const parsed = z
        .object({
          pin: z.string().regex(/^\d{4,6}$/),
          currentPin: z
            .string()
            .regex(/^\d{4,6}$/)
            .optional(),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: "Use a PIN of 4 to 6 digits." });
      if (!req.auth?.tenantId)
        return res.status(403).json({ error: "Choose a station first." });
      const [rows] = await getPool().query<RowDataPacket[]>(
        "SELECT pin_hash, pin_salt FROM tenant_memberships WHERE tenant_id = ? AND user_id = ? AND status = 'active' LIMIT 1",
        [tenantId(req), req.auth!.sub],
      );
      if (!rows[0])
        return res
          .status(403)
          .json({ error: "You do not have access to this." });
      const current = rows[0];
      if (
        current?.pin_hash &&
        (!parsed.data.currentPin ||
          !pinMatches(
            parsed.data.currentPin,
            String(current.pin_hash),
            String(current.pin_salt),
          ))
      ) {
        return res.status(401).json({ error: "Enter your current PIN." });
      }
      if (await pinTakenInShop(tenantId(req), parsed.data.pin, req.auth.sub)) {
        return res
          .status(409)
          .json({ error: "That PIN is already used in this shop." });
      }
      const next = hashPin(parsed.data.pin);
      await getPool().query(
        "UPDATE tenant_memberships SET pin_hash = ?, pin_salt = ? WHERE tenant_id = ? AND user_id = ?",
        [next.hash, next.salt, tenantId(req), req.auth!.sub],
      );
      res.json({ ok: true });
    },
  );

  app.post(
    "/api/auth/pin/verify",
    requireAuth,
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({ pin: z.string().regex(/^\d{4,6}$/) })
        .safeParse(req.body);
      if (!parsed.success || !req.auth?.tenantId)
        return res.status(400).json({ error: "Use a PIN of 4 to 6 digits." });
      const sessionKey = `${tenantId(req)}:${req.auth.sub}`;
      const shopKey = String(tenantId(req));
      if (
        (await overLimit("pin_fail", sessionKey, 5, 15)) ||
        (await overLimit("pin_fail_shop", shopKey, 30, 15))
      ) {
        return res.status(429).json({
          error: "Too many PIN tries. Wait 15 minutes and try again.",
          code: "pin_locked",
        });
      }
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT u.id, u.first_name, u.last_name, m.pin_hash, m.pin_salt, m.role
         FROM tenant_memberships m
         JOIN users u ON u.id = m.user_id
        WHERE m.tenant_id = ? AND m.status = 'active' AND u.status = 'active' AND m.pin_hash IS NOT NULL`,
        [tenantId(req)],
      );
      const match = rows.find((row) =>
        pinMatches(parsed.data.pin, String(row.pin_hash), String(row.pin_salt)),
      );
      if (!match) {
        await recordAttempt("pin_fail", sessionKey);
        await recordAttempt("pin_fail_shop", shopKey);
        return res.status(401).json({ error: "That PIN is not recognized." });
      }
      if (shopSession(req) && String(match.role) !== "owner") {
        const [self] = await getPool().query<RowDataPacket[]>(
          "SELECT pin_hash FROM tenant_memberships WHERE tenant_id = ? AND user_id = ? LIMIT 1",
          [tenantId(req), req.auth!.sub],
        );
        if (!self[0]?.pin_hash) {
          return res
            .status(409)
            .json({ error: "Set your PIN before switching to someone else." });
        }
      }
      if (!shopSession(req) && Number(match.id) !== Number(req.auth!.sub)) {
        await recordAttempt("pin_fail", sessionKey);
        return res.status(401).json({ error: "That PIN is not recognized." });
      }
      const pinToken = jwt.sign(
        {
          sub: Number(match.id),
          tenantId: tenantId(req),
          role: match.role,
          purpose: "pin",
        },
        jwtSecret(),
        { expiresIn: "12h" },
      );
      if (req.bearer) await unlockConsole(req.bearer);
      res.json({
        pinToken,
        userId: Number(match.id),
        firstName: match.first_name,
        lastName: match.last_name,
        role: match.role,
      });
    },
  );

  app.get(
    "/api/admin/directory",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req: AuthedRequest, res) => {
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT u.id, u.first_name, u.last_name, m.role
         FROM tenant_memberships m JOIN users u ON u.id = m.user_id
        WHERE m.tenant_id = ? AND m.status = 'active' ORDER BY u.last_name, u.first_name`,
        [tenantId(req)],
      );
      res.json({ data: rows });
    },
  );

  app.get(
    "/api/admin/star-shops",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req: AuthedRequest, res) => {
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT id, name, slug, ard_number, bar_station_url FROM tenants
        WHERE shop_type = 'star' AND status = 'active' AND id <> ? ORDER BY name`,
        [tenantId(req)],
      );
      res.json({ data: rows });
    },
  );

  app.post(
    "/api/admin/lookups",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          provider: z.enum(["bar", "autocheck", "vinaudit"]),
          vin: z
            .string()
            .trim()
            .regex(/^[A-HJ-NPR-Za-hj-npr-z0-9]{17}$/),
          visitId: z.number().int().positive().optional(),
          summary: z.string().trim().max(500).optional(),
          manual: z
            .object({
              starRequired: z.boolean(),
              refereeDirected: z.boolean().optional(),
              tests: z
                .array(
                  z.object({
                    result: z.enum(["pass", "fail"]),
                    testDate: z
                      .string()
                      .regex(/^\d{4}-\d{2}-\d{2}$/)
                      .optional(),
                  }),
                )
                .max(8)
                .optional(),
            })
            .optional(),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: "Enter a valid VIN." });
      if (
        parsed.data.visitId &&
        !(await visitInShop(tenantId(req), parsed.data.visitId))
      ) {
        return res.status(404).json({ error: "Visit not found." });
      }
      const actor = await resolveActor(req);
      if (!isActor(actor))
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      const vin = parsed.data.vin.toUpperCase();
      try {
        if (parsed.data.provider === "bar") {
          const history = await fetchBarHistory(vin, String(actor.id));
          const typedPayload =
            !history.configured && parsed.data.manual
              ? manualBarRecord(parsed.data.manual)
              : null;
          const typed = typedPayload ? parseBarHistory(typedPayload) : null;
          const summary = history.configured
            ? `${history.tests.length} BAR tests. STAR directed: ${history.program?.starRequired ? "yes" : "no"}.`
            : typed
              ? `Entered from the public BAR page. ${typed.tests.length} tests. STAR directed: ${typed.program?.starRequired ? "yes" : "no"}.`
              : parsed.data.summary ||
                "BAR history is not connected yet. Enter the history from the public page.";
          const record = history.configured
            ? {
                VehicleTestHistory: history.tests.map((test) => ({
                  Result: test.result,
                  TestDate: test.testDate,
                  Certificate: test.certificate,
                  RefereeInspection: test.referee ? "Y" : "N",
                })),
                VehicleProgramInfo: history.program
                  ? {
                      StarRequired: history.program.starRequired ? "Y" : "N",
                      RefereeDirected: history.program.refereeDirected
                        ? "Y"
                        : "N",
                      ProgramArea: history.program.programArea,
                      Make: history.program.make,
                      Model: history.program.model,
                      Year: history.program.year,
                    }
                  : null,
              }
            : typedPayload;
          const read = history.configured ? history : typed;
          await getPool().query(
            `INSERT INTO lookup_log (tenant_id, visit_id, user_id, provider, vin, configured, star_required, summary, raw_json)
           VALUES (?, ?, ?, 'bar', ?, ?, ?, ?, ?)`,
            [
              tenantId(req),
              parsed.data.visitId ?? null,
              actor.id,
              vin,
              history.configured ? 1 : 0,
              read?.program ? (read.program.starRequired ? "yes" : "no") : null,
              summary,
              record ? JSON.stringify(record) : null,
            ],
          );
          return res.json({
            provider: "bar",
            configured: history.configured,
            source: history.configured ? "api" : typed ? "public_page" : "none",
            tests: read?.tests ?? [],
            program: read?.program ?? null,
            summary,
          });
        }
        if (parsed.data.provider === "vinaudit") {
          const [priorRows] = await getPool().query<RowDataPacket[]>(
            `SELECT raw_json FROM lookup_log
            WHERE tenant_id = ? AND vin = ? AND provider = 'vinaudit' AND configured = 1 AND raw_json IS NOT NULL
              AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 90 DAY)
            ORDER BY created_at DESC LIMIT 1`,
            [tenantId(req), vin],
          );
          let priorId = "";
          const priorRaw = priorRows[0]?.raw_json;
          if (priorRaw) {
            try {
              const parsedRaw =
                typeof priorRaw === "string" ? JSON.parse(priorRaw) : priorRaw;
              if (
                parsedRaw &&
                typeof parsedRaw === "object" &&
                (parsedRaw as { id?: unknown }).id
              ) {
                priorId = String((parsedRaw as { id: unknown }).id);
              }
            } catch {
              priorId = "";
            }
          }
          const remote = await fetchVinAudit(vin, {
            reportId: priorId || undefined,
          });
          const summary = remote.configured
            ? remote.summary
            : parsed.data.summary ||
              "VinAudit is not connected yet. Title history stays off until the key is set.";
          const raw = remote.configured
            ? JSON.stringify({
                id: remote.reportId,
                reused: remote.reused,
                ...remote.report,
              })
            : null;
          await getPool().query(
            `INSERT INTO lookup_log (tenant_id, visit_id, user_id, provider, vin, configured, summary, raw_json)
           VALUES (?, ?, ?, 'vinaudit', ?, ?, ?, ?)`,
            [
              tenantId(req),
              parsed.data.visitId ?? null,
              actor.id,
              vin,
              remote.configured ? 1 : 0,
              summary,
              raw,
            ],
          );
          return res.json({
            provider: "vinaudit",
            configured: remote.configured,
            source: remote.configured
              ? remote.reused
                ? "cache"
                : "api"
              : "none",
            reportId: remote.configured ? remote.reportId : null,
            summary,
          });
        }
        const remote = parsed.data.summary
          ? { configured: false as const }
          : await fetchAutoCheck(vin);
        const summary = remote.configured
          ? remote.summary
          : parsed.data.summary || "AutoCheck is not connected yet.";
        await getPool().query(
          `INSERT INTO lookup_log (tenant_id, visit_id, user_id, provider, vin, configured, summary)
         VALUES (?, ?, ?, 'autocheck', ?, ?, ?)`,
          [
            tenantId(req),
            parsed.data.visitId ?? null,
            actor.id,
            vin,
            remote.configured ? 1 : 0,
            summary,
          ],
        );
        res.json({
          provider: "autocheck",
          configured: remote.configured,
          summary,
        });
      } catch (error) {
        const mapped = friendlyDbError(error);
        const message = error instanceof Error ? error.message : mapped.error;
        if (/^VinAudit\b/.test(message) || message.includes("VinAudit")) {
          console.error("[lookup] vinaudit failed:", message);
          return res
            .status(502)
            .json({ error: "VinAudit could not read that VIN. Try again." });
        }
        res.status(mapped.status).json({ error: mapped.error });
      }
    },
  );

  app.post(
    "/api/admin/visits/:id/no-sale",
    requireAuth,
    requireTenant(FLOOR_WRITE),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          reason: z.enum([
            "price",
            "left",
            "not_ready",
            "return_later",
            "other_shop",
            "sent_to_star",
            "other",
          ]),
          note: z.string().trim().min(12).max(500),
          returnOn: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional(),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: "Choose a reason and write at least one sentence." });
      if (parsed.data.reason === "return_later" && !parsed.data.returnOn) {
        return res
          .status(400)
          .json({ error: "Choose the day the customer will return." });
      }
      const actor = await resolveActor(req);
      if (!isActor(actor))
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      const [rows] = await getPool().query<RowDataPacket[]>(
        "SELECT id, no_sale_reason, no_sale_note, customer_id, vehicle_id FROM visits WHERE id = ? AND tenant_id = ? LIMIT 1",
        [qstr(req.params.id), tenantId(req)],
      );
      const visit = rows[0];
      if (!visit) return res.status(404).json({ error: "Visit not found." });
      if (visit.no_sale_reason) {
        const note = `${visit.no_sale_note || ""}\n${parsed.data.note}`
          .trim()
          .slice(0, 500);
        await getPool().query(
          "UPDATE visits SET no_sale_note = ? WHERE id = ? AND tenant_id = ?",
          [note, visit.id, tenantId(req)],
        );
        return res.json({ ok: true, appended: true });
      }
      const [shop] = await getPool().query<RowDataPacket[]>(
        "SELECT shop_type FROM tenants WHERE id = ? LIMIT 1",
        [tenantId(req)],
      );
      if (
        parsed.data.reason === "sent_to_star" &&
        shop[0]?.shop_type !== "non_star"
      ) {
        return res
          .status(400)
          .json({ error: "That reason is only for a non-STAR shop." });
      }
      await getPool().query(
        `UPDATE visits SET no_sale_reason = ?, no_sale_note = ?, no_sale_return_on = ?, no_sale_by = ?, no_sale_at = UTC_TIMESTAMP(), status = 'cancelled'
        WHERE id = ? AND tenant_id = ?`,
        [
          parsed.data.reason,
          parsed.data.note,
          parsed.data.returnOn ?? null,
          actor.id,
          visit.id,
          tenantId(req),
        ],
      );
      if (parsed.data.returnOn) {
        await getPool().query(
          `INSERT INTO reminders (tenant_id, customer_id, vehicle_id, kind, due_on, notes, created_by)
         VALUES (?, ?, ?, 'follow_up', ?, ?, ?)`,
          [
            tenantId(req),
            visit.customer_id,
            visit.vehicle_id,
            parsed.data.returnOn,
            parsed.data.note.slice(0, 255),
            actor.id,
          ],
        );
      }
      await writeAudit(
        tenantId(req),
        actor.id,
        "visit.no_sale",
        "visit",
        visit.id,
        { reason: parsed.data.reason },
      );
      res.json({ ok: true });
    },
  );

  app.post(
    "/api/admin/visits/:id/photos",
    requireAuth,
    requireTenant(FLOOR_WRITE),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          kind: z.enum(["plate", "car", "report"]),
          dataUrl: z.string().min(20).max(2_000_000),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: "That photo is missing or too large." });
      const match = parsed.data.dataUrl.match(
        /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/,
      );
      if (!match)
        return res
          .status(400)
          .json({ error: "Use a JPEG, PNG, or WebP photo." });
      const image = Buffer.from(match[2], "base64");
      if (image.length > 1_200_000)
        return res.status(400).json({ error: "That photo is too large." });
      const actor = await resolveActor(req);
      if (!isActor(actor))
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      const [visit] = await getPool().query<RowDataPacket[]>(
        "SELECT id FROM visits WHERE id = ? AND tenant_id = ? LIMIT 1",
        [qstr(req.params.id), tenantId(req)],
      );
      if (!visit[0]) return res.status(404).json({ error: "Visit not found." });
      const [result] = await getPool().query<ResultSetHeader>(
        `INSERT INTO visit_photos (tenant_id, visit_id, kind, content_type, image, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
        [
          tenantId(req),
          visit[0].id,
          parsed.data.kind,
          match[1],
          image,
          actor.id,
        ],
      );
      res.status(201).json({ id: result.insertId });
    },
  );

  app.post(
    "/api/admin/punches",
    requireAuth,
    requireTenant(FLOOR_WRITE),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({ action: z.enum(["in", "out"]) })
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: "Choose in or out." });
      const actor = await resolveActor(req);
      if (!isActor(actor))
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      if (parsed.data.action === "in") {
        await getPool().query(
          `INSERT INTO time_punches (tenant_id, user_id, punched_in_at) VALUES (?, ?, UTC_TIMESTAMP())`,
          [tenantId(req), actor.id],
        );
      } else {
        await getPool().query(
          `UPDATE time_punches SET punched_out_at = UTC_TIMESTAMP()
          WHERE tenant_id = ? AND user_id = ? AND punched_out_at IS NULL
          ORDER BY id DESC LIMIT 1`,
          [tenantId(req), actor.id],
        );
      }
      res.json({ ok: true });
    },
  );

  app.post(
    "/api/admin/cash-closes",
    requireAuth,
    requireTenant(APPROVE_ROLES),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          cashCents: z.number().int().nonnegative(),
          cardCents: z.number().int().nonnegative(),
          note: z.string().trim().max(255).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: "Enter the cash and card totals." });
      const actor = await resolveActor(req);
      if (!isActor(actor))
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      const [sum] = await getPool().query<RowDataPacket[]>(
        `SELECT COALESCE(SUM(amount_cents), 0) AS total FROM receipts
        WHERE tenant_id = ? AND issued_by = ? AND status = 'issued' AND DATE(issued_at) = ?`,
        [tenantId(req), actor.id, parsed.data.businessDate],
      );
      const invoiceCents = Number(sum[0]?.total ?? 0);
      const [result] = await getPool().query<ResultSetHeader>(
        `INSERT INTO cash_closes (tenant_id, user_id, business_date, cash_cents, card_cents, invoice_cents, note)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          tenantId(req),
          actor.id,
          parsed.data.businessDate,
          parsed.data.cashCents,
          parsed.data.cardCents,
          invoiceCents,
          parsed.data.note || null,
        ],
      );
      res.status(201).json({
        id: result.insertId,
        invoiceCents,
        varianceCents:
          parsed.data.cashCents + parsed.data.cardCents - invoiceCents,
      });
    },
  );

  app.post(
    "/api/admin/receipts/:id/decision",
    requireAuth,
    requireTenant(APPROVE_ROLES),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          decision: z.enum(["approved", "rejected"]),
          reason: z.string().trim().min(3).max(255),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: "Write the reason for this decision." });
      const actor = await resolveActor(req);
      if (!isActor(actor))
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      if (
        !actor.platform &&
        (!actor.role || !APPROVE_ROLES.includes(actor.role))
      ) {
        return res
          .status(403)
          .json({ error: "An owner or manager must approve this." });
      }
      const issued = parsed.data.decision === "approved";
      const [result] = await getPool().query<ResultSetHeader>(
        `UPDATE receipts
          SET approval_status = ?, approval_reason = ?, approved_by = ?, approved_at = UTC_TIMESTAMP(),
              status = ?, issued_by = ?, issued_at = ${issued ? "UTC_TIMESTAMP()" : "issued_at"}
        WHERE id = ? AND tenant_id = ? AND approval_status = 'pending'`,
        [
          parsed.data.decision,
          parsed.data.reason,
          actor.id,
          issued ? "issued" : "void",
          issued ? actor.id : null,
          qstr(req.params.id),
          tenantId(req),
        ],
      );
      if (!result.affectedRows)
        return res
          .status(404)
          .json({ error: "That receipt is not waiting for approval." });
      res.json({ ok: true });
    },
  );

  app.patch(
    "/api/admin/settings/shop",
    requireAuth,
    requireTenant(SETTINGS_ROLES),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          shopType: z.enum(["star", "non_star"]),
          ardNumber: z.string().trim().max(32).optional().or(z.literal("")),
          opensAt: z
            .string()
            .regex(/^\d{2}:\d{2}$/)
            .optional(),
          closesAt: z
            .string()
            .regex(/^\d{2}:\d{2}$/)
            .optional(),
          noSaleDailyLimit: z.number().int().min(1).max(50).optional(),
          idleLockMinutes: z.number().int().min(1).max(60).optional(),
          serviceMode: z.enum(["smog", "safety"]).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: "Check the shop settings." });
      const ard = parsed.data.ardNumber || null;
      const url = ard
        ? `https://www.bar.ca.gov/star/report/station?id=${ard.replace(/^TC/i, "")}`
        : null;
      await getPool().query(
        `UPDATE tenants
          SET shop_type = ?, service_mode = COALESCE(?, service_mode), ard_number = ?, bar_station_url = COALESCE(?, bar_station_url),
              opens_at = COALESCE(?, opens_at), closes_at = COALESCE(?, closes_at),
              no_sale_daily_limit = COALESCE(?, no_sale_daily_limit),
              idle_lock_minutes = COALESCE(?, idle_lock_minutes)
        WHERE id = ?`,
        [
          parsed.data.shopType,
          parsed.data.serviceMode ?? null,
          ard,
          url,
          parsed.data.opensAt ? `${parsed.data.opensAt}:00` : null,
          parsed.data.closesAt ? `${parsed.data.closesAt}:00` : null,
          parsed.data.noSaleDailyLimit ?? null,
          parsed.data.idleLockMinutes ?? null,
          tenantId(req),
        ],
      );
      await getPool().query(
        "UPDATE locations SET star_station = ? WHERE tenant_id = ?",
        [parsed.data.shopType === "star" ? 1 : 0, tenantId(req)],
      );
      res.json({ ok: true });
    },
  );

  app.get(
    "/api/admin/reports/day",
    requireAuth,
    requireTenant(INSIGHT_ROLES),
    async (req: AuthedRequest, res) => {
      const id = tenantId(req);
      const db = getPool();
      const [noSales] = await db.query<RowDataPacket[]>(
        `SELECT u.id AS user_id, u.first_name, u.last_name, COUNT(*) AS total
         FROM visits v JOIN users u ON u.id = v.no_sale_by
        WHERE v.tenant_id = ? AND v.no_sale_at >= UTC_DATE()
        GROUP BY u.id, u.first_name, u.last_name`,
        [id],
      );
      const [limitRows] = await db.query<RowDataPacket[]>(
        "SELECT no_sale_daily_limit FROM tenants WHERE id = ? LIMIT 1",
        [id],
      );
      const limit = Number(limitRows[0]?.no_sale_daily_limit ?? 3);
      const [techs] = await db.query<RowDataPacket[]>(
        `SELECT u.id AS user_id, u.first_name, u.last_name,
              SUM(i.result = 'pass') AS passes,
              SUM(i.result IN ('pass','fail')) AS decided,
              AVG(i.guidance_fail_rate_pct) AS year_fail
         FROM inspections i
         JOIN users u ON u.id = i.technician_user_id
        WHERE i.tenant_id = ? AND i.result IN ('pass','fail')
        GROUP BY u.id, u.first_name, u.last_name`,
        [id],
      );
      const [gaps] = await db.query<RowDataPacket[]>(
        `SELECT v.id, veh.vin, veh.plate
         FROM visits v JOIN vehicles veh ON veh.id = v.vehicle_id
        WHERE v.tenant_id = ? AND v.checked_in_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)
          AND NOT EXISTS (
            SELECT 1 FROM lookup_log l WHERE l.tenant_id = v.tenant_id AND l.vin = veh.vin AND l.created_at >= DATE_SUB(v.checked_in_at, INTERVAL 1 DAY)
          )
        ORDER BY v.id DESC LIMIT 50`,
        [id],
      );
      const [flags] = await db.query<RowDataPacket[]>(
        `SELECT id, after_hours, repeat_vin, checked_in_at FROM visits
        WHERE tenant_id = ? AND (after_hours = 1 OR repeat_vin = 1)
          AND checked_in_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)
        ORDER BY id DESC LIMIT 50`,
        [id],
      );
      res.json({
        noSaleLimit: limit,
        noSales: noSales.map((row) => ({
          ...row,
          alert: Number(row.total) >= limit,
        })),
        technicians: techs.map((row) => {
          const decided = Number(row.decided || 0);
          const passRate = decided ? Number(row.passes) / decided : 0;
          return {
            userId: row.user_id,
            firstName: row.first_name,
            lastName: row.last_name,
            decided,
            passRate,
            yearFailPct: row.year_fail == null ? null : Number(row.year_fail),
            review: decided >= 5 && passRate >= 0.95,
          };
        }),
        lookupGaps: gaps,
        flags,
      });
    },
  );

  app.get(
    "/api/admin/settings",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req: AuthedRequest, res) => {
      const [rows] = await getPool().query<RowDataPacket[]>(
        "SELECT setting_key, setting_value FROM system_settings",
      );
      const [tenantRows] = await getPool().query<RowDataPacket[]>(
        `SELECT id, slug, name, legal_name, timezone, status, shop_type, service_mode, ard_number, bar_station_url,
              opens_at, closes_at, no_sale_daily_limit, enforce_close, idle_lock_minutes
         FROM tenants WHERE id = ? LIMIT 1`,
        [tenantId(req)],
      );
      const settings: Record<string, string | null> = {};
      for (const row of rows)
        settings[String(row.setting_key)] = row.setting_value ?? null;
      const [selfPin] = await getPool().query<RowDataPacket[]>(
        "SELECT pin_hash FROM tenant_memberships WHERE tenant_id = ? AND user_id = ? LIMIT 1",
        [tenantId(req), req.auth!.sub],
      );
      res.json({
        tenant: tenantRows[0] ?? null,
        settings,
        selfPinSet: Boolean(selfPin[0]?.pin_hash),
      });
    },
  );

  const sendDueReminders = async (req: Request, res: Response) => {
    const secret = process.env.CRON_SECRET?.trim();
    const header = qstr(req.headers.authorization);
    if (!secret || header !== `Bearer ${secret}`) {
      return res.status(401).json({ error: "Unauthorized." });
    }
    const [rows] = await getPool().query<RowDataPacket[]>(
      `SELECT r.id, r.kind, r.due_on, r.amount_due_cents, c.email, c.first_name, v.plate
         FROM reminders r
         LEFT JOIN customers c ON c.id = r.customer_id
         LEFT JOIN vehicles v ON v.id = r.vehicle_id
        WHERE r.status = 'scheduled' AND r.due_on <= UTC_DATE()
          AND c.email IS NOT NULL AND TRIM(c.email) <> ''
        ORDER BY r.due_on ASC, r.id ASC
        LIMIT 200`,
    );
    const [missing] = await getPool().query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total
         FROM reminders r
         LEFT JOIN customers c ON c.id = r.customer_id
        WHERE r.status = 'scheduled' AND r.due_on <= UTC_DATE()
          AND (c.email IS NULL OR TRIM(c.email) = '')`,
    );
    const skippedNoEmail = Number(missing[0]?.total ?? 0);
    if (notifySandbox()) {
      return res.json({
        ok: true,
        sandbox: true,
        due: rows.length,
        sent: 0,
        skipped: skippedNoEmail,
      });
    }
    let sent = 0;
    let skipped = skippedNoEmail;
    const key = process.env.RESEND_API_KEY?.trim();
    const resend = key ? new Resend(key) : null;
    const from =
      process.env.SMTP_FROM?.trim() ||
      "StarKeeper <no-reply@disruptinglabs.com>";
    const kindLabel: Record<string, string> = {
      smog_due: "smog check",
      registration_renewal: "registration renewal",
      follow_up: "follow-up",
    };
    for (const row of rows) {
      if (!row.email || !resend) {
        skipped += 1;
        continue;
      }
      const due = formatDueDate(row.due_on);
      const kind = kindLabel[String(row.kind)] || "station";
      const plate = row.plate ? ` for plate ${row.plate}` : "";
      const amount =
        row.amount_due_cents == null
          ? ""
          : ` Amount due: $${(Number(row.amount_due_cents) / 100).toFixed(2)}.`;
      const greeting = row.first_name ? `Hello ${row.first_name},` : "Hello,";
      const message = renderStationEmail({
        eyebrow: "Reminder",
        title: "A visit detail is due.",
        paragraphs: [
          `${greeting} Your ${kind} reminder is due on ${due}${plate}.${amount}`,
        ],
        footnote:
          "This is a reminder from your station. It is not an official Smog Check result.",
      });
      const result = await resend.emails.send({
        from,
        to: String(row.email),
        subject: `${APP_NAME} reminder`,
        text: message.text,
        html: message.html,
      });
      if (!result.error) {
        await getPool().query(
          "UPDATE reminders SET status = 'sent' WHERE id = ?",
          [row.id],
        );
        sent += 1;
      } else {
        skipped += 1;
        console.error("[reminders] send failed:", result.error.message);
      }
    }
    res.json({ ok: true, due: rows.length, sent, skipped });
  };
  app.get(
    "/api/admin/visits/:id/vehicle-reports",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req: AuthedRequest, res) => {
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT r.id, r.mode, r.vin, r.consent_name, r.status, r.job_status, r.error_code,
                r.eta_seconds, r.expires_at, r.created_at, r.completed_at,
                u.first_name, u.last_name
           FROM vehicle_reports r LEFT JOIN users u ON u.id = r.user_id
          WHERE r.tenant_id = ? AND r.visit_id = ? ORDER BY r.id DESC`,
        [tenantId(req), qstr(req.params.id)],
      );
      res.json({
        data: rows,
        mode: autoCheckMode(),
        retentionDays: VEHICLE_REPORT_RETENTION_DAYS,
      });
    },
  );

  app.post(
    "/api/admin/visits/:id/vehicle-reports",
    requireAuth,
    requireTenant(FLOOR_WRITE),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          consentName: z.string().trim().min(2).max(120),
          consent: z.literal(true),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({
            error:
              "The customer must ask for the report. Enter their name and confirm.",
          });
      const actor = await resolveActor(req);
      if (!isActor(actor))
        return res
          .status(actor.status)
          .json({ error: actor.error, code: actor.code });
      const [visits] = await getPool().query<RowDataPacket[]>(
        `SELECT v.id, v.odometer, ve.vin, ve.model_year, ve.make, ve.model, t.name AS shop_name
           FROM visits v JOIN vehicles ve ON ve.id = v.vehicle_id JOIN tenants t ON t.id = v.tenant_id
          WHERE v.id = ? AND v.tenant_id = ? LIMIT 1`,
        [qstr(req.params.id), tenantId(req)],
      );
      const visit = visits[0];
      if (!visit) return res.status(404).json({ error: "Visit not found." });
      const vin = String(visit.vin || "").toUpperCase();
      if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin))
        return res
          .status(400)
          .json({ error: "This visit has no valid 17-character VIN." });
      const mode = autoCheckMode();
      if (mode === "live" && !hubConfig())
        return res.status(503).json({
          error:
            "AutoCheck is not connected yet. Ask the owner to finish the AutoCheck setup.",
        });
      const [people] = await getPool().query<RowDataPacket[]>(
        "SELECT first_name, last_name FROM users WHERE id = ? LIMIT 1",
        [actor.id],
      );
      const createdAt = new Date();
      const expiresAt = new Date(
        createdAt.getTime() + VEHICLE_REPORT_RETENTION_DAYS * 86_400_000,
      );
      if (mode === "live") {
        const idempotencyKey = `starkeeper-t${tenantId(req)}-v${visit.id}-${crypto.randomUUID()}`;
        const [inserted] = await getPool().query<ResultSetHeader>(
          `INSERT INTO vehicle_reports (tenant_id, visit_id, user_id, provider, mode, vin, consent_name,
                                        status, job_status, idempotency_key, expires_at)
           VALUES (?, ?, ?, 'autocheck', 'live', ?, ?, 'pending', 'queued', ?, ?)`,
          [
            tenantId(req),
            visit.id,
            actor.id,
            vin,
            parsed.data.consentName,
            idempotencyKey,
            expiresAt,
          ],
        );
        const reportRowId = inserted.insertId;
        const row = {
          id: reportRowId,
          tenant_id: tenantId(req),
          visit_id: visit.id,
          mode: "live",
          status: "pending",
          hub_job_id: null as string | null,
          hub_report_id: null as string | null,
        } as unknown as RowDataPacket;
        try {
          const job = await createHubReportJob({
            vin,
            idempotencyKey,
            externalRef: `vehicle_report:${reportRowId}`,
            currentOdometer: visit.odometer ? Number(visit.odometer) : null,
          });
          await getPool().query(
            `UPDATE vehicle_reports SET hub_job_id = ?, hub_report_id = ?, job_status = ?, error_code = ?, eta_seconds = ?
              WHERE id = ?`,
            [
              job.jobId,
              job.reportId,
              job.status,
              job.errorCode,
              job.etaSeconds,
              reportRowId,
            ],
          );
          row.hub_job_id = job.jobId;
          row.hub_report_id = job.reportId;
          await writeAudit(
            tenantId(req),
            actor.id,
            "vehicle_report.create",
            "vehicle_report",
            reportRowId,
            {
              visitId: Number(visit.id),
              vin,
              mode,
              hubJobId: job.jobId,
              reused: Boolean(job.reused),
              merged: Boolean(job.merged),
            },
          );
          const outcome = hubJobOutcome(job);
          if (outcome === "ready")
            await completeVehicleReport(row, String(job.reportId));
          else if (outcome === "failed")
            await failVehicleReport(
              row,
              job.errorCode || job.status,
              job.status,
            );
          const [after] = await getPool().query<RowDataPacket[]>(
            "SELECT status, eta_seconds, error_code FROM vehicle_reports WHERE id = ? LIMIT 1",
            [reportRowId],
          );
          return res.status(after[0]?.status === "pending" ? 202 : 201).json({
            id: reportRowId,
            mode,
            status: after[0]?.status ?? "pending",
            etaSeconds: after[0]?.eta_seconds ?? null,
            errorCode: after[0]?.error_code ?? null,
            expiresAt,
          });
        } catch (error) {
          const hub = error instanceof HubError ? error : null;
          await failVehicleReport(row, hub?.code || "hub_error", null);
          console.error(
            "[reports] hub job failed:",
            reportRowId,
            hub
              ? `${hub.status} ${hub.code}`
              : error instanceof Error
                ? error.message
                : error,
          );
          if (hub?.status === 422)
            return res
              .status(422)
              .json({ error: "AutoCheck could not read that VIN." });
          if (hub?.status === 429)
            return res.status(429).json({
              error: "AutoCheck is busy. Try again in a minute.",
            });
          if (hub && [401, 403, 503].includes(hub.status))
            return res.status(503).json({
              error:
                "AutoCheck is not connected yet. Ask the owner to finish the AutoCheck setup.",
            });
          return res.status(502).json({ error: hubErrorMessage(hub?.code) });
        }
      }
      try {
        const html = sampleAutoCheckHtml({
          vin,
          year: visit.model_year ? Number(visit.model_year) : null,
          make: String(visit.make || ""),
          model: String(visit.model || ""),
          odometer: visit.odometer ? Number(visit.odometer) : null,
          shopName: String(visit.shop_name || ""),
          consentName: parsed.data.consentName,
          ranBy:
            `${people[0]?.first_name ?? ""} ${people[0]?.last_name ?? ""}`.trim() ||
            "Staff",
          createdAt,
          expiresAt,
        });
        const ref = await storeReportContent(
          `t${tenantId(req)}-v${visit.id}-${createdAt.getTime()}`,
          html,
        );
        const [result] = await getPool().query<ResultSetHeader>(
          `INSERT INTO vehicle_reports (tenant_id, visit_id, user_id, provider, mode, vin, consent_name, storage_ref, expires_at)
           VALUES (?, ?, ?, 'autocheck', ?, ?, ?, ?, ?)`,
          [
            tenantId(req),
            visit.id,
            actor.id,
            mode,
            vin,
            parsed.data.consentName,
            ref,
            expiresAt,
          ],
        );
        await writeAudit(
          tenantId(req),
          actor.id,
          "vehicle_report.create",
          "vehicle_report",
          result.insertId,
          {
            visitId: Number(visit.id),
            vin,
            mode,
          },
        );
        res
          .status(201)
          .json({ id: result.insertId, mode, status: "ready", expiresAt });
      } catch (error) {
        console.error(
          "[reports] create failed:",
          error instanceof Error ? error.message : error,
        );
        res
          .status(502)
          .json({ error: "The report could not be created. Try again." });
      }
    },
  );

  const VEHICLE_REPORT_COLUMNS = `r.id, r.tenant_id, r.visit_id, r.mode, r.vin, r.consent_name, r.status,
    r.storage_ref, r.hub_job_id, r.hub_report_id, r.job_status, r.error_code, r.eta_seconds,
    r.expires_at, r.created_at, r.completed_at`;

  const loadVehicleReportRow = async (id: string, tenant: number) => {
    const [rows] = await getPool().query<RowDataPacket[]>(
      `SELECT ${VEHICLE_REPORT_COLUMNS}, u.first_name, u.last_name
         FROM vehicle_reports r LEFT JOIN users u ON u.id = r.user_id
        WHERE r.id = ? AND r.tenant_id = ? LIMIT 1`,
      [id, tenant],
    );
    return rows[0] ?? null;
  };

  const publicVehicleReport = (row: RowDataPacket) => {
    const {
      storage_ref: _ref,
      tenant_id: _tenant,
      visit_id: _visit,
      hub_job_id: _job,
      hub_report_id: _report,
      ...rest
    } = row;
    return rest;
  };

  // Status of one report. A pending live report does one hub long-poll (?wait=1..25 s) and saves the result.
  app.get(
    "/api/admin/vehicle-reports/:id",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req: AuthedRequest, res) => {
      let row = await loadVehicleReportRow(qstr(req.params.id), tenantId(req));
      if (!row) return res.status(404).json({ error: "Report not found." });
      if (row.status === "pending") {
        const wait = Math.min(
          25,
          Math.max(0, Number(qstr(req.query.wait)) || 0),
        );
        await refreshVehicleReport(row, wait);
        row =
          (await loadVehicleReportRow(String(row.id), tenantId(req))) ?? row;
      }
      let data: AutoCheckReport | null = null;
      if (row.mode === "live" && row.status === "ready" && row.storage_ref) {
        const json = await loadReportContent(String(row.storage_ref)).catch(
          () => null,
        );
        try {
          data = json ? normalizeAutoCheckReport(JSON.parse(json)) : null;
        } catch {
          data = null;
        }
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ report: publicVehicleReport(row), data });
    },
  );

  app.get(
    "/api/admin/vehicle-reports/:id/html",
    requireAuth,
    requireTenant(READ_ROLES),
    async (req: AuthedRequest, res) => {
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT r.id, r.mode, r.vin, r.consent_name, r.storage_ref, r.status, r.created_at, r.expires_at,
                u.first_name, u.last_name, t.name AS shop_name
           FROM vehicle_reports r
           JOIN tenants t ON t.id = r.tenant_id
           LEFT JOIN users u ON u.id = r.user_id
          WHERE r.id = ? AND r.tenant_id = ? LIMIT 1`,
        [qstr(req.params.id), tenantId(req)],
      );
      const row = rows[0];
      if (!row) return res.status(404).json({ error: "Report not found." });
      if (row.status === "pending")
        return res
          .status(409)
          .json({ error: "The report is still being pulled." });
      if (row.status === "failed")
        return res
          .status(410)
          .json({ error: "This report could not be pulled." });
      if (row.status !== "ready" || !row.storage_ref)
        return res
          .status(410)
          .json({ error: "This report was deleted after 90 days." });
      const content = await loadReportContent(String(row.storage_ref)).catch(
        () => null,
      );
      let html = content;
      if (content && row.mode === "live") {
        try {
          html = autoCheckReportHtml(
            normalizeAutoCheckReport(JSON.parse(content)),
            {
              vin: String(row.vin),
              shopName: String(row.shop_name || ""),
              consentName: String(row.consent_name),
              ranBy:
                `${row.first_name ?? ""} ${row.last_name ?? ""}`.trim() ||
                "Staff",
              createdAt: new Date(row.created_at),
              expiresAt: new Date(row.expires_at),
            },
          );
        } catch {
          html = null;
        }
      }
      if (!html)
        return res
          .status(410)
          .json({ error: "This report is no longer available." });
      await writeAudit(
        tenantId(req),
        Number(req.auth!.sub),
        "vehicle_report.view",
        "vehicle_report",
        Number(row.id),
      );
      res.setHeader("Cache-Control", "no-store");
      res.json({ html });
    },
  );

  const purgeReports = async (req: Request, res: Response) => {
    const secret = process.env.CRON_SECRET?.trim();
    if (!secret || qstr(req.headers.authorization) !== `Bearer ${secret}`)
      return res.status(401).json({ error: "Unauthorized." });
    res.json({ ok: true, purged: await purgeExpiredVehicleReports() });
  };
  app.get("/api/cron/report-purge", purgeReports);
  app.post("/api/cron/report-purge", purgeReports);

  app.get("/api/cron/reminders", sendDueReminders);
  app.post("/api/cron/reminders", sendDueReminders);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found." });
  });

  app.use(
    (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
      console.error("[api]", error instanceof Error ? error.message : error);
      if (!res.headersSent)
        res.status(500).json({ error: "Something went wrong. Try again." });
    },
  );

  return app;
}

export function createServer() {
  return buildApp();
}

let app: Express | null = null;
function getApp(): Express {
  if (!app) app = buildApp();
  return app;
}

export default function handler(req: VercelRequest, res: VercelResponse) {
  try {
    return getApp()(req as unknown as Request, res as unknown as Response);
  } catch (error) {
    console.error(
      "[API handler]",
      error instanceof Error ? error.message : error,
    );
    if (!res.headersSent)
      res.status(500).json({ error: "Internal server error" });
  }
}
