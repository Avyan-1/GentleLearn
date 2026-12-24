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

const TRANSLATION_WORD_RE =
  /[\p{L}\p{M}]+(?:['’\-][\p{L}\p{M}]+)*/gu;

// Short, widely used abbreviations/brands that may stay in Latin letters inside
// an Indian-language translation. Full foreign words are still rejected.
const ALLOWED_FOREIGN_TERMS = new Set([
  "otp",
  "ai",
  "upi",
  "pin",
  "sms",
  "atm",
  "gps",
  "wifi",
  "wi-fi",
  "url",
  "sim",
  "id",
  "kyc",
  "pdf",
  "qr",
  "app",
  "apps",
  "cctv",
  "ac",
  "tv",
  "led",
  "usb",
  "4g",
  "5g",
]);

function scriptRegex(pattern: string): RegExp {
  return new RegExp(`^${pattern}$`, "u");
}

function tokenUsesOnlyScript(token: string, pattern: string): boolean {
  const letters = token.match(/\p{L}/gu) ?? [];
  if (!letters.length) return false;
  const re = scriptRegex(pattern);
  return letters.every((letter) => re.test(letter));
}

function isAcronymOrBrand(token: string): boolean {
  if (!/^[A-Za-z0-9]+$/.test(token)) return false;
  const uppercaseCount = (token.match(/[A-Z]/g) ?? []).length;
  if (uppercaseCount === 0) return false;
  if (/^[A-Z0-9]+$/.test(token)) return true; // OTP, AI, UPI, 5G
  return uppercaseCount >= 2; // WhatsApp, YouTube, PhonePe
}

/**
 * Proper names and date words copied from the source text may remain in the
 * translation. Only capitalized source tokens are remembered so ordinary
 * lowercase foreign words are never allowed through.
 */
export function collectAllowedTranslationTerms(
  ...sources: Array<string | null | undefined>
): Set<string> {
  const allowed = new Set<string>();
  for (const source of sources) {
    const tokens = String(source ?? "").match(TRANSLATION_WORD_RE) ?? [];
    for (const token of tokens) {
      if (token.length >= 2 && /[A-Z]/.test(token)) {
        allowed.add(token.toLowerCase());
      }
    }
  }
  return allowed;
}

/**
 * True when every word is in the target language's own script, except for
 * numbers, short terms like OTP/AI, and proper names from the source text.
 * Catches leaked foreign words such as Spanish "recientemente" inside Kannada.
 */
export function translationHasOnlyTargetLanguage(
  text: string | null | undefined,
  language: string | null | undefined,
  allowedTerms?: Set<string>,
): boolean {
  const value = String(text ?? "").trim();
  const code = normalizeLanguageCode(language);
  const spec = NATIVE_SCRIPT_BY_LANGUAGE[code];
  if (!value || !spec) return false;
  if (!hasNativeScript(value, code)) return false;

  const tokens = value.match(TRANSLATION_WORD_RE) ?? [];
  if (!tokens.length) return false;

  const allowed = allowedTerms ?? new Set<string>();
  const targetScript = scriptRegex(spec.pattern);

  for (const token of tokens) {
    if (tokenUsesOnlyScript(token, spec.pattern)) continue;

    const letters = token.match(/\p{L}/gu) ?? [];
    // Mixed-script words are not valid in any target language here.
    if (letters.some((letter) => targetScript.test(letter))) return false;

    const lower = token.toLowerCase();
    if (ALLOWED_FOREIGN_TERMS.has(lower)) continue;
    if (isAcronymOrBrand(token)) continue;
    if (allowed.has(token) || allowed.has(lower)) continue;

    return false;
  }

  return true;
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
