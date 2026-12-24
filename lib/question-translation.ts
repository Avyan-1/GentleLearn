"use client";

import { supabase } from "@/lib/supabase";

export type QuestionTranslation = {
  question: string;
  answer: string | null;
  language: string;
};

export type QuestionTranslationResult =
  | { ok: true; translation: QuestionTranslation }
  | { ok: false; status: number; error: string };

/**
 * Family corner cards share one queue so translations run one at a time.
 * The queue only holds requests, never failed results: a failure is returned
 * to the card and can be retried later.
 */
let translationQueue: Promise<void> = Promise.resolve();
const inFlight = new Map<string, Promise<QuestionTranslationResult>>();

async function requestTranslation(
  questionId: string,
  language: string,
): Promise<QuestionTranslationResult> {
  if (!supabase) {
    return {
      ok: false,
      status: 0,
      error: "Translation service is not configured.",
    };
  }

  let response: Response;
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!token) {
      return { ok: false, status: 401, error: "Please sign in again." };
    }

    response = await fetch("/api/questions/translate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ questionId, language }),
    });
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: error instanceof Error ? error.message : "Network error",
    };
  }

  const data = (await response.json().catch(() => null)) as {
    question?: unknown;
    answer?: unknown;
    language?: unknown;
    error?: unknown;
  } | null;

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error:
        typeof data?.error === "string" && data.error
          ? data.error
          : "Translation failed.",
    };
  }

  if (!data || typeof data.question !== "string" || !data.question.trim()) {
    return { ok: false, status: 502, error: "Translation failed." };
  }

  return {
    ok: true,
    translation: {
      question: data.question,
      answer: typeof data.answer === "string" ? data.answer : null,
      language:
        typeof data.language === "string" && data.language
          ? data.language
          : language,
    },
  };
}

/**
 * Ask the server to translate one saved question and its AI answer.
 *
 * Requests are queued one at a time across all Family corner cards. The server
 * checks Supabase's question_translations table first, so repeated views and
 * language switches reuse the saved translation. Failed results are never
 * cached here or on the server.
 */
export function translateQuestionRemote(
  questionId: string,
  language: string,
): Promise<QuestionTranslationResult> {
  const key = `${questionId}:${language}`;
  const existing = inFlight.get(key);
  if (existing) return existing;

  const task = translationQueue.then(
    () => requestTranslation(questionId, language),
    () => requestTranslation(questionId, language),
  );
  translationQueue = task.then(
    () => undefined,
    () => undefined,
  );
  inFlight.set(key, task);
  void task.finally(() => {
    if (inFlight.get(key) === task) inFlight.delete(key);
  });
  return task;
}
