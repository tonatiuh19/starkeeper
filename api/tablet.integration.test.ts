import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer, purgeTestFixtures, seedTestTenant } from "./index";

const app = createServer();
const label = `tab${Date.now()}`;

async function tokenFor(email: string) {
  const otp = await request(app).post("/api/auth/otp/request").send({ email });
  const session = await request(app).post("/api/auth/otp/verify").send({ email, code: otp.body.debugCode });
  return session.body.token as string;
}

describe("tablet PIN roles", () => {
  afterAll(async () => {
    await purgeTestFixtures();
  });

  it("lets the owner set unique PINs, blocks a higher PIN on a personal session, and audits the PIN person", async () => {
    const seeded = await seedTestTenant(label);
    const owner = await tokenFor(seeded.ownerEmail);
    const technician = await tokenFor(seeded.technicianEmail);
    const staff = await request(app).get("/api/admin/staff").set("Authorization", `Bearer ${owner}`);
    expect(staff.status).toBe(200);
    const techRow = staff.body.data.find((row: { email: string }) => row.email === seeded.technicianEmail);
    const ownerRow = staff.body.data.find((row: { email: string }) => row.email === seeded.ownerEmail);
    expect(techRow?.id).toBeGreaterThan(0);

    const techPin = await request(app)
      .post(`/api/admin/staff/${techRow.id}/pin`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ pin: "2468" });
    expect(techPin.status).toBe(200);

    const early = await request(app).post("/api/auth/pin/verify").set("Authorization", `Bearer ${owner}`).send({ pin: "2468" });
    expect(early.status).toBe(409);
    const beforePin = await request(app).get("/api/admin/settings").set("Authorization", `Bearer ${owner}`);
    expect(beforePin.body.selfPinSet).toBe(false);

    const denied = await request(app)
      .post(`/api/admin/staff/${ownerRow.id}/pin`)
      .set("Authorization", `Bearer ${technician}`)
      .send({ pin: "1357" });
    expect(denied.status).toBe(403);

    const duplicate = await request(app)
      .post(`/api/admin/staff/${ownerRow.id}/pin`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ pin: "2468" });
    expect(duplicate.status).toBe(409);

    const ownerPin = await request(app)
      .post(`/api/admin/staff/${ownerRow.id}/pin`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ pin: "1357" });
    expect(ownerPin.status).toBe(200);

    const asTech = await request(app).post("/api/auth/pin/verify").set("Authorization", `Bearer ${owner}`).send({ pin: "2468" });
    expect(asTech.status).toBe(200);
    const techHeader = asTech.body.pinToken as string;

    const raised = await request(app)
      .post("/api/auth/pin/verify")
      .set("Authorization", `Bearer ${technician}`)
      .send({ pin: "1357" });
    expect(raised.status).toBe(401);

    const staffAsTech = await request(app)
      .get("/api/admin/staff")
      .set("Authorization", `Bearer ${owner}`)
      .set("X-Station-Pin", techHeader);
    expect(staffAsTech.status).toBe(403);

    const ownerSessionPin = await request(app)
      .post("/api/auth/pin/verify")
      .set("Authorization", `Bearer ${owner}`)
      .send({ pin: "1357" });
    expect(ownerSessionPin.status).toBe(200);
    const stolen = await request(app)
      .get("/api/admin/staff")
      .set("Authorization", `Bearer ${technician}`)
      .set("X-Station-Pin", ownerSessionPin.body.pinToken as string);
    expect(stolen.status).toBe(403);

    const created = await request(app)
      .post("/api/admin/customers")
      .set("Authorization", `Bearer ${owner}`)
      .set("X-Station-Pin", techHeader)
      .send({ firstName: "Ada", lastName: "Lane", phone: "5550100141", email: "" });
    expect(created.status).toBe(201);

    const audit = await request(app)
      .get("/api/admin/audit")
      .query({ q: "customer.create" })
      .set("Authorization", `Bearer ${owner}`);
    expect(audit.status).toBe(200);
    expect(audit.body.data[0].email).toBe(seeded.technicianEmail);

    const idle = await request(app)
      .patch("/api/admin/settings/shop")
      .set("Authorization", `Bearer ${owner}`)
      .send({ shopType: "star", idleLockMinutes: 12, noSaleDailyLimit: 3 });
    expect(idle.status).toBe(200);
    const settings = await request(app).get("/api/admin/settings").set("Authorization", `Bearer ${owner}`);
    expect(Number(settings.body.tenant.idle_lock_minutes)).toBe(12);
    expect(settings.body.selfPinSet).toBe(true);

    const idleAsTech = await request(app)
      .patch("/api/admin/settings/shop")
      .set("Authorization", `Bearer ${owner}`)
      .set("X-Station-Pin", techHeader)
      .send({ shopType: "star", idleLockMinutes: 2 });
    expect(idleAsTech.status).toBe(403);

    const board = await request(app).get("/api/admin/dashboard").set("Authorization", `Bearer ${owner}`);
    expect(board.status).toBe(200);
    expect(Array.isArray(board.body.bay)).toBe(true);
    expect(typeof board.body.stuck.noSales).toBe("number");
    const boardAsTech = await request(app)
      .get("/api/admin/dashboard")
      .set("Authorization", `Bearer ${owner}`)
      .set("X-Station-Pin", techHeader);
    expect(boardAsTech.status).toBe(200);
    expect(boardAsTech.body.stuck).toBeNull();

    const hired = await request(app)
      .post("/api/admin/staff")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        email: `pin-${label}@example.test`,
        firstName: "Nia",
        lastName: "Bay",
        role: "technician",
        pin: "9753",
      });
    expect(hired.status).toBe(201);
    const hiredPin = await request(app)
      .post("/api/auth/pin/verify")
      .set("Authorization", `Bearer ${owner}`)
      .send({ pin: "9753" });
    expect(hiredPin.status).toBe(200);
    const reused = await request(app)
      .post("/api/admin/staff")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        email: `pin2-${label}@example.test`,
        firstName: "No",
        lastName: "Dupe",
        role: "viewer",
        pin: "9753",
      });
    expect(reused.status).toBe(409);
  });
});
