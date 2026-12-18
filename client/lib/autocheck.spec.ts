import { describe, expect, it } from "vitest";
import { etaMinutes, flagTone, hubErrorGroup } from "./autocheck";

describe("AutoCheck hub helpers", () => {
  it("groups every hub error code", () => {
    expect(hubErrorGroup("vin_not_found")).toBe("noRecord");
    expect(hubErrorGroup("no_records")).toBe("noRecord");
    for (const code of [
      "login_required",
      "mfa_required",
      "captcha",
      "session_expired",
    ])
      expect(hubErrorGroup(code)).toBe("waiting");
    expect(hubErrorGroup("deadline_exceeded")).toBe("deadline");
    expect(hubErrorGroup("cancelled")).toBe("cancelled");
    for (const code of [
      "layout_changed",
      "provider_error",
      "provider_timeout",
      "identity_mismatch",
      "schema_invalid",
      "lease_expired",
      null,
    ])
      expect(hubErrorGroup(code)).toBe("generic");
  });

  it("rounds the ETA up to whole minutes", () => {
    expect(etaMinutes(null)).toBeNull();
    expect(etaMinutes(0)).toBe(1);
    expect(etaMinutes(61)).toBe(2);
    expect(etaMinutes(240)).toBe(4);
  });

  it("reads null as not shown and respects which answer is good", () => {
    expect(flagTone(null, true)).toBe("unknown");
    expect(flagTone(true, true)).toBe("good");
    expect(flagTone(true, false)).toBe("concern");
    expect(flagTone(false, false)).toBe("good");
  });
});
