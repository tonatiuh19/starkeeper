import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import mysql from "mysql2/promise";
import { createServer, purgeTestFixtures, seedTestTenant } from "./index";

const app = createServer();
const label = `hill${Date.now()}`;

async function tokenFor(email: string) {
  const otp = await request(app).post("/api/auth/otp/request").send({ email });
  const session = await request(app)
    .post("/api/auth/otp/verify")
    .send({ email, code: otp.body.debugCode });
  return session.body.token as string;
}

async function withDb<T>(run: (conn: mysql.Connection) => Promise<T>) {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: process.env.DB_SSL === "false" ? undefined : { minVersion: "TLSv1.2" },
  });
  try {
    return await run(conn);
  } finally {
    await conn.end();
  }
}

describe("PIN, no-sale lock, and BAR lookup", () => {
  afterAll(async () => {
    await purgeTestFixtures();
  });

  it("blocks the next customer until the open visit has an invoice or a reason", async () => {
    const seeded = await seedTestTenant(label);
    await withDb((conn) => conn.query("UPDATE tenants SET enforce_close = 1, shop_type = 'non_star' WHERE id = ?", [seeded.tenantId]));
    const owner = await tokenFor(seeded.ownerEmail);
    const pinSet = await request(app)
      .post("/api/auth/pin/set")
      .set("Authorization", `Bearer ${owner}`)
      .send({ pin: "2468" });
    expect(pinSet.status).toBe(200);

    const blocked = await request(app)
      .post("/api/admin/check-ins")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        plate: "PWRSHOP",
        vin: "3C6UD5FL7CG301019",
        modelYear: 2012,
        make: "Dodge",
        model: "Ram",
        firstName: "Star",
        lastName: "Directed",
        phone: "5550100199",
        email: "",
        stationRequirement: "star",
      });
    expect(blocked.status).toBe(400);

    const verified = await request(app)
      .post("/api/auth/pin/verify")
      .set("Authorization", `Bearer ${owner}`)
      .send({ pin: "2468" });
    expect(verified.status).toBe(200);
    const pin = verified.body.pinToken as string;

    const first = await request(app)
      .post("/api/admin/check-ins")
      .set("Authorization", `Bearer ${owner}`)
      .set("X-Station-Pin", pin)
      .send({
        plate: "PWRSHOP",
        vin: "3C6UD5FL7CG301019",
        modelYear: 2012,
        make: "Dodge",
        model: "Ram",
        firstName: "Star",
        lastName: "Directed",
        phone: "5550100199",
        email: "",
        stationRequirement: "star",
      });
    expect(first.status).toBe(400);

    const shops = await request(app).get("/api/admin/star-shops").set("Authorization", `Bearer ${owner}`);
    expect(shops.status).toBe(200);
    const destination = shops.body.data.find((shop: { slug?: string }) => shop.slug === "pomona")?.id as number;
    expect(destination).toBeGreaterThan(0);

    const opened = await request(app)
      .post("/api/admin/check-ins")
      .set("Authorization", `Bearer ${owner}`)
      .set("X-Station-Pin", pin)
      .send({
        plate: "PWRSHOP",
        vin: "3C6UD5FL7CG301019",
        modelYear: 2012,
        make: "Dodge",
        model: "Ram",
        firstName: "Star",
        lastName: "Directed",
        phone: "5550100199",
        email: "",
        stationRequirement: "star",
        starDestinationTenantId: destination,
      });
    expect(opened.status).toBe(201);
    expect(opened.body.drive.counterRisk).toBe("medium");

    const again = await request(app)
      .post("/api/admin/check-ins")
      .set("Authorization", `Bearer ${owner}`)
      .set("X-Station-Pin", pin)
      .send({
        plate: "6NPJ387",
        vin: "2T3BF4DV1BW085448",
        modelYear: 2011,
        make: "Toyota",
        model: "Rav4",
        firstName: "Reg",
        lastName: "Smog",
        phone: "5550100188",
        email: "",
        stationRequirement: "smog",
      });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("open_visit");

    const closed = await request(app)
      .post(`/api/admin/visits/${opened.body.visitId}/no-sale`)
      .set("Authorization", `Bearer ${owner}`)
      .set("X-Station-Pin", pin)
      .send({ reason: "sent_to_star", note: "Customer agreed to the drive after hearing the risk." });
    expect(closed.status).toBe(200);

    const lookup = await request(app)
      .post("/api/admin/lookups")
      .set("Authorization", `Bearer ${owner}`)
      .set("X-Station-Pin", pin)
      .send({
        provider: "bar",
        vin: "2T3BF4DV1BW085448",
        manual: {
          starRequired: true,
          refereeDirected: false,
          tests: [
            { result: "fail", testDate: "2024-02-01" },
            { result: "pass", testDate: "2024-08-01" },
          ],
        },
      });
    expect(lookup.status).toBe(200);
    expect(lookup.body.configured).toBe(false);
    expect(lookup.body.source).toBe("public_page");
    expect(lookup.body.program.starRequired).toBe(true);

    const missingDestination = await request(app)
      .post("/api/admin/check-ins")
      .set("Authorization", `Bearer ${owner}`)
      .set("X-Station-Pin", pin)
      .send({
        plate: "6NPJ387",
        vin: "2T3BF4DV1BW085448",
        modelYear: 2011,
        make: "Toyota",
        model: "Rav4",
        firstName: "Reg",
        lastName: "Smog",
        phone: "5550100188",
        email: "",
        stationRequirement: "smog",
      });
    expect(missingDestination.status).toBe(400);

    const fromPage = await request(app)
      .post("/api/admin/check-ins")
      .set("Authorization", `Bearer ${owner}`)
      .set("X-Station-Pin", pin)
      .send({
        plate: "6NPJ387",
        vin: "2T3BF4DV1BW085448",
        modelYear: 2011,
        make: "Toyota",
        model: "Rav4",
        firstName: "Reg",
        lastName: "Smog",
        phone: "5550100188",
        email: "",
        stationRequirement: "smog",
        starDestinationTenantId: destination,
      });
    expect(fromPage.status).toBe(201);
    expect(fromPage.body.drive.counterRisk).toBe("high");
    expect(fromPage.body.drive.flags).toContain("failed_then_passed_elsewhere");
  });
});