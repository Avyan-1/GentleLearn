import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  LANGUAGE_NAMES,
  guessLanguageFromText,
  languageName,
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
};

type TranslatedPair = {
  question: string;
  answer: string | null;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractGeminiText(data: any): string {
  return (
    data?.candidates?.[0]?.content?.parts
      ?.filter((part: any) => typeof part.text === "string" && !part.thought)
      .map((part: any) => part.text)
      .join("\n")
      .trim() ?? ""
  );
}

async function callGemini(
  apiKey: string,
  model: string,
  systemText: string,
  userText: string,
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
          generationConfig: { maxOutputTokens: 4096, temperature: 0.2 },
        }),
        signal: AbortSignal.timeout(20000),
      },
    );
    const data = await response.json().catch(() => null);
    return {
      ok: response.ok,
      status: response.status,
      text: extractGeminiText(data),
      message: data?.error?.message || "",
    };
  } catch (error: any) {
    return {
      ok: false,
      status: 0,
      text: "",
      message: error?.message || "Network error",
    };
  }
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

async function translatePair(
  apiKey: string,
  question: string,
  answer: string,
  targetCode: string,
): Promise<TranslatedPair | null> {
  const targetName = languageName(targetCode);
  const systemText = [
    "You translate saved questions and AI tutor answers for GentleLearn, a calm learning app for older adults.",
    `Translate faithfully and completely into ${targetName} using its natural ${targetName} script.`,
    "Keep the meaning, numbers and steps. Use simple everyday words and do not shorten or leave any sentence unfinished.",
    "Return only valid JSON. Do not add markdown fences, notes or explanations.",
  ].join("\n");
  const userText = [
    `Translate both the question and the answer into ${targetName}.`,
    'Return ONLY JSON in this exact shape: {"question":"...","answer":"..."}',
    "If the answer is empty, return an empty string for answer.",
    "",
    "Question:",
    question,
    "",
    "Answer:",
    answer,
  ].join("\n");

  // Use the same fast primary model and fallback as the AI tutor route.
  for (const model of ["gemini-3.5-flash-lite", "gemini-3.8-flash"]) {
    const result = await callGemini(apiKey, model, systemText, userText);
    if (!result.ok) {
      console.warn(
        "Question translation model failed:",
        model,
        result.status,
        result.message || "Gemini API error",
      );
      continue;
    }
    const parsed = parseTranslatedPair(result.text, answer);
    if (parsed) return parsed;
    console.warn("Question translation returned invalid JSON:", model);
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
    if (sourceLanguage === targetCode) {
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
    } else if (
      cachedRow &&
      typeof cachedRow.question_text === "string" &&
      cachedRow.question_text.trim()
    ) {
      return NextResponse.json({
        question: cachedRow.question_text,
        answer:
          typeof cachedRow.answer_text === "string" && cachedRow.answer_text.trim()
            ? cachedRow.answer_text
            : null,
        language: targetCode,
        cached: true,
      });
    }

    const translated = await translatePair(
      apiKey,
      originalQuestion,
      originalAnswer,
      targetCode,
    );
    if (!translated) {
      return NextResponse.json(
        { error: "Translation failed." },
        { status: 502 },
      );
    }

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
