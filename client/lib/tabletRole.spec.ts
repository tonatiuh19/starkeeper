import { describe, expect, it } from "vitest";
import { canSwitchShop, counterLive, pathAllowed, technicianLimited } from "./tabletRole";

describe("tablet role", () => {
  const owner = { role: "owner", platformRole: null };
  const technician = { role: "technician", platformRole: null };
  const platform = { role: "owner", platformRole: "platform_owner" };

  it("keeps a technician on the counter pages", () => {
    expect(technicianLimited(technician, null)).toBe(true);
    expect(pathAllowed("/admin", technician, null)).toBe(true);
    expect(pathAllowed("/admin/staff", technician, null)).toBe(false);
    expect(pathAllowed("/admin/check-in", technician, null)).toBe(true);
    expect(pathAllowed("/admin/receipts", technician, null)).toBe(false);
    expect(pathAllowed("/admin/staff", owner, "technician")).toBe(false);
    expect(pathAllowed("/admin/inspections", owner, "technician")).toBe(true);
    expect(pathAllowed("/admin/staff", technician, "owner")).toBe(false);
    expect(technicianLimited(technician, "owner")).toBe(true);
    expect(counterLive(technician, "owner")).toBe(true);
    expect(canSwitchShop(technician, "owner")).toBe(false);
    expect(counterLive({ role: "manager", platformRole: null }, "owner")).toBe(false);
    expect(pathAllowed("/admin/staff", { role: "manager", platformRole: null }, "owner")).toBe(true);
    expect(pathAllowed("/admin/settings", { role: "viewer", platformRole: null }, "owner")).toBe(true);
  });

  it("lets the owner switch shops until a lower PIN is active", () => {
    expect(canSwitchShop(owner, null)).toBe(true);
    expect(canSwitchShop(platform, null)).toBe(true);
    expect(canSwitchShop(owner, "technician")).toBe(false);
    expect(canSwitchShop(owner, "owner")).toBe(true);
    expect(canSwitchShop(technician, null)).toBe(false);
    expect(technicianLimited(platform, null)).toBe(false);
    expect(technicianLimited(platform, "technician")).toBe(true);
    expect(counterLive(owner, null)).toBe(false);
    expect(counterLive(owner, "owner")).toBe(false);
    expect(counterLive(owner, "technician")).toBe(true);
    expect(counterLive(owner, "manager")).toBe(true);
    expect(counterLive({ role: "manager", platformRole: null }, "manager")).toBe(false);
    expect(counterLive(technician, null)).toBe(true);
  });
});
