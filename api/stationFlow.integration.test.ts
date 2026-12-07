import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer, purgeTestFixtures, seedTestTenant } from "./index";

const app = createServer();
const label = `flow${Date.now()}`;
const vinOld = "1HGCM82633A123456";
const vinNew = "2HGCM82633A123456";

async function tokenFor(email: string) {
  const otp = await request(app).post("/api/auth/otp/request").send({ email });
  const session = await request(app)
    .post("/api/auth/otp/verify")
    .send({ email, code: otp.body.debugCode });
  return session.body.token as string;
}

describe("station result, sign-off, and DMV renewal", () => {
  afterAll(async () => {
    await purgeTestFixtures();
  });

  it("keeps guidance unofficial and lets the technician sign off", async () => {
    const seeded = await seedTestTenant(label);
    const owner = await tokenFor(seeded.ownerEmail);
    const tech = await tokenFor(seeded.technicianEmail);

    const viewer = await request(app)
      .post("/api/admin/staff")
      .set("Authorization", `Bearer ${owner}`)
      .send({ email: `${label}-view@example.test`, firstName: "View", lastName: "Only", role: "viewer" });
    expect(viewer.status).toBe(201);
    const viewerToken = await tokenFor(`${label}-view@example.test`);

    const oldCar = await request(app)
      .post("/api/admin/check-ins")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        plate: "OLD75",
        vin: vinOld,
        modelYear: 1975,
        make: "Honda",
        model: "Civic",
        firstName: "Ada",
        lastName: "Old",
        phone: "5550100101",
        email: "",
      });
    expect(oldCar.status).toBe(201);
    expect(oldCar.body.guidance.subject).toBe(false);
    expect(oldCar.body.guidance.failRatePct).toBeNull();

    const listed = await request(app)
      .get("/api/admin/visits")
      .query({ q: "OLD75" })
      .set("Authorization", `Bearer ${owner}`);
    expect(listed.body.data[0].test_type).toBeNull();
    expect(listed.body.data[0].inspection_result).toBe("pending");
    expect(listed.body.data[0].is_official).toBe(0);

    const tooSoon = await request(app)
      .patch(`/api/admin/visits/${oldCar.body.visitId}`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ status: "complete" });
    expect(tooSoon.status).toBe(400);

    const newer = await request(app)
      .post("/api/admin/check-ins")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        plate: "NEW16",
        vin: vinNew,
        modelYear: 2016,
        make: "Ford",
        model: "Focus",
        firstName: "Grace",
        lastName: "New",
        phone: "5550100102",
        email: `${label}@example.test`,
      });
    expect(newer.status).toBe(201);
    expect(newer.body.guidance.exact).toBe(true);
    expect(newer.body.guidance.failRatePct).toBeCloseTo(6.12);

    const denied = await request(app)
      .patch(`/api/admin/visits/${newer.body.visitId}`)
      .set("Authorization", `Bearer ${viewerToken}`)
      .send({ result: "pass" });
    expect(denied.status).toBe(403);

    const recorded = await request(app)
      .patch(`/api/admin/visits/${newer.body.visitId}`)
      .set("Authorization", `Bearer ${tech}`)
      .send({ result: "pass" });
    expect(recorded.status).toBe(200);
    expect(recorded.body.official).toBe(false);

    const techClose = await request(app)
      .patch(`/api/admin/visits/${newer.body.visitId}`)
      .set("Authorization", `Bearer ${tech}`)
      .send({ status: "complete" });
    expect(techClose.status).toBe(200);

    const closed = await request(app)
      .get("/api/admin/visits")
      .query({ q: "NEW16" })
      .set("Authorization", `Bearer ${owner}`);
    expect(closed.body.data[0].status).toBe("complete");
    expect(closed.body.data[0].inspection_result).toBe("pass");
    expect(closed.body.data[0].is_official).toBe(0);

    const locked = await request(app)
      .patch(`/api/admin/visits/${newer.body.visitId}`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ result: "fail" });
    expect(locked.status).toBe(409);

    const other = await seedTestTenant(`${label}b`);
    const outsider = await tokenFor(other.ownerEmail);
    const missing = await request(app)
      .patch(`/api/admin/visits/${newer.body.visitId}`)
      .set("Authorization", `Bearer ${outsider}`)
      .send({ status: "cancelled" });
    expect(missing.status).toBe(404);

    const notice = await request(app)
      .post("/api/admin/renewals")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        plate: "NEW16",
        vin: vinNew,
        stationRequirement: "star",
        dueOn: "2026-11-30",
        amountCents: 53900,
      });
    expect(notice.status).toBe(201);

    const techNotice = await request(app)
      .post("/api/admin/renewals")
      .set("Authorization", `Bearer ${tech}`)
      .send({
        plate: "TECH16",
        stationRequirement: "smog",
        dueOn: "2026-11-30",
        amountCents: 100,
      });
    expect(techNotice.status).toBe(201);

    const badVin = await request(app)
      .post("/api/admin/renewals")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        plate: "NEW16",
        vin: "IOQ",
        stationRequirement: "smog",
        dueOn: "2026-11-30",
        amountCents: 100,
      });
    expect(badVin.status).toBe(400);

    const unlinked = await request(app)
      .post("/api/admin/renewals")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        plate: "NOCAR1",
        stationRequirement: "smog",
        dueOn: "2026-10-01",
        amountCents: 16200,
      });
    expect(unlinked.status).toBe(201);

    const notices = await request(app)
      .get("/api/admin/renewals")
      .query({ q: "NEW16" })
      .set("Authorization", `Bearer ${owner}`);
    expect(notices.body.data[0].station_requirement).toBe("star");
    expect(notices.body.data[0].amount_due_cents).toBe(53900);

    const reminders = await request(app)
      .get("/api/admin/reminders")
      .query({ q: "NEW16" })
      .set("Authorization", `Bearer ${owner}`);
    expect(reminders.body.data[0].kind).toBe("registration_renewal");
    expect(reminders.body.data[0].amount_due_cents).toBe(53900);

    const cron = await request(app)
      .get("/api/cron/reminders")
      .set("Authorization", `Bearer ${process.env.CRON_SECRET}`);
    expect(cron.status).toBe(200);
    expect(cron.body.sandbox).toBe(true);
    expect(cron.body.sent).toBe(0);
    expect(cron.body.skipped).toBeGreaterThanOrEqual(1);
  });
});
