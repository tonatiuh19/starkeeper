import { describe, expect, it } from "vitest";
import { checkApiIndexInline } from "../scripts/check-api-inline";

describe("api monolith", () => {
  it("has no relative runtime imports", () => {
    const result = checkApiIndexInline();
    expect(result.ok, result.report).toBe(true);
  });
});
