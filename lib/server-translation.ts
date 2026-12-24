export type GeminiCallResult = {
  ok: boolean;
  status: number;
  text: string;
  message: string;
  retryAfterMs: number;
};

export type GeminiJsonSchema = {
  type: "OBJECT";
  properties: Record<string, { type: "STRING" }>;
  required: string[];
};

export const TRANSLATION_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
];
export const REQUEST_TIMEOUT_MS = 20_000;
export const TRANSLATION_BUDGET_MS = 40_000;
const MAX_RATE_LIMIT_ATTEMPTS = 3;

export function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/**
 * Only one Gemini translation call runs at a time in this server process.
 * The browser also queues cards one at a time, so a full page never sends a
 * burst of translation requests.
 */
let translationQueue: Promise<void> = Promise.resolve();

export function enqueueTranslation<T>(task: () => Promise<T>): Promise<T> {
  const run = translationQueue.then(task, task);
  translationQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function extractGeminiText(data: any): string {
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

async function callGeminiJson(
  apiKey: string,
  model: string,
  systemText: string,
  userText: string,
  schema: GeminiJsonSchema,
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
            responseSchema: schema,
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

export async function callGeminiJsonWithRetry(
  apiKey: string,
  model: string,
  systemText: string,
  userText: string,
  schema: GeminiJsonSchema,
  deadline: number,
  label: string,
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

    const result = await callGeminiJson(
      apiKey,
      model,
      systemText,
      userText,
      schema,
      Math.min(REQUEST_TIMEOUT_MS, remaining),
    );
    last = result;
    if (result.ok) return result;

    const isRateLimit = result.status === 429 || result.status === 503;
    const isTransientServerError =
      result.status === 500 || result.status === 502 || result.status === 504;

    if (!isRateLimit && !isTransientServerError) {
      console.warn(
        `${label} model failed:`,
        model,
        result.status,
        result.message || "Gemini API error",
      );
      return result;
    }

    console.warn(
      isRateLimit
        ? `${label} rate limited:`
        : `${label} model busy:`,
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
