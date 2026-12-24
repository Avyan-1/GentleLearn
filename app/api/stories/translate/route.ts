import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  LANGUAGE_NAMES,
  collectAllowedTranslationTerms,
  languageName,
  nativeScriptName,
  needsStoryTranslation,
  normalizeLanguageCode,
  translationHasOnlyTargetLanguage,
} from "@/lib/languages";
import {
  TRANSLATION_BUDGET_MS,
  TRANSLATION_MODELS,
  callGeminiJsonWithRetry,
  enqueueTranslation,
  sleep,
  type GeminiJsonSchema,
} from "@/lib/server-translation";

export const runtime = "nodejs";
export const maxDuration = 45;

type TranslateBody = {
  storyId?: string;
  storyText?: string;
  language?: string;
};

type StoryTranslationResult =
  | { ok: true; text: string }
  | { ok: false; error: string };

const STORY_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_STORY_LENGTH = 8000;

const STORY_SCHEMA: GeminiJsonSchema = {
  type: "OBJECT",
  properties: {
    text: { type: "STRING" },
  },
  required: ["text"],
};

// Per-user route limit. It protects Gemini from bursts while still allowing a
// full Community page to translate its stories one after another.
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const rateLimitStore =
  ((globalThis as any).__gentleLearnStoryTranslateRateLimit ??= new Map<
    string,
    number[]
  >()) as Map<string, number[]>;

function checkRateLimit(userId: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = (rateLimitStore.get(userId) ?? []).filter(
    (time) => time > cutoff,
  );

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitStore.set(userId, recent);
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((recent[0] + RATE_LIMIT_WINDOW_MS - now) / 1000),
    );
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  rateLimitStore.set(userId, recent);

  if (rateLimitStore.size > 1000) {
    for (const [key, times] of rateLimitStore) {
      if (!times.some((time) => time > cutoff)) rateLimitStore.delete(key);
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

// Simultaneous requests for the same story and language share one translation
// job, so a story is never sent to Gemini twice at the same time.
const inFlightTranslations = new Map<
  string,
  Promise<StoryTranslationResult>
>();

function parseTranslatedStory(raw: string): string | null {
  if (!raw.trim()) return null;
  let text = raw.trim();
  text = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first >= 0 && last > first) text = text.slice(first, last + 1);

  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object") return null;
    const story = typeof parsed.text === "string" ? parsed.text.trim() : "";
    return story || null;
  } catch {
    return null;
  }
}

async function translateStory(
  apiKey: string,
  storyText: string,
  targetCode: string,
  allowedTerms: Set<string>,
): Promise<StoryTranslationResult> {
  const targetName = languageName(targetCode);
  const scriptName = nativeScriptName(targetCode) || "native";
  const scriptRule =
    targetCode === "en"
      ? "Write the translated story in clear English using Latin script."
      : `Write every translated word only in the native ${scriptName} script used for ${targetName}. Never use Latin/English letters, romanized spelling or Hinglish for ${targetName}.`;
  const languageRule =
    targetCode === "en"
      ? "Use only English words. Do not include words from other languages, except names, numbers and short terms like OTP or AI."
      : `Use only ${targetName} words in the native ${scriptName} script. Do not include words or phrases from English or any other language, except names, numbers and short terms like OTP or AI.`;

  const systemText = [
    "You translate community stories for GentleLearn, a calm learning app for older adults.",
    `Translate only the story text into ${targetName}.`,
    "Do not translate, replace or change people's names, place names, dates, times, numbers or amounts. Keep them exactly as they are written.",
    scriptRule,
    languageRule,
    "Keep the meaning and tone, use simple everyday words, and do not shorten or leave any sentence unfinished.",
    `Before answering, check that the translated story uses only the native ${scriptName} script and has no foreign-language words.`,
    "Return only valid JSON. Do not add markdown fences, notes or explanations.",
  ].join("\n");

  const userText = [
    `Translate this story into ${targetName}.`,
    `Use only the native ${scriptName} script. Do not write ${targetName} in Latin letters or Hinglish, and do not mix in any other language.`,
    "Keep all names and dates exactly as written.",
    'Return ONLY JSON in this exact shape: {"text":"..."}',
    "",
    "Story:",
    storyText,
  ].join("\n");

  const deadline = Date.now() + TRANSLATION_BUDGET_MS;

  // One primary attempt and one retry. If both contain foreign-language words
  // or fail validation, return failure so the original stays and nothing is cached.
  for (let attempt = 0; attempt < TRANSLATION_MODELS.length; attempt += 1) {
    if (deadline - Date.now() < 1500) break;

    const model = TRANSLATION_MODELS[attempt];
    const result = await callGeminiJsonWithRetry(
      apiKey,
      model,
      systemText,
      userText,
      STORY_SCHEMA,
      deadline,
      "Story translation",
    );

    if (result.ok) {
      const parsed = parseTranslatedStory(result.text);
      if (
        parsed &&
        translationHasOnlyTargetLanguage(parsed, targetCode, allowedTerms)
      ) {
        return { ok: true, text: parsed };
      }

      if (parsed) {
        console.warn(
          "Story translation contained foreign-language words:",
          model,
          targetCode,
          `attempt ${attempt + 1}/${TRANSLATION_MODELS.length}`,
        );
      } else {
        console.warn(
          "Story translation returned invalid JSON:",
          model,
          `attempt ${attempt + 1}/${TRANSLATION_MODELS.length}`,
        );
      }
    }

    if (attempt === TRANSLATION_MODELS.length - 1) break;
    const remaining = deadline - Date.now();
    if (remaining > 2500) {
      await sleep(Math.min(700, remaining - 1500));
    }
  }

  return { ok: false, error: "Translation failed." };
}

export async function POST(request: Request) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const apiKey = process.env.GEMINI_API_KEY;

    if (!url || !anonKey) {
      return NextResponse.json(
        { error: "Translation service is not configured." },
        { status: 503 },
      );
    }
    if (!serviceRoleKey) {
      return NextResponse.json(
        { error: "SUPABASE_SERVICE_ROLE_KEY is not configured on the server." },
        { status: 503 },
      );
    }
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured on the server." },
        { status: 503 },
      );
    }

    const authHeader = request.headers.get("authorization") ?? "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";
    if (!token) {
      return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    }

    // Validate the signed-in user with the public key, just like the Family
    // corner route. The service-role client is used below only on the server
    // to read and write the shared translation cache.
    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser(token);
    if (authError || !user) {
      return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    }

    const limit = checkRateLimit(user.id);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many translation requests. Please wait a moment and try again." },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSeconds) },
        },
      );
    }

    let body: TranslateBody;
    try {
      body = (await request.json()) as TranslateBody;
    } catch {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const storyId = String(body.storyId ?? "").trim();
    if (!STORY_ID_RE.test(storyId)) {
      return NextResponse.json({ error: "Invalid story." }, { status: 400 });
    }

    const storyText = String(body.storyText ?? "").trim();
    if (!storyText) {
      return NextResponse.json({ error: "Story is required." }, { status: 400 });
    }
    if (storyText.length > MAX_STORY_LENGTH) {
      return NextResponse.json({ error: "Story is too long." }, { status: 400 });
    }

    const targetCode = normalizeLanguageCode(body.language ?? "");
    if (!targetCode || !LANGUAGE_NAMES[targetCode]) {
      return NextResponse.json(
        { error: "That language is not supported." },
        { status: 400 },
      );
    }
    const allowedTerms = collectAllowedTranslationTerms(storyText);

    // Already in the target language/script (for example English to English).
    if (!needsStoryTranslation(storyText, targetCode)) {
      return NextResponse.json({
        text: storyText,
        language: targetCode,
        cached: true,
      });
    }

    const admin = createClient(url, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    // Anyone who can read the stories can read this shared cache.
    const { data: cachedRow, error: cacheError } = await admin
      .from("story_translations")
      .select("story_text,language")
      .eq("story_id", storyId)
      .eq("language", targetCode)
      .maybeSingle();

    if (cacheError) {
      console.warn("Story translation cache read failed:", cacheError.message);
    } else if (cachedRow) {
      const cachedText =
        typeof cachedRow.story_text === "string"
          ? cachedRow.story_text.trim()
          : "";
      if (
        cachedText &&
        translationHasOnlyTargetLanguage(cachedText, targetCode, allowedTerms)
      ) {
        return NextResponse.json({
          text: cachedText,
          language: targetCode,
          cached: true,
        });
      }
      console.warn(
        "Ignoring cached story translation with foreign-language words:",
        storyId,
        targetCode,
      );
    }

    const jobKey = `${storyId}:${targetCode}`;
    let job = inFlightTranslations.get(jobKey);
    if (!job) {
      job = enqueueTranslation(() =>
        translateStory(apiKey, storyText, targetCode, allowedTerms),
      ).then(async (result) => {
        // Failed results are never cached, in memory or in Supabase.
        if (!result.ok) return result;

        const { error: saveError } = await admin
          .from("story_translations")
          .upsert(
            {
              story_id: storyId,
              language: targetCode,
              story_text: result.text,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "story_id,language" },
          );
        if (saveError) {
          console.warn("Story translation save failed:", saveError.message);
        }
        return result;
      });
      inFlightTranslations.set(jobKey, job);
      void job.then(
        () => {
          if (inFlightTranslations.get(jobKey) === job) {
            inFlightTranslations.delete(jobKey);
          }
        },
        () => {
          if (inFlightTranslations.get(jobKey) === job) {
            inFlightTranslations.delete(jobKey);
          }
        },
      );
    }

    const outcome = await job;
    if (!outcome.ok) {
      return NextResponse.json({ error: outcome.error }, { status: 502 });
    }

    return NextResponse.json({
      text: outcome.text,
      language: targetCode,
      cached: false,
    });
  } catch (error: any) {
    console.warn("Story translation handler failed:", error);
    return NextResponse.json({ error: "Request failed" }, { status: 500 });
  }
}
