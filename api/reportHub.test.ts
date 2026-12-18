import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  autoCheckReportHtml,
  createHubReportJob,
  getHubReport,
  getHubReportJob,
  hubConfig,
  hubErrorMessage,
  HubError,
  hubJobOutcome,
  normalizeAutoCheckReport,
} from "./index";

const VIN = "2T3BF4DV1BW085448";
const json = (
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

const hubReport = {
  reportId: "rep_1",
  schemaVersion: "autocheck.vehicle_history.v1",
  data: {
    vin: VIN,
    reportDate: "2026-12-01",
    noRecords: false,
    vehicle: {
      year: "2011",
      make: "Toyota",
      model: "RAV4",
      lastReportedOdometer: "196,000",
    },
    score: { value: 63, rangeLow: 61, rangeHigh: 79 },
    events: [
      {
        date: "2020-01-02",
        location: "Pomona, CA",
        odometer: "150,000",
        source: "Smog <station>",
        details: "Passed",
      },
    ],
    inspections: [{ date: "2020-01-02", odometer: 150000, result: "pass" }],
  },
  flags: {
    score: 63,
    scoreRange: { low: 61, high: 79 },
    titleBrandClean: true,
    lienReported: true,
    rentalUse: true,
    accidentReported: false,
    structuralDamage: null,
    airbagDeployed: null,
    openRecall: false,
    odometerIssue: false,
    buybackEligible: true,
  },
  signals: { recentFail: false },
};

describe("Gomez Report Hub client", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.GOMEZ_HUB_URL = "https://hub.test";
    process.env.GOMEZ_HUB_API_KEY = "gmzk_test_secret";
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.GOMEZ_HUB_URL;
    delete process.env.GOMEZ_HUB_API_KEY;
    delete process.env.GOMEZ_HUB_MAX_AGE_HOURS;
  });

  it("never points at a real host under Vitest, and is off without a key", () => {
    expect(hubConfig()?.base).toBe("https://hub.test/api/hub/v1");
    process.env.GOMEZ_HUB_URL = "https://www.go-mez.com";
    expect(hubConfig()).toBeNull();
    process.env.GOMEZ_HUB_URL = "https://hub.test";
    delete process.env.GOMEZ_HUB_API_KEY;
    expect(hubConfig()).toBeNull();
  });

  it("queues a job (202) with auth, idempotency key and the AutoCheck body", async () => {
    fetchMock.mockResolvedValueOnce(
      json(202, {
        jobId: "job_1",
        status: "queued",
        queuePosition: 2,
        etaSeconds: 150,
        merged: false,
        reused: false,
      }),
    );
    const job = await createHubReportJob({
      vin: VIN,
      idempotencyKey: "starkeeper-t1-v2-abc",
      externalRef: "vehicle_report:9",
      currentOdometer: 196000,
    });
    expect(job).toMatchObject({
      jobId: "job_1",
      status: "queued",
      etaSeconds: 150,
      reportId: null,
    });
    expect(hubJobOutcome(job)).toBe("pending");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://hub.test/api/hub/v1/report-jobs");
    expect(init.method).toBe("POST");
    expect(init.headers.authorization).toBe("Bearer gmzk_test_secret");
    expect(init.headers["idempotency-key"]).toBe("starkeeper-t1-v2-abc");
    expect(JSON.parse(init.body)).toEqual({
      provider: "autocheck",
      kind: "vehicle_history",
      vin: VIN,
      externalRef: "vehicle_report:9",
      currentOdometer: 196000,
      maxAgeHours: 24,
    });
  });

  it("goes straight to ready when a recent pull is reused (200)", async () => {
    process.env.GOMEZ_HUB_MAX_AGE_HOURS = "720";
    fetchMock.mockResolvedValueOnce(
      json(200, { status: "completed", reused: true, reportId: "rep_1" }),
    );
    const job = await createHubReportJob({
      vin: VIN,
      idempotencyKey: "starkeeper-t1-v2-abd",
    });
    expect(job.jobId).toBeNull();
    expect(job.reused).toBe(true);
    expect(hubJobOutcome(job)).toBe("ready");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body).maxAgeHours).toBe(720);
  });

  it("long-polls the job, then fetches and normalizes the report", async () => {
    fetchMock
      .mockResolvedValueOnce(
        json(200, { jobId: "job_1", status: "completed", reportId: "rep_1" }),
      )
      .mockResolvedValueOnce(json(200, hubReport));
    const job = await getHubReportJob("job_1", 25);
    expect(String(fetchMock.mock.calls[0]![0])).toBe(
      "https://hub.test/api/hub/v1/report-jobs/job_1?wait=25",
    );
    expect(hubJobOutcome(job)).toBe("ready");
    const report = await getHubReport(String(job.reportId));
    expect(report.flags?.score).toBe(63);
    expect(report.data?.vehicle?.make).toBe("Toyota");
    expect(report.data?.events).toHaveLength(1);
  });

  it("keeps waiting while AutoCheck is signed out, and ends on final statuses", () => {
    for (const code of [
      "login_required",
      "mfa_required",
      "captcha",
      "session_expired",
    ]) {
      expect(
        hubJobOutcome({ status: "queued", errorCode: code, reportId: null }),
      ).toBe("pending");
      expect(hubErrorMessage(code)).toContain("signed in");
    }
    expect(
      hubJobOutcome({
        status: "failed",
        errorCode: "vin_not_found",
        reportId: null,
      }),
    ).toBe("failed");
    expect(hubErrorMessage("vin_not_found")).toBe(
      "AutoCheck has no record for this VIN.",
    );
    expect(hubErrorMessage("no_records")).toBe(
      "AutoCheck has no record for this VIN.",
    );
    expect(
      hubJobOutcome({
        status: "expired",
        errorCode: "deadline_exceeded",
        reportId: null,
      }),
    ).toBe("failed");
    expect(hubErrorMessage("deadline_exceeded")).toContain("24 h");
    for (const code of [
      "layout_changed",
      "provider_error",
      "provider_timeout",
      "identity_mismatch",
      "schema_invalid",
      "lease_expired",
    ])
      expect(hubErrorMessage(code)).toBe(
        "The report could not be pulled. Try again later.",
      );
    expect(
      hubJobOutcome({
        status: "cancelled",
        errorCode: "cancelled",
        reportId: null,
      }),
    ).toBe("failed");
    expect(hubErrorMessage("cancelled")).toBe("Cancelled.");
    expect(
      hubJobOutcome({ status: "completed", errorCode: null, reportId: null }),
    ).toBe("failed");
  });

  it("honors Retry-After on 429 and resends the same idempotency key", async () => {
    fetchMock
      .mockResolvedValueOnce(
        json(
          429,
          { error: "Slow down", code: "rate_limited" },
          { "retry-after": "0" },
        ),
      )
      .mockResolvedValueOnce(json(202, { jobId: "job_2", status: "queued" }));
    const job = await createHubReportJob({
      vin: VIN,
      idempotencyKey: "starkeeper-retry-1",
    });
    expect(job.jobId).toBe("job_2");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]![1].headers["idempotency-key"]).toBe(
      "starkeeper-retry-1",
    );
  });

  it("retries a network error with the same key", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(json(202, { jobId: "job_3", status: "queued" }));
    const job = await createHubReportJob({
      vin: VIN,
      idempotencyKey: "starkeeper-net-1",
    });
    expect(job.jobId).toBe("job_3");
    expect(fetchMock.mock.calls[0]![1].headers["idempotency-key"]).toBe(
      "starkeeper-net-1",
    );
    expect(fetchMock.mock.calls[1]![1].headers["idempotency-key"]).toBe(
      "starkeeper-net-1",
    );
  });

  it("surfaces hub errors with their code and never echoes the key", async () => {
    fetchMock.mockResolvedValueOnce(
      json(422, { error: "Invalid VIN", code: "invalid_vin" }),
    );
    const error = await createHubReportJob({
      vin: "BAD",
      idempotencyKey: "starkeeper-bad-1",
    }).catch((e) => e);
    expect(error).toBeInstanceOf(HubError);
    expect(error).toMatchObject({ status: 422, code: "invalid_vin" });
    expect(String(error.message)).not.toContain("gmzk_test_secret");
  });

  it("reads the older v0-draft shape with everything nullable", () => {
    const report = normalizeAutoCheckReport(
      {
        schemaVersion: "v0-draft",
        data: { vin: VIN, vehicle: { make: "Toyota" } },
      },
      "rep_old",
    );
    expect(report.reportId).toBe("rep_old");
    expect(report.flags).toBeNull();
    expect(report.data?.events).toBeNull();
    expect(report.data?.vehicle?.make).toBe("Toyota");
    expect(normalizeAutoCheckReport(null).data).toBeNull();
  });

  it("prints the live report with escaped text and yes/no/not shown flags", () => {
    const html = autoCheckReportHtml(normalizeAutoCheckReport(hubReport), {
      vin: VIN,
      shopName: "Pomona",
      consentName: "<b>Rita</b>",
      ranBy: "Tech",
      createdAt: new Date(),
      expiresAt: new Date(),
    });
    expect(html).toContain("2011 Toyota RAV4");
    expect(html).toContain("Not shown");
    expect(html).toContain("Smog &lt;station&gt;");
    expect(html).not.toContain("<b>Rita</b>");
    expect(html).not.toContain("SAMPLE");
  });
});
