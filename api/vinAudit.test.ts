import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchVinAudit, summarizeVinAudit } from "./index";

const sampleReport = {
  id: "00000000000002",
  vin: "1VXBR12EXCP901214",
  clean: false,
  success: true,
  attributes: {
    year: "2005",
    make: "Toyota",
    model: "Corolla",
  },
  titles: [
    { date: "2011-08-31", state: "WA", meter: "59396", meter_unit: "M", current: "true" },
    { date: "2008-02-23", state: "WI", meter: "37398", meter_unit: "M", current: "false" },
  ],
  jsi: [{ date: "2007-10-25", record_type: "Junk And Salvage", vehicle_disposition: "SOLD" }],
  checks: [{ brand_code: "11", brander_name: "NEW YORK", date: "2015-02-10" }],
  accidents: [{ date: "2015-02-08", type: "accident" }],
  thefts: [{ date: "2014-11-28", record_type: "Theft Recovery" }],
  salvage: [{ date: "2015-08-30", type: "salvage" }],
};

describe("VinAudit title history", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.VINAUDIT_API_KEY;
    delete process.env.VINAUDIT_USER;
    delete process.env.VINAUDIT_PASS;
    delete process.env.VINAUDIT_MODE;
    delete process.env.VINAUDIT_BASE_URL;
  });

  it("builds a short guidance note from the report fields", () => {
    const summary = summarizeVinAudit(sampleReport);
    expect(summary).toContain("2005 Toyota Corolla");
    expect(summary).toContain("1 title brand");
    expect(summary).toContain("1 junk or salvage record");
    expect(summary).toContain("1 accident record");
    expect(summary).toContain("1 theft record");
    expect(summary).toContain("Latest title in WA at 59396 miles");
    expect(summary).toContain("Guidance only");
    expect(summary.includes(" — ")).toBe(false);
  });

  it("says the title file is clean when brands and salvage are empty", () => {
    const summary = summarizeVinAudit({
      clean: true,
      attributes: { year: "2018", make: "Honda", model: "Civic" },
      titles: [{ state: "CA", meter: "42000", current: true }],
      checks: [],
      jsi: [],
      salvage: [],
    });
    expect(summary).toContain("No title brands or salvage on file");
    expect(summary).toContain("Latest title in CA at 42000 miles");
  });

  it("stays disconnected without keys and never calls the network in tests", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    process.env.VINAUDIT_API_KEY = "key";
    process.env.VINAUDIT_USER = "user";
    process.env.VINAUDIT_PASS = "pass";
    expect(await fetchVinAudit("1VXBR12EXCP901214")).toEqual({ configured: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("queries then pulls a report when keys are set outside Vitest", async () => {
    const previous = process.env.VITEST;
    process.env.VITEST = "false";
    process.env.VINAUDIT_API_KEY = "key";
    process.env.VINAUDIT_USER = "user";
    process.env.VINAUDIT_PASS = "pass";
    process.env.VINAUDIT_MODE = "test";
    process.env.VINAUDIT_BASE_URL = "https://api.vinaudit.test";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, id: "S41149125266", vin: "1VXBR12EXCP901214", attributes: sampleReport.attributes }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => sampleReport,
      });
    vi.stubGlobal("fetch", fetchMock);
    const result = await fetchVinAudit("1vxbr12excp901214");
    process.env.VITEST = previous;
    expect(result.configured).toBe(true);
    if (!result.configured) return;
    expect(result.reportId).toBe("00000000000002");
    expect(result.reused).toBe(false);
    expect(result.summary).toContain("2005 Toyota Corolla");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const queryUrl = String(fetchMock.mock.calls[0]?.[0] || "");
    const pullUrl = String(fetchMock.mock.calls[1]?.[0] || "");
    expect(queryUrl).toContain("https://api.vinaudit.test/v2/query");
    expect(queryUrl).toContain("vin=1VXBR12EXCP901214");
    expect(queryUrl).toContain("mode=test");
    expect(pullUrl).toContain("/v2/pullreport");
    expect(pullUrl).toContain("id=S41149125266");
  });

  it("reuses a prior report id through /v2/report", async () => {
    const previous = process.env.VITEST;
    process.env.VITEST = "false";
    process.env.VINAUDIT_API_KEY = "key";
    process.env.VINAUDIT_USER = "user";
    process.env.VINAUDIT_PASS = "pass";
    process.env.VINAUDIT_BASE_URL = "https://api.vinaudit.test";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ...sampleReport, id: "cached-id", vin: "1VXBR12EXCP901214" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await fetchVinAudit("1VXBR12EXCP901214", { reportId: "cached-id" });
    process.env.VITEST = previous;
    expect(result.configured).toBe(true);
    if (!result.configured) return;
    expect(result.reused).toBe(true);
    expect(result.reportId).toBe("cached-id");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0] || "")).toContain("/v2/report");
  });
});
