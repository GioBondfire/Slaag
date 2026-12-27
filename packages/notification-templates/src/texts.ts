import af from "@slaag/i18n/messages/af.json" with { type: "json" };
import en from "@slaag/i18n/messages/en.json" with { type: "json" };

/**
 * The shared message catalogues, read directly: one process writes in several languages, and nothing
 * has to be compiled before the worker starts. A key that doesn't exist doesn't compile; a missing
 * `{placeholder}` throws.
 */
export type MessageKey = Exclude<keyof typeof af, "$schema">;
export type Language = "af" | "en";
export const LANGUAGES: readonly Language[] = ["af", "en"];

const CATALOGUES: Record<Language, Record<MessageKey, string>> = { af, en };
const LOCALE: Record<Language, string> = { af: "af-ZA", en: "en-ZA" };
const timeZone = "Africa/Johannesburg";

export interface Texts {
  language: Language;
  t(key: MessageKey, values?: Record<string, string>): string;
  /** From yyyy-mm-dd. */
  day(date: string): string;
  moment(at: Date): string;
  percent(value: number): string;
  rand(cents: number): string;
}

/** An unknown language falls back to Afrikaans, the base language. */
export function textsIn(language: string): Texts {
  const lang: Language = language === "en" ? "en" : "af";
  const locale = LOCALE[lang];
  return {
    language: lang,
    t: (key, values = {}) =>
      CATALOGUES[lang][key].replace(/\{(\w+)\}/g, (_, name: string) => {
        const value = values[name];
        if (value === undefined) throw new Error(`message ${key} needs {${name}}`);
        return value;
      }),
    day: (date) => new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`)),
    moment: (at) => new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(at),
    percent: (value) => `${Math.round(value)}%`,
    rand: (cents) => new Intl.NumberFormat(locale, { style: "currency", currency: "ZAR" }).format(cents / 100),
  };
}
