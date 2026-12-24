import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  LANGUAGE_NAMES,
  guessLanguageFromText,
  languageName,
  nativeScriptName,
  collectAllowedTranslationTerms,
  needsNativeScriptTranslation,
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
  questionId?: string;
  language?: string;
};

type TranslatedPair = {
  question: string;
  answer: string | null;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAIR_SCHEMA: GeminiJsonSchema = {
  type: "OBJECT",
  properties: {
    question: { type: "STRING" },
    answer: { type: "STRING" },
  },
  required: ["question", "answer"],
};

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

function translationMatchesTargetLanguage(
  translated: TranslatedPair,
  targetCode: string,
  allowedTerms: Set<string>,
): boolean {
  if (
    !translationHasOnlyTargetLanguage(
      translated.question,
      targetCode,
      allowedTerms,
    )
  ) {
    return false;
  }
  if (
    translated.answer &&
    !translationHasOnlyTargetLanguage(
      translated.answer,
      targetCode,
      allowedTerms,
    )
  ) {
    return false;
  }
  return true;
}

async function translatePair(
  apiKey: string,
  question: string,
  answer: string,
  targetCode: string,
  allowedTerms: Set<string>,
): Promise<TranslatedPair | null> {
  const targetName = languageName(targetCode);
  const scriptName = nativeScriptName(targetCode) || "native";
  const scriptRule =
    targetCode === "en"
      ? "Write everything in clear English using Latin script."
      : `Write every translated word only in the native ${scriptName} script used for ${targetName}. Never use Latin/English letters, romanized spelling or Hinglish for ${targetName}.`;
  const languageRule =
    targetCode === "en"
      ? "Use only English words. Do not include words from other languages, except proper names, numbers and short terms like OTP or AI."
      : `Use only ${targetName} words in the native ${scriptName} script. Do not include words or phrases from English or any other language, except proper names, numbers and short terms like OTP or AI.`;
  const systemText = [
    "You translate saved questions and AI tutor answers for GentleLearn, a calm learning app for older adults.",
    `Translate faithfully and completely into ${targetName}.`,
    scriptRule,
    languageRule,
    "Keep the meaning, numbers and steps. Use simple everyday words and do not shorten or leave any sentence unfinished.",
    `Before answering, check that both the question and the answer use only the native ${scriptName} script and contain no foreign-language words.`,
    "Return only valid JSON. Do not add markdown fences, notes or explanations.",
  ].join("\n");
  const userText = [
    `Translate both the question and the answer into ${targetName}.`,
    `Use only the native ${scriptName} script. Do not write ${targetName} in Latin letters or Hinglish, and do not mix in any other language.`,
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

  // One primary attempt and one retry. If both contain foreign words or fail
  // validation, return null so the caller keeps the original and caches nothing.
  for (let attempt = 0; attempt < TRANSLATION_MODELS.length; attempt += 1) {
    if (deadline - Date.now() < 1500) break;

    const model = TRANSLATION_MODELS[attempt];
    const result = await callGeminiJsonWithRetry(
      apiKey,
      model,
      systemText,
      userText,
      PAIR_SCHEMA,
      deadline,
      "Question translation",
    );

    if (result.ok) {
      const parsed = parseTranslatedPair(result.text, answer);
      if (parsed && translationMatchesTargetLanguage(parsed, targetCode, allowedTerms)) {
        return parsed;
      }

      if (parsed) {
        console.warn(
          "Question translation contained foreign-language words:",
          model,
          targetCode,
          `attempt ${attempt + 1}/${TRANSLATION_MODELS.length}`,
        );
      } else {
        console.warn(
          "Question translation returned invalid JSON:",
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
    const allowedTerms = collectAllowedTranslationTerms(
      originalQuestion,
      originalAnswer,
    );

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
      const correctLanguage =
        completeCache &&
        translationMatchesTargetLanguage(
          {
            question: cachedQuestion,
            answer: originalAnswer ? cachedAnswer : null,
          },
          targetCode,
          allowedTerms,
        );
      if (correctLanguage) {
        return NextResponse.json({
          question: cachedQuestion,
          answer: originalAnswer ? cachedAnswer : null,
          language: targetCode,
          cached: true,
        });
      }
      console.warn(
        "Ignoring cached translation with foreign-language words:",
        questionId,
        targetCode,
      );
    }

    const translated = await enqueueTranslation(() =>
      translatePair(
        apiKey,
        originalQuestion,
        originalAnswer,
        targetCode,
        allowedTerms,
      ),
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
