"use client";

import { supabase } from "@/lib/supabase";

export type StoryTranslation = {
  text: string;
  language: string;
};

export type StoryTranslationResult =
  | { ok: true; translation: StoryTranslation }
  | { ok: false; status: number; error: string };

/**
 * Community story cards share one queue so stories translate one at a time.
 * Successful results are remembered for this page session; failures are never
 * cached and simply fall back to the original story text.
 */
let storyQueue: Promise<void> = Promise.resolve();
const inFlight = new Map<string, Promise<StoryTranslationResult>>();
const successCache = new Map<string, StoryTranslation>();

async function requestStoryTranslation(
  storyId: string,
  storyText: string,
  language: string,
): Promise<StoryTranslationResult> {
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

    response = await fetch("/api/stories/translate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ storyId, storyText, language }),
    });
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: error instanceof Error ? error.message : "Network error",
    };
  }

  const data = (await response.json().catch(() => null)) as {
    text?: unknown;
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

  if (!data || typeof data.text !== "string" || !data.text.trim()) {
    return { ok: false, status: 502, error: "Translation failed." };
  }

  return {
    ok: true,
    translation: {
      text: data.text,
      language:
        typeof data.language === "string" && data.language
          ? data.language
          : language,
    },
  };
}

/**
 * Ask the server to translate one Community story's text. The server checks
 * Supabase's shared story_translations cache first and only calls Gemini for
 * a cache miss. One request runs at a time, duplicate requests share a job,
 * and failed results are never cached.
 */
export function translateStoryRemote(
  storyId: string,
  storyText: string,
  language: string,
): Promise<StoryTranslationResult> {
  const key = `${storyId}:${language}`;
  const cached = successCache.get(key);
  if (cached) {
    return Promise.resolve({ ok: true, translation: cached });
  }

  const existing = inFlight.get(key);
  if (existing) return existing;

  const task = storyQueue.then(
    () => requestStoryTranslation(storyId, storyText, language),
    () => requestStoryTranslation(storyId, storyText, language),
  );
  storyQueue = task.then(
    () => undefined,
    () => undefined,
  );

  const settled = task.then((result) => {
    if (result.ok) successCache.set(key, result.translation);
    return result;
  });
  inFlight.set(key, settled);
  void settled.then(
    () => {
      if (inFlight.get(key) === settled) inFlight.delete(key);
    },
    () => {
      if (inFlight.get(key) === settled) inFlight.delete(key);
    },
  );
  return settled;
}
