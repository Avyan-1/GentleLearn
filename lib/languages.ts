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

const NATIVE_SCRIPT_BY_LANGUAGE: Record<
  string,
  { name: string; pattern: string }
> = {
  en: { name: "Latin", pattern: "\\p{Script=Latin}" },
  hi: { name: "Devanagari", pattern: "\\p{Script=Devanagari}" },
  mr: { name: "Devanagari", pattern: "\\p{Script=Devanagari}" },
  bn: { name: "Bengali", pattern: "\\p{Script=Bengali}" },
  ta: { name: "Tamil", pattern: "\\p{Script=Tamil}" },
  te: { name: "Telugu", pattern: "\\p{Script=Telugu}" },
  gu: { name: "Gujarati", pattern: "\\p{Script=Gujarati}" },
  kn: { name: "Kannada", pattern: "\\p{Script=Kannada}" },
  ml: { name: "Malayalam", pattern: "\\p{Script=Malayalam}" },
  pa: { name: "Gurmukhi", pattern: "\\p{Script=Gurmukhi}" },
};

function countScriptMatches(text: string, pattern: string): number {
  const matches = text.match(new RegExp(pattern, "gu"));
  return matches ? matches.length : 0;
}

export function nativeScriptName(value: string | null | undefined): string {
  const code = normalizeLanguageCode(value);
  return NATIVE_SCRIPT_BY_LANGUAGE[code]?.name ?? "";
}

/**
 * True when the text is mostly written in the language's own script.
 * For example, Hindi/Marathi need Devanagari, not romanized Hinglish.
 * A few Latin brand names are tolerated when the native script is present.
 */
export function hasNativeScript(
  text: string | null | undefined,
  language: string | null | undefined,
): boolean {
  const value = String(text ?? "").trim();
  const code = normalizeLanguageCode(language);
  const spec = NATIVE_SCRIPT_BY_LANGUAGE[code];
  if (!value || !spec) return false;

  const totalLetters = countScriptMatches(value, "\\p{L}");
  if (totalLetters === 0) return false;
  const nativeLetters = countScriptMatches(value, spec.pattern);
  if (nativeLetters === 0) return false;
  if (code === "en") return nativeLetters / totalLetters >= 0.5;
  return nativeLetters / totalLetters >= 0.3;
}

/**
 * Romanized Hindi/Bengali/etc. should be translated even when the saved
 * language code already matches the selected language.
 */
export function needsNativeScriptTranslation(
  text: string | null | undefined,
  language: string | null | undefined,
): boolean {
  const code = normalizeLanguageCode(language);
  if (!code || code === "en") return false;
  if (!String(text ?? "").trim()) return false;
  return !hasNativeScript(text, code);
}

/**
 * Whether Community story text should be sent for translation.
 *
 * Hindi and Marathi share Devanagari, so we cannot reliably tell them apart
 * from the script alone; those are passed to the cache/translator instead.
 * Text with no letters (only numbers or symbols) never needs translating.
 */
export function needsStoryTranslation(
  text: string | null | undefined,
  language: string | null | undefined,
): boolean {
  const value = String(text ?? "").trim();
  const code = normalizeLanguageCode(language);
  if (!value || !code || !/\p{L}/u.test(value)) return false;
  if (code === "hi" || code === "mr") return true;
  return !hasNativeScript(value, code);
}
