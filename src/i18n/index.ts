import { en, type MessageKey, type Messages } from "./en";
import { si } from "./si";
import { ta } from "./ta";

export type { MessageKey, Messages };

export type Locale = "en" | "si" | "ta";

export const LOCALES: readonly Locale[] = ["en", "si", "ta"];

/** Each language's name written in that language. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  si: "සිංහල",
  ta: "தமிழ்",
};

export const dictionaries: Record<Locale, Messages> = { en, si, ta };

export type TranslateVars = Record<string, string | number>;
export type Translate = (key: MessageKey, vars?: TranslateVars) => string;

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function interpolate(template: string, vars?: TranslateVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

export function createTranslator(locale: Locale = "en"): Translate {
  const dict = dictionaries[locale];
  return (key, vars) => interpolate(dict[key] ?? en[key], vars);
}

/** Picks "<base>.one" or "<base>.other" based on count. */
export function plural(t: Translate, base: string, count: number): string {
  const key = `${base}.${count === 1 ? "one" : "other"}` as MessageKey;
  return t(key, { count: count.toLocaleString("en-LK") });
}
