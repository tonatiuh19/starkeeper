import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer, purgeTestFixtures, seedTestTenant } from "./index";

const app = createServer();
const label = `hard${Date.now()}`;

async function tokenFor(email: string) {
  const otp = await request(app).post("/api/auth/otp/request").send({ email });
  const session = await request(app).post("/api/auth/otp/verify").send({ email, code: otp.body.debugCode });
  return session.body.token as string;
}
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe("staff and session hardening", () => {
  afterAll(async () => {
    await purgeTestFixtures();
  });

  it("guards owners, keeps PINs per shop, and drops removed staff at once", async () => {
    const shopA = await seedTestTenant(`${label}a`);
    const shopB = await seedTestTenant(`${label}b`);
    const ownerA = await tokenFor(shopA.ownerEmail);
    const ownerB = await tokenFor(shopB.ownerEmail);
    const techA = await tokenFor(shopA.technicianEmail);

    const staffA = await request(app).get("/api/admin/staff").set(auth(ownerA));
    const rows = staffA.body.data as Array<{ id: number; email: string; role: string }>;
    const ownerRow = rows.find((row) => row.email === shopA.ownerEmail)!;
    const techRow = rows.find((row) => row.email === shopA.technicianEmail)!;

    // No self role change, and the last owner stays an owner.
    const self = await request(app).patch(`/api/admin/staff/${ownerRow.id}`).set(auth(ownerA)).send({ role: "viewer" });
    expect(self.status).toBe(403);

    // Shop B's owner adds shop A's owner with a PIN. Shop A's PIN must not change.
    await request(app).post("/api/auth/pin/set").set(auth(ownerA)).send({ pin: "4821" });
    const hijack = await request(app)
      .post("/api/admin/staff")
      .set(auth(ownerB))
      .send({ email: shopA.ownerEmail, firstName: "X", lastName: "Y", role: "viewer", pin: "1111" });
    expect(hijack.status).toBe(201);
    const keep = await request(app).post("/api/auth/pin/verify").set(auth(ownerA)).send({ pin: "4821" });
    expect(keep.status).toBe(200);
    const other = await request(app).post("/api/auth/pin/verify").set(auth(ownerA)).send({ pin: "1111" });
    expect(other.status).toBe(401);

    // Demote the technician to viewer: the old token loses floor writes right away.
    const demote = await request(app).patch(`/api/admin/staff/${techRow.id}`).set(auth(ownerA)).send({ role: "viewer" });
    expect(demote.status).toBe(200);
    const punch = await request(app).post("/api/admin/punches").set(auth(techA)).send({ kind: "in" });
    expect(punch.status).toBe(403);
  });
});
