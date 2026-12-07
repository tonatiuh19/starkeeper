import { describe, expect, it } from "vitest";
import { classifyRisk, estimateFromTable, formatDueDate } from "./index";

const rows = [
  { model_year: 1988, test_type: "BAR-97" as const, fail_rate_pct: 20.44 },
  { model_year: 1990, test_type: "BAR-97" as const, fail_rate_pct: 19.34 },
  { model_year: 1995, test_type: "BAR-97" as const, fail_rate_pct: 19.97 },
  { model_year: 1999, test_type: "BAR-97" as const, fail_rate_pct: 15.84 },
  { model_year: 2000, test_type: "OIS" as const, fail_rate_pct: 16.89 },
  { model_year: 2005, test_type: "OIS" as const, fail_rate_pct: 11.16 },
  { model_year: 2010, test_type: "OIS" as const, fail_rate_pct: 9.14 },
  { model_year: 2015, test_type: "OIS" as const, fail_rate_pct: 5.1 },
  { model_year: 2016, test_type: "OIS" as const, fail_rate_pct: 6.12 },
  { model_year: 2018, test_type: "OIS" as const, fail_rate_pct: 4.71 },
  { model_year: 2026, test_type: "OIS" as const, fail_rate_pct: 1.02 },
  { model_year: 2020, test_type: "OIS" as const, fail_rate_pct: 5.23 },
  { model_year: 2023, test_type: "OIS" as const, fail_rate_pct: 4.36 },
  { model_year: 2025, test_type: "OIS" as const, fail_rate_pct: 5.55 },
];

describe("smog fail-rate estimator", () => {
  it("classifies the published bands", () => {
    expect(classifyRisk(19.97)).toBe("very_high");
    expect(classifyRisk(18)).toBe("very_high");
    expect(classifyRisk(17.99)).toBe("high");
    expect(classifyRisk(15.84)).toBe("high");
    expect(classifyRisk(10)).toBe("high");
    expect(classifyRisk(9.99)).toBe("moderate");
    expect(classifyRisk(9.14)).toBe("moderate");
    expect(classifyRisk(6)).toBe("moderate");
    expect(classifyRisk(5.99)).toBe("low_moderate");
    expect(classifyRisk(5.1)).toBe("low_moderate");
    expect(classifyRisk(4)).toBe("low_moderate");
    expect(classifyRisk(3.99)).toBe("low");
    expect(classifyRisk(3.9)).toBe("low");
  });

  it("keeps a MySQL date on the same calendar day", () => {
    expect(formatDueDate(new Date(2026, 9, 23))).toBe("2026-10-23");
    expect(formatDueDate("2026-11-30T00:00:00.000Z")).toBe("2026-11-30");
  });

  it("uses BAR-97 before 2000 and OIS from 2000", () => {
    const older = estimateFromTable(1999, rows);
    const newer = estimateFromTable(2000, rows);
    expect(older.testType).toBe("BAR-97");
    expect(older.failRatePct).toBe(15.84);
    expect(older.exact).toBe(true);
    expect(newer.testType).toBe("OIS");
    expect(newer.failRatePct).toBe(16.89);
  });

  it("returns the published 2015 rate", () => {
    const estimate = estimateFromTable(2015, rows);
    expect(estimate.failRatePct).toBeCloseTo(5.1);
    expect(estimate.riskLevel).toBe("low_moderate");
    expect(estimate.exact).toBe(true);
  });

  it("uses the exact published year when that year is loaded", () => {
    const year = estimateFromTable(2016, rows);
    expect(year.exact).toBe(true);
    expect(year.failRatePct).toBeCloseTo(6.12);
    expect(year.riskLevel).toBe("moderate");
    expect(estimateFromTable(2026, rows).failRatePct).toBeCloseTo(1.02);
    expect(estimateFromTable(2026, rows).riskLevel).toBe("low");
  });

  it("falls back to the nearest year and prefers the newer tie", () => {
    expect(estimateFromTable(1997, rows).matchedYear).toBe(1999);
    expect(estimateFromTable(1997, rows).exact).toBe(false);
    expect(estimateFromTable(2027, rows).matchedYear).toBe(2026);
  });

  it("does not estimate years before 1976", () => {
    const estimate = estimateFromTable(1975, rows);
    expect(estimate.subject).toBe(false);
    expect(estimate.failRatePct).toBeNull();
  });
});
