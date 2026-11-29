import { NextResponse } from "next/server";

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
};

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

    const question = String(body.question ?? "").trim();
    if (!question) {
      return NextResponse.json({ error: "Question is required." }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured on the server." },
        { status: 500 },
      );
    }

    const language = String(body.language ?? "English").trim() || "English";
    const lessonTitle = String(body.lessonTitle ?? "").trim();
    const lessonContent = String(body.lessonContent ?? "").trim();

    const systemText = [
      "You are GentleLearn's helpful, patient tutor.",
      "Answer the learner's question clearly and concisely using the provided lessonTitle and lessonContent as primary context.",
      "Always respond in the learner's selected language (defaulting to English if not specified).",
      "Keep answers practical with simple examples, and politely steer off-topic questions back to the lesson.",
      lessonTitle ? `Lesson title: ${lessonTitle}` : "",
      lessonContent ? `Lesson content: ${lessonContent}` : "",
      `Learner's language: ${language}`,
    ]
      .filter(Boolean)
      .join("\n");

    const contents = normalizeHistory(body.history);
    contents.push({ role: "user", parts: [{ text: question }] });

    const payload = {
      systemInstruction: { parts: [{ text: systemText }] },
      contents,
      generationConfig: {
        maxOutputTokens: 1500,
        temperature: 0.7,
      },
    };

    const geminiKey = apiKey;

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

    // First attempt: gemini-3.8-flash
    let result = await callModel("gemini-3.8-flash");

    // If non-200, discover gemini-3 models and try the next available one.
    if (!result.ok) {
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
            .filter((name) => name !== "gemini-3.8-flash");

          for (const candidate of candidates) {
            const r = await callModel(candidate);
            if (r.ok) {
              result = r;
              break;
            }
            result = r;
          }
        }
      } catch {
        // ignore discovery errors
      }
    }

    if (!result.ok) {
      const status = result.status >= 400 ? result.status : 502;
      return NextResponse.json(
        { error: `Model error (${result.status}): ${result.message || "Gemini API error"}` },
        { status },
      );
    }

    const answer =
      result.data?.candidates?.[0]?.content?.parts
        ?.filter((p: any) => typeof p.text === "string" && !p.thought)
        .map((p: any) => p.text)
        .join("\n")
        .trim() || "";

    if (!answer) {
      return NextResponse.json(
        { error: "The AI tutor did not return an answer. Please try again." },
        { status: 502 },
      );
    }

    return NextResponse.json({ answer });
  } catch (err: any) {
    console.warn("Ask handler failed:", err);
    return NextResponse.json(
      { error: err?.message || "Request failed" },
      { status: 500 },
    );
  }
}
