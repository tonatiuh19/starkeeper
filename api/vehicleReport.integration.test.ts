import { afterAll, describe, expect, it } from "vitest";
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
