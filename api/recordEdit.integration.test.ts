import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer, purgeTestFixtures, seedTestTenant } from "./index";

const app = createServer();
const label = `edit${Date.now()}`;

async function tokenFor(email: string) {
  const otp = await request(app).post("/api/auth/otp/request").send({ email });
  const session = await request(app)
    .post("/api/auth/otp/verify")
    .send({ email, code: otp.body.debugCode });
  return session.body.token as string;
}

describe("record edits from the side panel", () => {
  afterAll(async () => {
    await purgeTestFixtures();
  });

  it("updates a customer, a draft receipt, and a scheduled reminder, and locks an issued receipt", async () => {
    const seeded = await seedTestTenant(label);
    const owner = await tokenFor(seeded.ownerEmail);

    const created = await request(app)
      .post("/api/admin/customers")
      .set("Authorization", `Bearer ${owner}`)
      .send({ firstName: "Ada", lastName: "Lane", phone: "5550100141", email: "" });
    expect(created.status).toBe(201);

    const renamed = await request(app)
      .patch(`/api/admin/customers/${created.body.id}`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ firstName: "Ada", lastName: "Lovelace", phone: "5550100141", email: "ada@example.test" });
    expect(renamed.status).toBe(200);

    const listed = await request(app)
      .get("/api/admin/customers")
      .query({ q: "Lovelace" })
      .set("Authorization", `Bearer ${owner}`);
    expect(listed.body.data[0].last_name).toBe("Lovelace");

    const viewer = await request(app)
      .post("/api/admin/staff")
      .set("Authorization", `Bearer ${owner}`)
      .send({ email: `${label}-view@example.test`, firstName: "View", lastName: "Only", role: "viewer" });
    expect(viewer.status).toBe(201);
    const viewerToken = await tokenFor(`${label}-view@example.test`);
    const denied = await request(app)
      .patch(`/api/admin/customers/${created.body.id}`)
      .set("Authorization", `Bearer ${viewerToken}`)
      .send({ firstName: "No", lastName: "Change", phone: "5550100141", email: "" });
    expect(denied.status).toBe(403);

    const draft = await request(app)
      .post("/api/admin/receipts")
      .set("Authorization", `Bearer ${owner}`)
      .send({ amountCents: 1000, memo: "Smog", status: "draft" });
    expect(draft.status).toBe(201);
    const changed = await request(app)
      .patch(`/api/admin/receipts/${draft.body.id}`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ amountCents: 2500, memo: "Smog and certificate" });
    expect(changed.status).toBe(200);

    const issued = await request(app)
      .post("/api/admin/receipts")
      .set("Authorization", `Bearer ${owner}`)
      .send({ amountCents: 4000, memo: "Paid", status: "issued" });
    expect(issued.status).toBe(201);
    const locked = await request(app)
      .patch(`/api/admin/receipts/${issued.body.id}`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ amountCents: 1, memo: "Changed" });
    expect(locked.status).toBe(409);

    const reminder = await request(app)
      .post("/api/admin/reminders")
      .set("Authorization", `Bearer ${owner}`)
      .send({ kind: "follow_up", dueOn: "2026-12-01", notes: "Call back" });
    expect(reminder.status).toBe(201);
    const moved = await request(app)
      .patch(`/api/admin/reminders/${reminder.body.id}`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ dueOn: "2026-12-15" });
    expect(moved.status).toBe(200);

    const place = await request(app)
      .post("/api/admin/locations")
      .set("Authorization", `Bearer ${owner}`)
      .send({ name: "Bay", code: "BAY", city: "Ontario" });
    expect(place.status).toBe(201);
    const renamedPlace = await request(app)
      .patch(`/api/admin/locations/${place.body.id}`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ name: "Lane", code: "LANE", city: "Ontario" });
    expect(renamedPlace.status).toBe(200);

    const tech = await request(app)
      .post("/api/admin/staff")
      .set("Authorization", `Bearer ${owner}`)
      .send({ email: `${label}-tech@example.test`, firstName: "Bay", lastName: "Tech", role: "technician" });
    expect(tech.status).toBe(201);
    const role = await request(app)
      .patch(`/api/admin/staff/${tech.body.id}`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ role: "viewer" });
    expect(role.status).toBe(200);

    const manager = await request(app)
      .post("/api/admin/staff")
      .set("Authorization", `Bearer ${owner}`)
      .send({ email: `${label}-mgr@example.test`, firstName: "Store", lastName: "Lead", role: "manager" });
    expect(manager.status).toBe(201);
    const other = await seedTestTenant(`${label}b`);
    const otherOwner = await tokenFor(other.ownerEmail);
    const elsewhere = await request(app)
      .post("/api/admin/staff")
      .set("Authorization", `Bearer ${otherOwner}`)
      .send({ email: `${label}-mgr@example.test`, firstName: "Store", lastName: "Lead", role: "technician" });
    expect(elsewhere.status).toBe(201);
    const secondManager = await request(app)
      .patch(`/api/admin/staff/${elsewhere.body.id}`)
      .set("Authorization", `Bearer ${otherOwner}`)
      .send({ role: "manager" });
    expect(secondManager.status).toBe(409);
  });
});
