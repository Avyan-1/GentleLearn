import { NextResponse } from "next/server";
import {
  hasNativeScript,
  nativeScriptName,
  normalizeLanguageCode,
} from "@/lib/languages";

export const runtime = "nodejs";
export const maxDuration = 45;

type HistoryItem = {
  role?: string;
  content?: string;
  text?: string;
  question?: string;
  answer?: string;
};

type AskBody = {
  question?: string;
  lessonTitle?: string;
  lessonContent?: string;
  language?: string;
  history?: HistoryItem[];
  translateText?: string;
  targetLanguage?: string;
};

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  english: "English",
  hi: "Hindi",
  hindi: "Hindi",
  bn: "Bengali",
  bengali: "Bengali",
  ta: "Tamil",
  tamil: "Tamil",
  te: "Telugu",
  telugu: "Telugu",
  mr: "Marathi",
  marathi: "Marathi",
  kn: "Kannada",
  ka: "Kannada",
  kannada: "Kannada",
  gu: "Gujarati",
  gujarati: "Gujarati",
  pa: "Punjabi",
  punjabi: "Punjabi",
  ml: "Malayalam",
  mal: "Malayalam",
  malayalam: "Malayalam",
};

function languageName(code: string): string {
  const short = code.toLowerCase().trim().split("-")[0];
  if (LANGUAGE_NAMES[short]) return LANGUAGE_NAMES[short];
  // If a full name was passed, return it as-is (never fall back to bn/hi).
  return code.trim() || "English";
}

function normalizeHistory(history: HistoryItem[] | undefined): { role: string; parts: { text: string }[] }[] {
  if (!Array.isArray(history)) return [];
  const out: { role: string; parts: { text: string }[] }[] = [];
  for (const item of history) {
    if (!item) continue;
    if (item.question) {
      out.push({ role: "user", parts: [{ text: String(item.question) }] });
    }
    if (item.answer) {
      out.push({ role: "model", parts: [{ text: String(item.answer) }] });
    }
    const text = item.content ?? item.text;
    if (text && !item.question && !item.answer) {
      const role = item.role === "model" || item.role === "assistant" ? "model" : "user";
      out.push({ role, parts: [{ text: String(text) }] });
    }
  }
  return out;
}

export async function POST(request: Request) {
  try {
    let body: AskBody;
    try {
      body = (await request.json()) as AskBody;
    } catch {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured on the server." },
        { status: 500 },
      );
    }

    const geminiKey = apiKey;

    // Translation-only mode.
    const translateText = String(body.translateText ?? "").trim();
    const targetInput = String(body.targetLanguage ?? "").trim();
    const targetLanguage = languageName(targetInput);
    const targetCode = normalizeLanguageCode(targetInput);
    if (translateText && targetLanguage) {
      const scriptName =
        nativeScriptName(targetInput) || nativeScriptName(targetLanguage);
      const scriptRule =
        targetCode === "en"
          ? "Write the whole translation in clear English using Latin script."
          : targetCode && scriptName
            ? `Write every translated word ONLY in the native ${scriptName} script used for ${targetLanguage}. Never use Latin/English letters, romanized spelling or Hinglish for ${targetLanguage}.`
            : `Use the native script of ${targetLanguage}.`;
      const prompt = `Translate the following educational answer completely into ${targetLanguage}. ${scriptRule} Keep numbered steps clear, use simple everyday language, and do not include raw markdown symbols like ### or **. Do not shorten or leave any sentence unfinished. Return only the translated answer.\n\n${translateText}`;
      const contents = [{ role: "user", parts: [{ text: prompt }] }];
      const payload = JSON.stringify({
        contents,
        generationConfig: { maxOutputTokens: 2048, temperature: 0.3 },
      });

      async function callTranslate(
        model: string,
      ): Promise<{ ok: boolean; status: number; data: any }> {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: payload,
              signal: AbortSignal.timeout(15000),
            },
          );
          const data = await res.json().catch(() => null);
          return { ok: res.ok, status: res.status, data };
        } catch (err: any) {
          return { ok: false, status: 0, data: null };
        }
      }

      function extractTranslated(data: any): string {
        return (
          data?.candidates?.[0]?.content?.parts
            ?.filter(
              (p: any) => typeof p.text === "string" && !p.thought,
            )
            .map((p: any) => p.text)
            .join("\n")
            .trim() || ""
        );
      }

      let translatedAnswer = "";
      let lastStatus = 0;
      const models = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];

      outer: for (const model of models) {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const result = await callTranslate(model);
          if (!result.ok) {
            lastStatus = result.status;
            break;
          }

          const candidate = extractTranslated(result.data);
          if (!candidate) {
            lastStatus = 502;
            break;
          }

          if (targetCode && !hasNativeScript(candidate, targetCode)) {
            console.warn(
              "Ask translation returned the wrong script:",
              model,
              targetCode,
              `attempt ${attempt + 1}/2`,
            );
            lastStatus = 502;
            if (attempt === 0) {
              await new Promise((resolve) => setTimeout(resolve, 700));
              continue;
            }
            break;
          }

          translatedAnswer = candidate;
          break outer;
        }
      }

      if (!translatedAnswer) {
        const busy = lastStatus === 429 || lastStatus === 503;
        return NextResponse.json(
          {
            error: busy
              ? "The AI tutor is busy right now. Please try again in a few seconds."
              : "Translation failed.",
          },
          { status: lastStatus >= 400 ? lastStatus : 502 },
        );
      }
      return NextResponse.json({ answer: translatedAnswer });
    }

    const question = String(body.question ?? "").trim();
    if (!question) {
      return NextResponse.json({ error: "Question is required." }, { status: 400 });
    }

    const language = languageName(String(body.language ?? "English").trim() || "English");
    const languageCode = normalizeLanguageCode(String(body.language ?? language));
    const languageScript = nativeScriptName(String(body.language ?? language));
    const scriptRule =
      languageCode && languageCode !== "en" && languageScript
        ? `Always respond only in ${language} using the native ${languageScript} script. Never use Latin/English letters, romanized spelling or Hinglish for ${language}.`
        : `Always respond in ${language}.`;
    const lessonTitle = String(body.lessonTitle ?? "").trim();
    const lessonContent = String(body.lessonContent ?? "").trim();

    const systemText = [
      "You are GentleLearn's helpful, patient tutor for older adults.",
      "Answer in under 90 words total. Use short, simple sentences and easy everyday words.",
      "When explaining how to do something, give at most 4 short numbered steps.",
      "Always finish the last sentence completely — never stop halfway or leave an answer cut off.",
      "Answer the learner's question clearly and concisely using the provided lessonTitle and lessonContent as primary context.",
      scriptRule,
      "Keep answers practical with simple examples, and politely steer off-topic questions back to the lesson.",
      "Render clean plain text with no raw markdown symbols like ###, **, or tables.",
      lessonTitle ? `Lesson title: ${lessonTitle}` : "",
      lessonContent ? `Lesson content: ${lessonContent}` : "",
      `Learner's language: ${language}`,
      "Reminder: the whole answer must be under 90 words, simple, and complete.",
    ]
      .filter(Boolean)
      .join("\n");

    const contents = normalizeHistory(body.history);
    contents.push({ role: "user", parts: [{ text: question }] });

    const payload = {
      systemInstruction: { parts: [{ text: systemText }] },
      contents,
      generationConfig: {
        maxOutputTokens: 4096,
        temperature: 0.4,
      },
    };

    async function callModel(model: string): Promise<{ ok: boolean; status: number; data: any; message: string }> {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15000),
        });
        let data: any = null;
        try {
          data = await res.json();
        } catch {
          data = null;
        }
        const message = data?.error?.message || "";
        return { ok: res.ok, status: res.status, data, message };
      } catch (err: any) {
        return { ok: false, status: 0, data: null, message: err?.message || "Network error" };
      }
    }

    function extractAnswer(data: any): string {
      return (
        data?.candidates?.[0]?.content?.parts
          ?.filter((p: any) => typeof p.text === "string" && !p.thought)
          .map((p: any) => p.text)
          .join("\n")
          .trim() || ""
      );
    }

    function isValidAnswer(text: string): boolean {
      if (!text) return false;
      return !languageCode || hasNativeScript(text, languageCode);
    }

    // Primary: fast gemini-3.5-flash-lite gives quick, complete short answers.
    // Fallback: gemini-3.8-flash, then other available gemini-3 models.
    const triedModels = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
    let result = await callModel(triedModels[0]);
    let answer = result.ok ? extractAnswer(result.data) : "";

    if (!result.ok || !isValidAnswer(answer)) {
      if (result.ok) {
        console.warn(
          "Ask answer missed the native script:",
          triedModels[0],
          languageCode,
        );
      }
      result = await callModel(triedModels[1]);
      answer = result.ok ? extractAnswer(result.data) : "";
    }

    // On non-200 or unusable answer, discover gemini-3 models and try others.
    if (!result.ok || !isValidAnswer(answer)) {
      try {
        const listRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(geminiKey)}`,
        );
        if (listRes.ok) {
          const listData = await listRes.json();
          const models: any[] = listData?.models ?? [];
          const candidates = models
            .map((m) => String(m?.name ?? "").replace(/^models\//, ""))
            .filter((name) => {
              const lower = name.toLowerCase();
              if (!lower.includes("gemini-3")) return false;
              if (lower.includes("gemini-2.5") || lower.includes("gemini-2.0")) return false;
              const m = models.find((x) => String(x?.name ?? "").replace(/^models\//, "") === name);
              const methods = m?.supportedGenerationMethods ?? [];
              return Array.isArray(methods) && methods.includes("generateContent");
            })
            .filter((name) => !triedModels.includes(name));

          for (const candidate of candidates) {
            const r = await callModel(candidate);
            const candidateAnswer = r.ok ? extractAnswer(r.data) : "";
            result = r;
            answer = candidateAnswer;
            if (r.ok && isValidAnswer(candidateAnswer)) break;
          }
        }
      } catch {
        // ignore discovery errors
      }
    }

    if (!result.ok) {
      console.warn(
        "Ask model failed:",
        result.status,
        result.message || "Gemini API error",
      );
      const status = result.status >= 400 ? result.status : 502;
      const busy = result.status === 429 || result.status === 503;
      return NextResponse.json(
        {
          error: busy
            ? "The AI tutor is busy right now. Please try again in a few seconds."
            : "The AI tutor could not answer right now. Please try again.",
        },
        { status },
      );
    }

    if (!isValidAnswer(answer)) {
      console.warn(
        "Ask answer failed native-script validation:",
        languageCode || language,
      );
      return NextResponse.json(
        { error: "The AI tutor could not answer right now. Please try again." },
        { status: 502 },
      );
    }

    return NextResponse.json({ answer });
  } catch (err: any) {
    console.warn("Ask handler failed:", err);
    return NextResponse.json({ error: "Request failed" }, { status: 500 });
  }
}
