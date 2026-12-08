import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import en from "../locales/en/translation.json";
import es from "../locales/es/translation.json";

await i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      es: { translation: es },
    },
    fallbackLng: "en",
    interpolation: { escapeValue: false },
    detection: {
      order: ["localStorage", "navigator"],
      caches: ["localStorage"],
    },
  });

export default i18n;

import enSafety from "../locales/en/safety.json";
import esSafety from "../locales/es/safety.json";

export type ServiceMode = "smog" | "safety";
let currentMode: ServiceMode = "smog";
// i18next deep-merges into the stored objects, so keep untouched copies to restore from.
const pristine = { en: structuredClone(en), es: structuredClone(es) };

/**
 * Per-shop wording. "safety" lays vehicle safety inspection copy over the Smog Check text;
 * "smog" restores the base files. Keys missing from safety.json keep their base text.
 */
export function applyServiceMode(mode: ServiceMode) {
  if (mode === currentMode) return;
  currentMode = mode;
  const base = {
    en: structuredClone(pristine.en),
    es: structuredClone(pristine.es),
  };
  const overlay = { en: enSafety, es: esSafety } as const;
  for (const lang of ["en", "es"] as const) {
    i18n.addResourceBundle(lang, "translation", base[lang], true, true);
    if (mode === "safety")
      i18n.addResourceBundle(lang, "translation", overlay[lang], true, true);
  }
  void i18n.changeLanguage(i18n.language);
}

export function serviceMode(): ServiceMode {
  return currentMode;
}
