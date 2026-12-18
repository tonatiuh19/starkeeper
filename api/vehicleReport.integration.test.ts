import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createServer, purgeExpiredVehicleReports, purgeTestFixtures, sampleAutoCheckHtml, seedTestTenant } from "./index";

const app = createServer();
const label = `vrep${Date.now()}`;
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function tokenFor(email: string) {
  const otp = await request(app).post("/api/auth/otp/request").send({ email });
  const session = await request(app).post("/api/auth/otp/verify").send({ email, code: otp.body.debugCode });
  return session.body.token as string;
}

describe("AutoCheck vehicle reports (sandbox)", () => {
  afterAll(async () => {
    await purgeTestFixtures();
  });

  it("needs consent, stays in its shop, prints a SAMPLE, bills a line, and purges", async () => {
    process.env.AUTOCHECK_MODE = "sandbox";
    const shop = await seedTestTenant(`${label}a`);
    const other = await seedTestTenant(`${label}b`);
    const owner = await tokenFor(shop.ownerEmail);
    const otherOwner = await tokenFor(other.ownerEmail);

    const visit = await request(app).post("/api/admin/check-ins").set(auth(owner)).send({
      plate: "VREP1",
      vin: "1HGCM82633A654321",
      modelYear: 2012,
      make: "Honda",
      model: "Accord",
      firstName: "Rita",
      lastName: "Buyer",
      phone: "5550100199",
      email: "",
    });
    expect(visit.status).toBe(201);
    const visitId = visit.body.visitId as number;

    const noConsent = await request(app).post(`/api/admin/visits/${visitId}/vehicle-reports`).set(auth(owner)).send({ consentName: "Rita Buyer" });
    expect(noConsent.status).toBe(400);

    const foreign = await request(app)
      .post(`/api/admin/visits/${visitId}/vehicle-reports`)
      .set(auth(otherOwner))
      .send({ consentName: "Rita Buyer", consent: true });
    expect(foreign.status).toBe(404);

    const made = await request(app)
      .post(`/api/admin/visits/${visitId}/vehicle-reports`)
      .set(auth(owner))
      .send({ consentName: "Rita Buyer", consent: true });
    expect(made.status).toBe(201);
    expect(made.body.mode).toBe("sandbox");

    const html = await request(app).get(`/api/admin/vehicle-reports/${made.body.id}/html`).set(auth(owner));
    expect(html.status).toBe(200);
    expect(html.body.html).toContain("NOT EXPERIAN DATA");
    expect(html.body.html).toContain("1HGCM82633A654321");
    const peek = await request(app).get(`/api/admin/vehicle-reports/${made.body.id}/html`).set(auth(otherOwner));
    expect(peek.status).toBe(404);

    const paid = await request(app)
      .post("/api/admin/receipts")
      .set(auth(owner))
      .send({
        visitId,
        status: "issued",
        paymentMethod: "cash",
        lines: [
          { kind: "smog", amountCents: 5000 },
          { kind: "vehicle_report", description: "AutoCheck vehicle history report", amountCents: 2500 },
        ],
      });
    expect(paid.status).toBe(201);

    // Force expiry, then the purge removes the content and keeps the audit row.
    const { getPoolForTests } = await import("./index");
    await getPoolForTests().query("UPDATE vehicle_reports SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 DAY WHERE id = ?", [made.body.id]);
    expect(await purgeExpiredVehicleReports()).toBeGreaterThanOrEqual(1);
    const gone = await request(app).get(`/api/admin/vehicle-reports/${made.body.id}/html`).set(auth(owner));
    expect(gone.status).toBe(410);
    const list = await request(app).get(`/api/admin/visits/${visitId}/vehicle-reports`).set(auth(owner));
    expect(list.body.data[0].status).toBe("purged");
  });

  it("marks every sample as not Experian data", () => {
    const html = sampleAutoCheckHtml({
      vin: "1HGCM82633A000001", year: 2010, make: "Honda", model: "Fit", odometer: 90000,
      shopName: "Test", consentName: "<b>x</b>", ranBy: "Tech", createdAt: new Date(), expiresAt: new Date(),
    });
    expect(html).toContain("SAMPLE REPORT");
    expect(html).not.toContain("<b>x</b>");
  });
});

describe("AutoCheck vehicle reports (live, Gomez Report Hub)", () => {
  const realFetch = globalThis.fetch;
  const hubCalls: { url: string; init?: RequestInit }[] = [];
  let handle: (url: string) => Response;

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  const stubHub = () => {
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (!url.startsWith("https://hub.test/")) return realFetch(input, init);
      hubCalls.push({ url, init });
      return Promise.resolve(handle(url));
    });
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env.AUTOCHECK_MODE = "sandbox";
    delete process.env.GOMEZ_HUB_URL;
    delete process.env.GOMEZ_HUB_API_KEY;
    hubCalls.length = 0;
  });

  afterAll(async () => {
    await purgeTestFixtures();
  });

  const checkIn = async (owner: string, vin: string) => {
    const visit = await request(app).post("/api/admin/check-ins").set(auth(owner)).send({
      plate: "HUB1",
      vin,
      modelYear: 2011,
      make: "Toyota",
      model: "RAV4",
      odometer: 196000,
      firstName: "Rita",
      lastName: "Buyer",
      phone: "5550100198",
      email: "",
    });
    expect(visit.status).toBe(201);
    return visit.body.visitId as number;
  };

  it("is not connected without a hub key", async () => {
    process.env.AUTOCHECK_MODE = "live";
    const shop = await seedTestTenant(`${label}h0`);
    const owner = await tokenFor(shop.ownerEmail);
    const visitId = await checkIn(owner, "2T3BF4DV1BW085448");
    const res = await request(app)
      .post(`/api/admin/visits/${visitId}/vehicle-reports`)
      .set(auth(owner))
      .send({ consentName: "Rita Buyer", consent: true });
    expect(res.status).toBe(503);
  });

  it("queues a hub job, stays pending, then stores and shows the report", async () => {
    process.env.AUTOCHECK_MODE = "live";
    process.env.GOMEZ_HUB_URL = "https://hub.test";
    process.env.GOMEZ_HUB_API_KEY = "gmzk_test_integration";
    const shop = await seedTestTenant(`${label}h1`);
    const other = await seedTestTenant(`${label}h2`);
    const owner = await tokenFor(shop.ownerEmail);
    const otherOwner = await tokenFor(other.ownerEmail);
    const visitId = await checkIn(owner, "2T3BF4DV1BW085448");

    let jobState: Record<string, unknown> = { jobId: "job_it", status: "queued", etaSeconds: 150 };
    handle = (url) => {
      if (url.endsWith("/report-jobs")) return json(202, { jobId: "job_it", status: "queued", queuePosition: 1, etaSeconds: 150 });
      if (url.includes("/report-jobs/job_it")) return json(200, jobState);
      if (url.endsWith("/reports/rep_it"))
        return json(200, {
          reportId: "rep_it",
          schemaVersion: "autocheck.vehicle_history.v1",
          data: { vin: "2T3BF4DV1BW085448", vehicle: { year: "2011", make: "Toyota", model: "RAV4" }, events: [] },
          flags: { score: 63, scoreRange: { low: 61, high: 79 }, accidentReported: false },
        });
      return json(404, { error: "Not found", code: "not_found" });
    };
    stubHub();

    const made = await request(app)
      .post(`/api/admin/visits/${visitId}/vehicle-reports`)
      .set(auth(owner))
      .send({ consentName: "Rita Buyer", consent: true });
    expect(made.status).toBe(202);
    expect(made.body).toMatchObject({ mode: "live", status: "pending", etaSeconds: 150 });
    const post = hubCalls.find((c) => c.url.endsWith("/report-jobs"))!;
    const sent = JSON.parse(String(post.init?.body));
    expect(sent).toMatchObject({ provider: "autocheck", vin: "2T3BF4DV1BW085448", currentOdometer: 196000 });
    expect((post.init?.headers as Record<string, string>)["idempotency-key"]).toMatch(/^starkeeper-t\d+-v\d+-/);

    // Signed-out AutoCheck keeps the job queued: still pending.
    jobState = { jobId: "job_it", status: "queued", errorCode: "login_required", etaSeconds: 600 };
    const waiting = await request(app).get(`/api/admin/vehicle-reports/${made.body.id}?wait=1`).set(auth(owner));
    expect(waiting.status).toBe(200);
    expect(waiting.body.report).toMatchObject({ status: "pending", error_code: "login_required", eta_seconds: 600 });
    expect(waiting.body.report.hub_job_id).toBeUndefined();
    const early = await request(app).get(`/api/admin/vehicle-reports/${made.body.id}/html`).set(auth(owner));
    expect(early.status).toBe(409);

    const peek = await request(app).get(`/api/admin/vehicle-reports/${made.body.id}`).set(auth(otherOwner));
    expect(peek.status).toBe(404);

    jobState = { jobId: "job_it", status: "completed", reportId: "rep_it" };
    const done = await request(app).get(`/api/admin/vehicle-reports/${made.body.id}?wait=1`).set(auth(owner));
    expect(done.status).toBe(200);
    expect(done.body.report.status).toBe("ready");
    expect(done.body.data.flags.score).toBe(63);
    expect(done.body.data.data.vehicle.make).toBe("Toyota");

    const html = await request(app).get(`/api/admin/vehicle-reports/${made.body.id}/html`).set(auth(owner));
    expect(html.status).toBe(200);
    expect(html.body.html).toContain("2011 Toyota RAV4");
    expect(html.body.html).not.toContain("SAMPLE");

    const list = await request(app).get(`/api/admin/visits/${visitId}/vehicle-reports`).set(auth(owner));
    expect(list.body.mode).toBe("live");
    expect(list.body.data[0]).toMatchObject({ status: "ready", job_status: "completed" });
  });

  it("marks a failed hub job and a rejected VIN as failed", async () => {
    process.env.AUTOCHECK_MODE = "live";
    process.env.GOMEZ_HUB_URL = "https://hub.test";
    process.env.GOMEZ_HUB_API_KEY = "gmzk_test_integration";
    const shop = await seedTestTenant(`${label}h3`);
    const owner = await tokenFor(shop.ownerEmail);
    const visitId = await checkIn(owner, "2T3BF4DV1BW085449");

    handle = (url) =>
      url.endsWith("/report-jobs")
        ? json(202, { jobId: "job_nf", status: "queued" })
        : json(200, { jobId: "job_nf", status: "failed", errorCode: "vin_not_found" });
    stubHub();
    const made = await request(app)
      .post(`/api/admin/visits/${visitId}/vehicle-reports`)
      .set(auth(owner))
      .send({ consentName: "Rita Buyer", consent: true });
    expect(made.status).toBe(202);
    const failed = await request(app).get(`/api/admin/vehicle-reports/${made.body.id}?wait=1`).set(auth(owner));
    expect(failed.body.report).toMatchObject({ status: "failed", error_code: "vin_not_found" });

    handle = () => json(422, { error: "Invalid VIN", code: "invalid_vin" });
    const rejected = await request(app)
      .post(`/api/admin/visits/${visitId}/vehicle-reports`)
      .set(auth(owner))
      .send({ consentName: "Rita Buyer", consent: true });
    expect(rejected.status).toBe(422);
  });
});
