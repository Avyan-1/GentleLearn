import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  LANGUAGE_NAMES,
  guessLanguageFromText,
  hasNativeScript,
  languageName,
  nativeScriptName,
  needsNativeScriptTranslation,
  normalizeLanguageCode,
} from "@/lib/languages";

export const runtime = "nodejs";
export const maxDuration = 45;

type TranslateBody = {
  questionId?: string;
  language?: string;
};

type GeminiCallResult = {
  ok: boolean;
  status: number;
  text: string;
  message: string;
  retryAfterMs: number;
};

type TranslatedPair = {
  question: string;
  answer: string | null;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TRANSLATION_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
const REQUEST_TIMEOUT_MS = 20_000;
const TRANSLATION_BUDGET_MS = 40_000;
const MAX_RATE_LIMIT_ATTEMPTS = 3;

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/**
 * Only one Gemini translation call runs at a time in this server process.
 * The browser also queues cards one at a time, so a full Family corner never
 * sends a burst of translation requests.
 */
let translationQueue: Promise<void> = Promise.resolve();

function enqueueTranslation<T>(task: () => Promise<T>): Promise<T> {
  const run = translationQueue.then(task, task);
  translationQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function extractGeminiText(data: any): string {
  return (
    data?.candidates?.[0]?.content?.parts
      ?.filter((part: any) => typeof part.text === "string" && !part.thought)
      .map((part: any) => part.text)
      .join("\n")
      .trim() ?? ""
  );
}

function parseRetryAfterMs(header: string | null): number {
  if (!header) return 0;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, 10_000);
  }
  const date = Date.parse(header);
  if (!Number.isNaN(date)) {
    const wait = date - Date.now();
    if (wait > 0) return Math.min(wait, 10_000);
  }
  return 0;
}

async function callGemini(
  apiKey: string,
  model: string,
  systemText: string,
  userText: string,
  timeoutMs: number,
): Promise<GeminiCallResult> {
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemText }] },
          contents: [{ role: "user", parts: [{ text: userText }] }],
          generationConfig: {
            maxOutputTokens: 4096,
            temperature: 0.2,
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                question: { type: "STRING" },
                answer: { type: "STRING" },
              },
              required: ["question", "answer"],
            },
          },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
    const data = await response.json().catch(() => null);
    return {
      ok: response.ok,
      status: response.status,
      text: extractGeminiText(data),
      message: data?.error?.message || "",
      retryAfterMs: parseRetryAfterMs(response.headers.get("retry-after")),
    };
  } catch (error: any) {
    return {
      ok: false,
      status: 0,
      text: "",
      message: error?.message || "Network error",
      retryAfterMs: 0,
    };
  }
}

async function callGeminiWithRetry(
  apiKey: string,
  model: string,
  systemText: string,
  userText: string,
  deadline: number,
): Promise<GeminiCallResult> {
  let last: GeminiCallResult = {
    ok: false,
    status: 0,
    text: "",
    message: "Translation timed out",
    retryAfterMs: 0,
  };

  for (let attempt = 0; attempt < MAX_RATE_LIMIT_ATTEMPTS; attempt += 1) {
    const remaining = deadline - Date.now();
    if (remaining < 1000) break;

    const result = await callGemini(
      apiKey,
      model,
      systemText,
      userText,
      Math.min(REQUEST_TIMEOUT_MS, remaining),
    );
    last = result;
    if (result.ok) return result;

    const isRateLimit = result.status === 429 || result.status === 503;
    const isTransientServerError =
      result.status === 500 || result.status === 502 || result.status === 504;

    if (!isRateLimit && !isTransientServerError) {
      console.warn(
        "Question translation model failed:",
        model,
        result.status,
        result.message || "Gemini API error",
      );
      return result;
    }

    console.warn(
      isRateLimit
        ? "Question translation rate limited:"
        : "Question translation model busy:",
      model,
      result.status,
      `attempt ${attempt + 1}/${MAX_RATE_LIMIT_ATTEMPTS}`,
      result.message || "Gemini API error",
    );

    if (attempt === MAX_RATE_LIMIT_ATTEMPTS - 1) break;

    const remainingAfter = deadline - Date.now();
    const fallbackDelay = (isRateLimit ? 1500 : 800) * 2 ** attempt;
    const requestedDelay = result.retryAfterMs || fallbackDelay;
    const delay = Math.min(
      requestedDelay,
      8000,
      Math.max(0, remainingAfter - 1000),
    );
    if (delay <= 0) break;
    await sleep(delay);
  }

  return last;
}

function parseTranslatedPair(
  raw: string,
  originalAnswer: string,
): TranslatedPair | null {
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
    const question =
      typeof parsed.question === "string" ? parsed.question.trim() : "";
    const answer =
      typeof parsed.answer === "string" ? parsed.answer.trim() : "";
    if (!question) return null;
    if (originalAnswer.trim() && !answer) return null;
    return {
      question,
      answer: originalAnswer.trim() ? answer : null,
    };
  } catch {
    return null;
  }
}

function translationMatchesTargetScript(
  translated: TranslatedPair,
  targetCode: string,
): boolean {
  if (!hasNativeScript(translated.question, targetCode)) return false;
  if (translated.answer && !hasNativeScript(translated.answer, targetCode)) {
    return false;
  }
  return true;
}

async function translatePair(
  apiKey: string,
  question: string,
  answer: string,
  targetCode: string,
): Promise<TranslatedPair | null> {
  const targetName = languageName(targetCode);
  const scriptName = nativeScriptName(targetCode) || "native";
  const scriptRule =
    targetCode === "en"
      ? "Write everything in clear English using Latin script."
      : `Write every translated word only in the native ${scriptName} script used for ${targetName}. Never use Latin/English letters, romanized spelling or Hinglish for ${targetName}.`;
  const systemText = [
    "You translate saved questions and AI tutor answers for GentleLearn, a calm learning app for older adults.",
    `Translate faithfully and completely into ${targetName}.`,
    scriptRule,
    "Keep the meaning, numbers and steps. Use simple everyday words and do not shorten or leave any sentence unfinished.",
    `Before answering, check that both the question and the answer use the native ${scriptName} script.`,
    "Return only valid JSON. Do not add markdown fences, notes or explanations.",
  ].join("\n");
  const userText = [
    `Translate both the question and the answer into ${targetName}.`,
    `Use only the native ${scriptName} script. Do not write ${targetName} in Latin letters or Hinglish.`,
    'Return ONLY JSON in this exact shape: {"question":"...","answer":"..."}',
    "If the answer is empty, return an empty string for answer.",
    "",
    "Question:",
    question,
    "",
    "Answer:",
    answer,
  ].join("\n");

  const deadline = Date.now() + TRANSLATION_BUDGET_MS;

  // Use the same fast primary model and fallback as the AI tutor route.
  for (const model of TRANSLATION_MODELS) {
    // If a model returns malformed JSON, give it one more try before switching.
    for (let parseAttempt = 0; parseAttempt < 2; parseAttempt += 1) {
      if (deadline - Date.now() < 1500) break;

      const result = await callGeminiWithRetry(
        apiKey,
        model,
        systemText,
        userText,
        deadline,
      );
      if (!result.ok) break;

      const parsed = parseTranslatedPair(result.text, answer);
      if (parsed && translationMatchesTargetScript(parsed, targetCode)) {
        return parsed;
      }

      if (parsed) {
        console.warn(
          "Question translation returned the wrong script:",
          model,
          targetCode,
          `attempt ${parseAttempt + 1}/2`,
        );
      } else {
        console.warn(
          "Question translation returned invalid JSON:",
          model,
          `attempt ${parseAttempt + 1}/2`,
        );
      }
      const remaining = deadline - Date.now();
      if (parseAttempt === 0 && remaining > 2500) {
        await sleep(Math.min(700, remaining - 1500));
      }
    }
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const apiKey = process.env.GEMINI_API_KEY;

    if (!url || !anonKey) {
      return NextResponse.json(
        { error: "Translation service is not configured." },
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

    let body: TranslateBody;
    try {
      body = (await request.json()) as TranslateBody;
    } catch {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const questionId = String(body.questionId ?? "").trim();
    if (!UUID_RE.test(questionId)) {
      return NextResponse.json(
        { error: "Invalid question." },
        { status: 400 },
      );
    }

    const targetCode = normalizeLanguageCode(body.language ?? "");
    if (!targetCode || !LANGUAGE_NAMES[targetCode]) {
      return NextResponse.json(
        { error: "That language is not supported." },
        { status: 400 },
      );
    }

    // Use the signed-in user's token so the existing row-level security rules
    // remain in force for every read and write in this route.
    const db = createClient(url, anonKey, {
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
    } = await db.auth.getUser(token);
    if (authError || !user) {
      return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    }

    // RLS also filters this to questions owned by the signed-in family account.
    const { data: questionRow, error: questionError } = await db
      .from("questions")
      .select("*")
      .eq("id", questionId)
      .maybeSingle();
    if (questionError) {
      console.warn("Question translation load failed:", questionError.message);
      return NextResponse.json(
        { error: "Could not load the question." },
        { status: 500 },
      );
    }
    if (!questionRow) {
      return NextResponse.json({ error: "Question not found." }, { status: 404 });
    }

    const originalQuestion = String(questionRow.text ?? "").trim();
    const originalAnswer =
      typeof questionRow.answer === "string" ? questionRow.answer.trim() : "";
    if (!originalQuestion) {
      return NextResponse.json({ error: "Question not found." }, { status: 404 });
    }

    const storedLanguage = normalizeLanguageCode(
      typeof questionRow.language === "string" ? questionRow.language : "",
    );
    const sourceLanguage =
      storedLanguage || guessLanguageFromText(originalQuestion) || "en";
    const sameLanguage = sourceLanguage === targetCode;
    const needsScriptTranslation =
      sameLanguage &&
      targetCode !== "en" &&
      (needsNativeScriptTranslation(originalQuestion, targetCode) ||
        needsNativeScriptTranslation(originalAnswer, targetCode));
    if (sameLanguage && !needsScriptTranslation) {
      return NextResponse.json({
        question: originalQuestion,
        answer: originalAnswer || null,
        language: targetCode,
        cached: true,
      });
    }

    // Reuse a saved translation for this question and language when present.
    const { data: cachedRow, error: cacheError } = await db
      .from("question_translations")
      .select("question_text,answer_text,language")
      .eq("question_id", questionId)
      .eq("language", targetCode)
      .maybeSingle();
    if (cacheError) {
      console.warn(
        "Question translation cache read failed:",
        cacheError.message,
      );
    } else if (cachedRow) {
      const cachedQuestion =
        typeof cachedRow.question_text === "string"
          ? cachedRow.question_text.trim()
          : "";
      const cachedAnswer =
        typeof cachedRow.answer_text === "string"
          ? cachedRow.answer_text.trim()
          : "";
      // A usable cached row needs the question and, when the original had an
      // answer, the answer too. Both must be in the target's native script, so
      // old Hinglish/Latin translations are ignored and replaced on success.
      const completeCache =
        Boolean(cachedQuestion) && (!originalAnswer || Boolean(cachedAnswer));
      const correctScript =
        completeCache &&
        translationMatchesTargetScript(
          {
            question: cachedQuestion,
            answer: originalAnswer ? cachedAnswer : null,
          },
          targetCode,
        );
      if (correctScript) {
        return NextResponse.json({
          question: cachedQuestion,
          answer: originalAnswer ? cachedAnswer : null,
          language: targetCode,
          cached: true,
        });
      }
      console.warn(
        "Ignoring cached translation in the wrong script:",
        questionId,
        targetCode,
      );
    }

    const translated = await enqueueTranslation(() =>
      translatePair(apiKey, originalQuestion, originalAnswer, targetCode),
    );
    if (!translated) {
      return NextResponse.json(
        { error: "Translation failed." },
        { status: 502 },
      );
    }

    // Only successful translations are written to the cache.
    const { error: saveError } = await db
      .from("question_translations")
      .upsert(
        {
          question_id: questionId,
          user_id: user.id,
          language: targetCode,
          question_text: translated.question,
          answer_text: translated.answer,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "question_id,language" },
      );
    if (saveError) {
      // Missing table or schema drift should not hide the translated text.
      console.warn("Question translation save failed:", saveError.message);
    }

    return NextResponse.json({
      question: translated.question,
      answer: translated.answer,
      language: targetCode,
      cached: false,
    });
  } catch (error: any) {
    console.warn("Question translation handler failed:", error);
    return NextResponse.json({ error: "Request failed" }, { status: 500 });
  }
}
