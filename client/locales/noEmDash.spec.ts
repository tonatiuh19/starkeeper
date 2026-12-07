import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

describe("locale copy", () => {
  it("does not use an em dash in customer-facing strings", () => {
    for (const locale of ["en", "es"]) {
      const file = path.resolve("client/locales", locale, "translation.json");
      const text = fs.readFileSync(file, "utf8");
      expect(text.includes("\u2014"), locale).toBe(false);
      expect(text.includes(" — "), locale).toBe(false);
      expect(text.toLowerCase().includes("tablet"), locale).toBe(false);
    }
  });

  it("does not mention a tablet on the public page", () => {
    const page = fs.readFileSync(path.resolve("client/pages/Index.tsx"), "utf8");
    expect(page.toLowerCase().includes("tablet")).toBe(false);
  });
});
