import { describe, expect, it } from "vitest";
import { membershipForToken } from "./index";

const shops = [
  { tenantId: 2, tenantSlug: "highland", tenantName: "Highland", role: "owner" as const },
  { tenantId: 3, tenantSlug: "ontario", tenantName: "Ontario", role: "owner" as const },
];

describe("station on the token", () => {
  it("keeps the station the token already names", () => {
    expect(membershipForToken(shops, 3)?.tenantSlug).toBe("ontario");
  });

  it("moves to the first station when the named station is gone", () => {
    expect(membershipForToken(shops, 1)?.tenantSlug).toBe("highland");
    expect(membershipForToken([], 1)).toBeNull();
  });
});
