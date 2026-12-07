import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer, purgeTestFixtures, seedTestTenant } from "./index";

const app = createServer();
const label = `lock${Date.now()}`;

async function tokenFor(email: string) {
  const otp = await request(app).post("/api/auth/otp/request").send({ email });
  const session = await request(app).post("/api/auth/otp/verify").send({ email, code: otp.body.debugCode });
  return session.body.token as string;
}

describe("console lock", () => {
  afterAll(async () => {
    await purgeTestFixtures();
  });

  it("closes shop data for the locked login and leaves another login open", async () => {
    const seeded = await seedTestTenant(label);
    const owner = await tokenFor(seeded.ownerEmail);
    const technician = await tokenFor(seeded.technicianEmail);
    const staff = await request(app).get("/api/admin/staff").set("Authorization", `Bearer ${owner}`);
    const ownerRow = staff.body.data.find((row: { email: string }) => row.email === seeded.ownerEmail);

    const pin = await request(app)
      .post(`/api/admin/staff/${ownerRow.id}/pin`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ pin: "1357" });
    expect(pin.status).toBe(200);

    const locked = await request(app).post("/api/auth/console/lock").set("Authorization", `Bearer ${owner}`);
    expect(locked.status).toBe(200);

    const hidden = await request(app).get("/api/admin/dashboard").set("Authorization", `Bearer ${owner}`);
    expect(hidden.status).toBe(423);
    expect(hidden.body.code).toBe("console_locked");

    const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${owner}`);
    expect(me.status).toBe(200);
    expect(me.body.consoleLocked).toBe(true);
    expect(me.body.user?.email).toBe(seeded.ownerEmail);

    const other = await request(app).get("/api/admin/dashboard").set("Authorization", `Bearer ${technician}`);
    expect(other.status).toBe(200);

    const opened = await request(app).post("/api/auth/pin/verify").set("Authorization", `Bearer ${owner}`).send({ pin: "1357" });
    expect(opened.status).toBe(200);

    const visible = await request(app).get("/api/admin/dashboard").set("Authorization", `Bearer ${owner}`);
    expect(visible.status).toBe(200);
  });
});
