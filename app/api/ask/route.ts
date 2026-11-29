import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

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

    const geminiKey = apiKey as string;
    const payloadObj = {
      systemInstruction: { parts: [{ text: systemText }] },
      contents,
      generationConfig: {
        maxOutputTokens: 400,
        temperature: 0.7,
      },
    };
    const payload = JSON.stringify(payloadObj);

    async function callModel(model: string): Promise<Response> {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`;
      return fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      });
    }

    let response: Response;
    try {
      // Try the full model first.
      response = await callModel("gemini-3.8-flash");
      // Fall back to the lite model if non-200.
      if (!response.ok) {
        response = await callModel("gemini-3.8-flash-lite");
      }
      // If both fail, discover an available gemini flash model.
      if (!response.ok) {
        try {
          const listRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(geminiKey)}`,
          );
          if (listRes.ok) {
            const listData = await listRes.json();
            const models: any[] = listData?.models ?? [];
            const candidate = models.find((m) => {
              const name = String(m?.name ?? "");
              const methods = m?.supportedGenerationMethods ?? [];
              return (
                name.toLowerCase().includes("gemini") &&
                name.toLowerCase().includes("flash") &&
                Array.isArray(methods) &&
                methods.includes("generateContent")
              );
            });
            if (candidate) {
              const modelName = String(candidate.name).replace(/^models\//, "");
              response = await callModel(modelName);
            }
          }
        } catch {
          // ignore discovery errors
        }
      }
    } catch (error: any) {
      console.warn("Gemini request failed:", error);
      return NextResponse.json(
        { error: error?.message || "Server error" },
        { status: 500 },
      );
    }

    if (response.status === 429) {
      return NextResponse.json(
        { error: "The AI tutor is busy right now. Please try again in a moment." },
        { status: 429 },
      );
    }

    if (!response.ok) {
      let detail = "";
      try {
        const errData = await response.json();
        detail = errData?.error?.message || "";
      } catch {
        detail = await response.text().catch(() => "");
      }
      console.warn("Gemini error:", response.status, detail);
      return NextResponse.json(
        { error: detail || "Gemini API error" },
        { status: response.status >= 400 ? response.status : 502 },
      );
    }

    let data: any;
    try {
      data = await response.json();
    } catch {
      return NextResponse.json(
        { error: "Unexpected response from the AI tutor." },
        { status: 502 },
      );
    }

    const answer =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p?.text ?? "")
        .join("")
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
