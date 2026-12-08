import { describe, expect, it } from "vitest";
import i18n, { applyServiceMode } from "./index";
import en from "../locales/en/translation.json";
import es from "../locales/es/translation.json";
import enSafety from "../locales/en/safety.json";
import esSafety from "../locales/es/safety.json";

function keys(o: Record<string, unknown>, p = ""): string[] {
  return Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]));
}

describe("per-shop service mode wording", () => {
  it("swaps smog copy for safety copy and back", async () => {
    await i18n.changeLanguage("en");
    applyServiceMode("safety");
    expect(i18n.t("inspection.notOfficial")).toBe("Station record. Not an official certificate.");
    expect(i18n.t("inspection.reasons.brakes")).toBe("Brakes");
    applyServiceMode("smog");
    expect(i18n.t("inspection.notOfficial")).toBe("Station record. Not an official BAR result.");
  });

  it("only overrides keys that exist in the base files, in both languages", () => {
    const baseEn = new Set(keys(en));
    const baseEs = new Set(keys(es));
    for (const key of keys(enSafety)) expect(baseEn.has(key), key).toBe(true);
    for (const key of keys(esSafety)) expect(baseEs.has(key), key).toBe(true);
    expect(keys(esSafety).sort()).toEqual(keys(enSafety).sort());
  });

  it("leaves no smog or BAR words in safety copy", () => {
    const values = (o: Record<string, unknown>): string[] =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? values(v as Record<string, unknown>) : k === "modeSmog" ? [] : [String(v)]));
    const text = [...values(enSafety), ...values(esSafety)].join(" ");
    expect(text).not.toMatch(/smog|\bBAR\b/i);
  });
});
