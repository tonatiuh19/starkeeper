import { describe, expect, it } from "vitest";
import request from "supertest";
import { createServer } from "./index";

const app = createServer();

describe("reminder cron", () => {
  it("rejects a call without the cron secret", async () => {
    const res = await request(app).get("/api/cron/reminders");
    expect(res.status).toBe(401);
  });

  it("does not send email during tests", async () => {
    const secret = process.env.CRON_SECRET;
    expect(secret).toBeTruthy();
    const res = await request(app)
      .get("/api/cron/reminders")
      .set("Authorization", `Bearer ${secret}`);
    expect(res.status).toBe(200);
    expect(res.body.sandbox).toBe(true);
    expect(res.body.sent).toBe(0);
  });
});
