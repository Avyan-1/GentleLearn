/**
 * Shared language codes, names and a light script guesser.
 *
 * The canonical codes match the rest of GentleLearn (`hi`, `bn`, `ta`, ...).
 * They are safe to use on both the client and the server.
 */

export const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  hi: "Hindi",
  bn: "Bengali",
  ta: "Tamil",
  te: "Telugu",
  mr: "Marathi",
  gu: "Gujarati",
  kn: "Kannada",
  ml: "Malayalam",
  pa: "Punjabi",
};

const LANGUAGE_ALIASES: Record<string, string> = {
  en: "en",
  english: "en",
  hi: "hi",
  hindi: "hi",
  bn: "bn",
  bengali: "bn",
  bangla: "bn",
  ta: "ta",
  tamil: "ta",
  te: "te",
  telugu: "te",
  mr: "mr",
  marathi: "mr",
  gu: "gu",
  gujarati: "gu",
  kn: "kn",
  ka: "kn",
  kannada: "kn",
  ml: "ml",
  mal: "ml",
  malayalam: "ml",
  pa: "pa",
  punjabi: "pa",
};

export function normalizeLanguageCode(value: string | null | undefined): string {
  const input = String(value ?? "").toLowerCase().trim();
  if (!input) return "";
  const short = input.split(/[-_]/)[0];
  return LANGUAGE_ALIASES[short] ?? LANGUAGE_ALIASES[input] ?? "";
}

export function languageName(value: string | null | undefined): string {
  const code = normalizeLanguageCode(value);
  if (code && LANGUAGE_NAMES[code]) return LANGUAGE_NAMES[code];
  const raw = String(value ?? "").trim();
  return raw || "English";
}

/**
 * Best-effort guess from the writing system. Newly saved questions also store
 * the exact language chosen when they were asked; this mainly helps older
 * questions that were saved before that field existed.
 */
export function guessLanguageFromText(text: string | null | undefined): string {
  const value = String(text ?? "");
  if (!value.trim()) return "";
  if (/\p{Script=Devanagari}/u.test(value)) return "hi";
  if (/\p{Script=Bengali}/u.test(value)) return "bn";
  if (/\p{Script=Tamil}/u.test(value)) return "ta";
  if (/\p{Script=Telugu}/u.test(value)) return "te";
  if (/\p{Script=Gujarati}/u.test(value)) return "gu";
  if (/\p{Script=Kannada}/u.test(value)) return "kn";
  if (/\p{Script=Malayalam}/u.test(value)) return "ml";
  if (/\p{Script=Gurmukhi}/u.test(value)) return "pa";
  if (/[A-Za-z]/.test(value)) return "en";
  return "";
}
