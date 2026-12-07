import { describe, expect, it } from "vitest";
import { fetchBarHistory, interpretDriveRisk, manualBarRecord, parseBarHistory } from "./index";

describe("drive risk and BAR history", () => {
  it("flags a fail then a pass at another shop, and a 1999 tailpipe car", () => {
    const risk = interpretDriveRisk({
      modelYear: 1999,
      results: ["fail", "pass"],
      shopTestedVin: false,
      shopMakeFailCount: 1,
    });
    expect(risk.counterRisk).toBe("high");
    expect(risk.flags).toContain("failed_then_passed_elsewhere");
    expect(risk.flags).toContain("gen3");
    expect(risk.flags).toContain("shop_make_fails");
  });

  it("stays low when this shop already tested a clean newer car", () => {
    const risk = interpretDriveRisk({
      modelYear: 2012,
      results: ["pass", "pass"],
      shopTestedVin: true,
      shopMakeFailCount: 0,
    });
    expect(risk.counterRisk).toBe("low");
    expect(risk.flags).toEqual([]);
  });

  it("reads STAR direction from the BAR payload and stays disconnected without a key", async () => {
    const parsed = parseBarHistory({
      VehicleTestHistory: [{ Result: "F", TestDate: "2025-01-02", Certificate: "", RefereeInspection: "N" }],
      VehicleProgramInfo: { StarRequired: "Y", RefereeDirected: "N", ProgramArea: "Enhanced", Make: "DODGE", Model: "RAM", Year: "2012" },
    });
    expect(parsed.program?.starRequired).toBe(true);
    expect(parsed.tests[0]?.result).toBe("fail");
    expect(await fetchBarHistory("3C6UD5FL7CG301019", "1")).toEqual({ configured: false });
  });

  it("keeps a public-page entry in test order so a later pass still counts", () => {
    const parsed = parseBarHistory(
      manualBarRecord({
        starRequired: true,
        refereeDirected: false,
        tests: [
          { result: "pass", testDate: "2024-08-01" },
          { result: "fail", testDate: "2024-02-01" },
        ],
      }),
    );
    expect(parsed.program?.starRequired).toBe(true);
    expect(parsed.tests.map((test) => test.result)).toEqual(["fail", "pass"]);
    const risk = interpretDriveRisk({
      modelYear: 2011,
      results: parsed.tests.map((test) => test.result),
      shopTestedVin: false,
      shopMakeFailCount: 0,
    });
    expect(risk.flags).toContain("failed_then_passed_elsewhere");
  });
});