"use client";

import { supabase } from "@/lib/supabase";

export type QuestionTranslation = {
  question: string;
  answer: string | null;
  language: string;
};

/**
 * Ask the server to translate one saved question and its AI answer.
 *
 * The server checks Supabase's question_translations table first, so repeated
 * views and language switches reuse the saved translation. Any failure returns
 * null and the caller keeps showing the original wording.
 */
export async function translateQuestionRemote(
  questionId: string,
  language: string,
): Promise<QuestionTranslation | null> {
  if (!supabase) return null;
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!token) return null;

    const response = await fetch("/api/questions/translate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ questionId, language }),
    });
    if (!response.ok) return null;

    const data = (await response.json().catch(() => null)) as {
      question?: unknown;
      answer?: unknown;
      language?: unknown;
    } | null;
    if (!data || typeof data.question !== "string" || !data.question.trim()) {
      return null;
    }

    return {
      question: data.question,
      answer: typeof data.answer === "string" ? data.answer : null,
      language:
        typeof data.language === "string" && data.language
          ? data.language
          : language,
    };
  } catch {
    return null;
  }
}
