import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer, purgeTestFixtures, seedTestTenant } from "./index";

const app = createServer();
const label = `edge${Date.now()}`;

async function tokenFor(email: string) {
  const otp = await request(app).post("/api/auth/otp/request").send({ email });
  const session = await request(app).post("/api/auth/otp/verify").send({ email, code: otp.body.debugCode });
  return session.body.token as string;
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

describe("role, year, and empty-record edges", () => {
  afterAll(async () => {
    await purgeTestFixtures();
  });

  it("keeps each role on its own work and rejects bad years, PINs, and empty writes", async () => {
    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);

    const badEmail = await request(app).post("/api/auth/otp/request").send({ email: "not-an-email" });
    expect(badEmail.status).toBe(400);
    const badToken = await request(app).get("/api/admin/vehicles").set(auth("not-a-token"));
    expect(badToken.status).toBe(401);

    const seeded = await seedTestTenant(label);
    const owner = await tokenFor(seeded.ownerEmail);
    const tech = await tokenFor(seeded.technicianEmail);

    const empty = await Promise.all(
      ["/api/admin/vehicles", "/api/admin/customers", "/api/admin/receipts", "/api/admin/reminders", "/api/admin/history"].map((path) =>
        request(app).get(path).set(auth(owner)),
      ),
    );
    expect(empty.map((item) => item.status)).toEqual([200, 200, 200, 200, 200]);
    expect(empty.map((item) => item.body.pagination.total)).toEqual([0, 0, 0, 0, 0]);

    const years = await Promise.all(
      [
        request(app).get("/api/admin/estimator").set(auth(owner)),
        request(app).get("/api/admin/estimator").query({ year: "nope" }).set(auth(owner)),
        request(app).get("/api/admin/estimator").query({ year: 1975 }).set(auth(owner)),
        request(app).get("/api/admin/estimator").query({ year: 1999 }).set(auth(owner)),
        request(app).get("/api/admin/estimator").query({ year: 2000 }).set(auth(owner)),
      ],
    );
    expect(years[0].status).toBe(400);
    expect(years[1].status).toBe(400);
    expect(years[2].body.subject).toBe(false);
    expect(years[2].body.failRatePct).toBeNull();
    expect(years[3].body.testType).toBe("BAR-97");
    expect(years[3].body.subject).toBe(true);
    expect(years[4].body.testType).toBe("OIS");
    expect(years[4].body.subject).toBe(true);

    const viewerHire = await request(app)
      .post("/api/admin/staff")
      .set(auth(owner))
      .send({ email: `${label}-view@example.test`, firstName: "View", lastName: "Only", role: "viewer" });
    const managerHire = await request(app)
      .post("/api/admin/staff")
      .set(auth(owner))
      .send({ email: `${label}-mgr@example.test`, firstName: "Store", lastName: "Lead", role: "manager" });
    expect(viewerHire.status).toBe(201);
    expect(managerHire.status).toBe(201);
    const viewer = await tokenFor(`${label}-view@example.test`);
    const manager = await tokenFor(`${label}-mgr@example.test`);

    const gates = await Promise.all([
      request(app).get("/api/admin/reports/summary").set(auth(tech)),
      request(app).get("/api/admin/reports/day").set(auth(tech)),
      request(app).get("/api/admin/staff").set(auth(tech)),
      request(app).post("/api/admin/cash-closes").set(auth(tech)).send({ businessDate: "2026-10-28", cashCents: 0, cardCents: 0 }),
      request(app).post("/api/admin/check-ins").set(auth(viewer)).send({}),
      request(app).get("/api/admin/staff").set(auth(viewer)),
      request(app).get("/api/admin/reports/summary").set(auth(viewer)),
      request(app).post("/api/admin/cash-closes").set(auth(viewer)).send({ businessDate: "2026-10-28", cashCents: 0, cardCents: 0 }),
      request(app).patch("/api/admin/settings/shop").set(auth(manager)).send({ shopType: "star", idleLockMinutes: 5 }),
      request(app).get("/api/admin/staff").set(auth(manager)),
      request(app).get("/api/admin/dashboard").set(auth(viewer)),
    ]);
    expect(gates.map((item) => item.status)).toEqual([403, 403, 403, 403, 403, 403, 200, 403, 403, 200, 200]);
    expect(gates[10].body.stuck).not.toBeNull();

    const missingCar = await request(app).post("/api/admin/check-ins").set(auth(owner)).send({ plate: "EDGE1" });
    expect(missingCar.status).toBe(400);
    const opened = await request(app)
      .post("/api/admin/check-ins")
      .set(auth(owner))
      .send({
        plate: "EDGE1",
        vin: "1HGCM82633A004321",
        modelYear: 2016,
        make: "Honda",
        model: "Civic",
        firstName: "Edge",
        lastName: "Case",
        phone: "5550100141",
        email: "",
      });
    expect(opened.status).toBe(201);
    const visitId = opened.body.visitId as number;

    const viewerNoSale = await request(app)
      .post(`/api/admin/visits/${visitId}/no-sale`)
      .set(auth(viewer))
      .send({ reason: "price", note: "The price was too high today." });
    expect(viewerNoSale.status).toBe(403);
    const shortNote = await request(app)
      .post(`/api/admin/visits/${visitId}/no-sale`)
      .set(auth(owner))
      .send({ reason: "price", note: "too short" });
    expect(shortNote.status).toBe(400);
    const noReturn = await request(app)
      .post(`/api/admin/visits/${visitId}/no-sale`)
      .set(auth(owner))
      .send({ reason: "return_later", note: "The customer will come back later." });
    expect(noReturn.status).toBe(400);
    const closed = await request(app)
      .post(`/api/admin/visits/${visitId}/no-sale`)
      .set(auth(owner))
      .send({ reason: "price", note: "The price was too high today." });
    expect(closed.status).toBe(200);
    const afterCancel = await request(app)
      .patch(`/api/admin/visits/${visitId}`)
      .set(auth(owner))
      .send({ result: "pass" });
    expect(afterCancel.status).toBe(400);

    const discount = await request(app)
      .post("/api/admin/receipts")
      .set(auth(tech))
      .send({
        lines: [
          { kind: "smog", description: "Smog", amountCents: 6000 },
          { kind: "discount", description: "Courtesy", amountCents: -1000 },
        ],
      });
    expect(discount.status).toBe(202);
    expect(discount.body.approval).toBe("pending");
    const techDecision = await request(app)
      .post(`/api/admin/receipts/${discount.body.id}/decision`)
      .set(auth(tech))
      .send({ decision: "approved", reason: "I approved my own discount." });
    expect(techDecision.status).toBe(403);
    const viewerDecision = await request(app)
      .post(`/api/admin/receipts/${discount.body.id}/decision`)
      .set(auth(viewer))
      .send({ decision: "approved", reason: "A viewer tried this." });
    expect(viewerDecision.status).toBe(403);
    const approved = await request(app)
      .post(`/api/admin/receipts/${discount.body.id}/decision`)
      .set(auth(manager))
      .send({ decision: "approved", reason: "Manager approved the courtesy." });
    expect(approved.status).toBe(200);
    const twice = await request(app)
      .post(`/api/admin/receipts/${discount.body.id}/decision`)
      .set(auth(owner))
      .send({ decision: "rejected", reason: "Already decided." });
    expect(twice.status).toBe(404);

    const badPin = await request(app).get("/api/admin/vehicles").set(auth(owner)).set("X-Station-Pin", "not-a-pin");
    expect(badPin.status).toBe(401);
    const shortPin = await request(app).post("/api/auth/pin/verify").set(auth(owner)).send({ pin: "12" });
    expect(shortPin.status).toBe(400);
    const unknownPin = await request(app).post("/api/auth/pin/verify").set(auth(owner)).send({ pin: "0000" });
    expect(unknownPin.status).toBe(401);

    const punch = await request(app).post("/api/admin/punches").set(auth(tech)).send({ action: "in" });
    expect(punch.status).toBe(200);
    const close = await request(app)
      .post("/api/admin/cash-closes")
      .set(auth(owner))
      .send({ businessDate: "2026-10-28", cashCents: 0, cardCents: 0 });
    expect(close.status).toBe(201);

    const other = await seedTestTenant(`${label}b`);
    const outsider = await tokenFor(other.ownerEmail);
    const hidden = await request(app).get("/api/admin/visits").query({ q: "EDGE1" }).set(auth(outsider));
    expect(hidden.status).toBe(200);
    expect(hidden.body.pagination.total).toBe(0);
  });
});
