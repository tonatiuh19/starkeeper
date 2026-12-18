import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import AutoCheckResultCard from "./AutoCheckResultCard";
import i18n from "@/i18n";

describe("AutoCheck result card", () => {
  afterEach(() => cleanup());

  it("shows the score range, yes/no flags, not shown for nulls, and the history", async () => {
    await i18n.changeLanguage("en");
    const view = render(
      <AutoCheckResultCard
        report={{
          reportId: "rep_1",
          schemaVersion: "autocheck.vehicle_history.v1",
          data: {
            vin: "2T3BF4DV1BW085448",
            pulledAt: null,
            reportDate: null,
            noRecords: false,
            vehicle: { year: "2011", make: "Toyota", model: "RAV4", lastReportedOdometer: "196,000" },
            score: null,
            glance: null,
            damage: null,
            odometerChecks: null,
            events: [{ date: "2020-01-02", location: "Pomona, CA", odometer: "150,000", source: "Smog station", details: "Passed" }],
            inspections: null,
            sections: null,
          },
          flags: { score: 63, scoreRange: { low: 61, high: 79 }, titleBrandClean: true, accidentReported: false, structuralDamage: null },
          signals: null,
        }}
      />,
    );
    expect(view.getByText("2011 Toyota RAV4")).toBeTruthy();
    expect(view.getByText("63")).toBeTruthy();
    expect(view.getByText("Similar vehicles 61 to 79")).toBeTruthy();
    expect(view.getByText("Clean title: Yes")).toBeTruthy();
    expect(view.getByText("Accident reported: No")).toBeTruthy();
    expect(view.getByText("Structural damage: Not shown")).toBeTruthy();
    expect(view.getByText("History (1 event)")).toBeTruthy();
    expect(view.getByText("Pomona, CA")).toBeTruthy();
  });

  it("reads an older report with no flags or events", async () => {
    await i18n.changeLanguage("es");
    const view = render(
      <AutoCheckResultCard report={{ reportId: null, schemaVersion: "v0-draft", data: null, flags: null, signals: null }} />,
    );
    expect(view.getByText("Título limpio: No aparece")).toBeTruthy();
    expect(view.getByText("Historial (0 eventos)")).toBeTruthy();
    await i18n.changeLanguage("en");
  });
});
