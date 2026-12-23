"use client";

import { useState } from "react";
import { useApp } from "@/components/app-provider";
import { useT } from "@/components/i18n";
import { Button, Card } from "@/components/ui";
import { speak, stopVoice } from "@/lib/speech";

type Props = {
  lessonTitle?: string;
  lessonContent?: string;
  language?: string;
};

export function AskTutor({ lessonTitle, lessonContent, language }: Props) {
  const { language: appLanguage } = useApp();
  const t = useT();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [speaking, setSpeaking] = useState(false);

  const lang =
    language ||
    appLanguage ||
    (typeof window !== "undefined"
      ? window.localStorage.getItem("gentlelearn.language") || "en"
      : "en");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!question.trim()) return;
    setLoading(true);
    setError("");
    setAnswer("");
    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: question.trim(),
          lessonTitle: lessonTitle ?? "",
          lessonContent: lessonContent ?? "",
          language: lang,
          history: [],
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(
          typeof data?.error === "string" && data.error
            ? t(data.error)
            : t("The AI tutor could not answer right now. Please try again."),
        );
        return;
      }
      setAnswer(String(data?.answer ?? ""));
    } catch {
      setError(t("Could not reach the AI tutor. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  async function readAloud() {
    if (speaking) {
      stopVoice();
      setSpeaking(false);
      return;
    }
    if (!answer) return;
    setSpeaking(true);
    await speak(answer, lang, () => setSpeaking(false));
  }

  return (
    <Card className="mt-6">
      <h2 className="text-xl text-cocoa-800">{t("Ask the tutor")}</h2>
      <p className="mt-1 text-cocoa-700">
        {t("Type your question and the tutor will answer using this lesson.")}
      </p>

      <form onSubmit={submit} className="mt-4 space-y-3">
        <textarea
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          rows={3}
          placeholder={t("For example: How do I send a photo to my sister?")}
          className="w-full rounded-2xl border-2 border-sand-300 bg-white px-4 py-3 text-lg text-cocoa-800 outline-none placeholder:text-cocoa-500/60 focus:border-forest-500"
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={!question.trim() || loading} size="lg">
            {loading ? t("Thinking…") : t("Ask")}
          </Button>
          {loading ? (
            <span className="text-base font-semibold text-cocoa-600">
              {t("The tutor is thinking…")}
            </span>
          ) : null}
        </div>
      </form>

      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-2xl border-2 border-red-300 bg-red-50 px-4 py-3 font-semibold text-red-700"
        >
          {error}
        </p>
      ) : null}

      {answer ? (
        <div className="mt-4 rounded-2xl border-2 border-forest-500 bg-white px-4 py-3">
          <p className="text-lg leading-relaxed text-cocoa-800 whitespace-pre-wrap">
            {answer}
          </p>
          <div className="mt-3">
            <Button variant="outline" onClick={readAloud}>
              {speaking ? t("Stop") : t("Read aloud")}
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
