import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer, purgeTestFixtures, seedTestTenant } from "./index";

const app = createServer();
const label = `${Date.now()}`;

describe("passwordless auth and station grid", () => {
  afterAll(async () => {
    await purgeTestFixtures();
  });

  it("does not reveal whether an email can sign in", async () => {
    const res = await request(app).post("/api/auth/otp/request").send({ email: "missing@example.test" });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.debugCode).toBeUndefined();
  });

  it("signs in, blocks the wrong role, and serves a sorted page", async () => {
    const seeded = await seedTestTenant(label);
    const otp = await request(app).post("/api/auth/otp/request").send({ email: seeded.ownerEmail });
    expect(otp.status).toBe(200);
    expect(otp.body.debugCode).toMatch(/^\d{6}$/);

    const wrong = otp.body.debugCode === "000000" ? "111111" : "000000";
    const bad = await request(app)
      .post("/api/auth/otp/verify")
      .send({ email: seeded.ownerEmail, code: wrong });
    expect(bad.status).toBe(400);

    const session = await request(app)
      .post("/api/auth/otp/verify")
      .send({ email: seeded.ownerEmail, code: otp.body.debugCode });
    expect(session.status).toBe(200);
    const token = session.body.token as string;
    expect(session.body.user.role).toBe("owner");

    const denied = await request(app).get("/api/admin/vehicles");
    expect(denied.status).toBe(401);

    const created = await request(app)
      .post("/api/admin/customers")
      .set("Authorization", `Bearer ${token}`)
      .send({ firstName: "Ada", lastName: "Lovelace", phone: "5550100199", email: "" });
    expect(created.status).toBe(201);

    const page = await request(app)
      .get("/api/admin/customers")
      .query({ q: "Lovelace", sortBy: "name", sortDir: "ASC", page: 1, limit: 10 })
      .set("Authorization", `Bearer ${token}`);
    expect(page.status).toBe(200);
    expect(page.body.pagination.total).toBe(1);
    expect(page.body.data[0].last_name).toBe("Lovelace");

    const estimate = await request(app)
      .get("/api/admin/estimator")
      .query({ year: 2015 })
      .set("Authorization", `Bearer ${token}`);
    expect(estimate.status).toBe(200);
    expect(estimate.body.failRatePct).toBe(5.1);
    expect(estimate.body.testType).toBe("OIS");
    expect(estimate.body.exact).toBe(true);

    const edges = await Promise.all(
      [1976, 2016, 2026].map((year) =>
        request(app).get("/api/admin/estimator").query({ year }).set("Authorization", `Bearer ${token}`),
      ),
    );
    expect(edges.map((item) => item.body.exact)).toEqual([true, true, true]);
    expect(edges[0].body.failRatePct).toBeCloseTo(21.05);
    expect(edges[0].body.testType).toBe("BAR-97");
    expect(edges[1].body.failRatePct).toBeCloseTo(6.12);
    expect(edges[2].body.failRatePct).toBeCloseTo(1.02);
    expect(edges[2].body.riskLevel).toBe("low");

    const techOtp = await request(app).post("/api/auth/otp/request").send({ email: seeded.technicianEmail });
    const tech = await request(app)
      .post("/api/auth/otp/verify")
      .send({ email: seeded.technicianEmail, code: techOtp.body.debugCode });
    const forbidden = await request(app)
      .post("/api/admin/staff")
      .set("Authorization", `Bearer ${tech.body.token}`)
      .send({ email: "new@example.test", firstName: "New", lastName: "Hire", role: "technician" });
    expect(forbidden.status).toBe(403);

    const hired = await request(app)
      .post("/api/admin/staff")
      .set("Authorization", `Bearer ${token}`)
      .send({ email: `${label}-floor@example.test`, firstName: "Floor", lastName: "Tech", role: "counter" });
    expect(hired.status).toBe(201);
    const staff = await request(app)
      .get("/api/admin/staff")
      .query({ q: "floor@example.test" })
      .set("Authorization", `Bearer ${token}`);
    expect(staff.body.data[0].role).toBe("technician");

    const manager = await request(app)
      .post("/api/admin/staff")
      .set("Authorization", `Bearer ${token}`)
      .send({ email: `${label}-mgr@example.test`, firstName: "Store", lastName: "Lead", role: "manager" });
    expect(manager.status).toBe(201);
    const other = await seedTestTenant(`${label}b`);
    const otherOtp = await request(app).post("/api/auth/otp/request").send({ email: other.ownerEmail });
    const otherSession = await request(app)
      .post("/api/auth/otp/verify")
      .send({ email: other.ownerEmail, code: otherOtp.body.debugCode });
    const secondShop = await request(app)
      .post("/api/admin/staff")
      .set("Authorization", `Bearer ${otherSession.body.token}`)
      .send({ email: `${label}-mgr@example.test`, firstName: "Store", lastName: "Lead", role: "manager" });
    expect(secondShop.status).toBe(409);
  });
});
