"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "@/components/app-provider";
import { useT } from "@/components/i18n";
import { Button, Card, LinkButton, PageTitle } from "@/components/ui";
import { needsNativeScriptTranslation } from "@/lib/languages";
import { speak, stopVoice } from "@/lib/speech";

export default function AskPage() {
  const router = useRouter();
  const { ready, phone, activeLearner, learners, questions, askQuestion, language } =
    useApp();
  const t = useT();
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const [answer, setAnswer] = useState("");
  const [originalAnswer, setOriginalAnswer] = useState("");
  const [originalLang, setOriginalLang] = useState("");
  const [loading, setLoading] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [error, setError] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [remaining, setRemaining] = useState(3);
  const [isPaid, setIsPaid] = useState(false);
  const [answerLang, setAnswerLang] = useState("");

  const lang =
    language ||
    (typeof window !== "undefined"
      ? window.localStorage.getItem("gentlelearn.language") || "en"
      : "en");

  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsPaid(window.localStorage.getItem("gentlelearn.is_paid") === "true");
    const learnerId = activeLearner?.id ?? "anon";
    const today = new Date().toISOString().slice(0, 10);
    const key = `gentlelearn_ask_${learnerId}_${today}`;
    const stored = window.localStorage.getItem(key);
    if (stored !== null) {
      const n = parseInt(stored, 10);
      if (!Number.isNaN(n)) setRemaining(Math.max(0, Math.min(3, n)));
    } else {
      setRemaining(3);
    }
  }, [activeLearner?.id]);

  function decrementRemaining() {
    const learnerId = activeLearner?.id ?? "anon";
    const today = new Date().toISOString().slice(0, 10);
    const key = `gentlelearn_ask_${learnerId}_${today}`;
    setRemaining((prev) => {
      const next = Math.max(0, prev - 1);
      try {
        window.localStorage.setItem(key, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  // Auto-translate displayed answer when navbar language changes.
  useEffect(() => {
    if (!originalAnswer) return;
    if (
      originalLang === lang &&
      !needsNativeScriptTranslation(originalAnswer, lang)
    ) {
      setAnswer(originalAnswer);
      setAnswerLang(lang);
      return;
    }
    let cancelled = false;
    setTranslating(true);
    (async () => {
      try {
        const response = await fetch("/api/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            translateText: originalAnswer,
            targetLanguage: lang,
          }),
        });
        const raw = await response.text();
        let data: any = {};
        try {
          data = JSON.parse(raw);
        } catch {
          data = {};
        }
        if (!cancelled && response.ok && data?.answer) {
          setAnswer(String(data.answer));
          setAnswerLang(lang);
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setTranslating(false);
      }
    })();
    return () => {
      cancelled = true;
      setTranslating(false);
    };
  }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (ready && !phone) router.replace("/login");
  }, [ready, phone, router]);

  if (!ready || !phone) {
    return <div className="min-h-[60vh]" aria-busy="true" />;
  }

  const mine = questions.filter(
    (question) => question.learnerId === activeLearner?.id,
  );

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    setSent(true);
    setLoading(true);
    setError("");
    setAnswer("");
    setOriginalAnswer("");
    setOriginalLang("");
    setAnswerLang("");
    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: text.trim(),
          language: lang,
        }),
      });
      const raw = await response.text();
      let data: any = {};
      try {
        data = JSON.parse(raw);
      } catch {
        data = {};
      }
      if (!response.ok) {
        setError(t(String(data?.error || raw || "Request failed")));
        return;
      }
      setAnswer(String(data?.answer ?? ""));
      setOriginalAnswer(String(data?.answer ?? ""));
      setOriginalLang(lang);
      setAnswerLang(lang);
      if (!isPaid) decrementRemaining();
      // Save to Family corner only after a successful AI answer.
      if (activeLearner) {
        try {
          askQuestion(text.trim(), String(data?.answer ?? ""), lang);
        } catch {
          // ignore save errors
        }
      }
      setAnswerLang(lang);
    } catch (err: any) {
      const message = err instanceof Error ? err.message : "";
      const unreachable = /failed to fetch|networkerror|load failed/i.test(message);
      setError(
        t(
          message && !unreachable
            ? message
            : "Could not reach the AI tutor. Please try again.",
        ),
      );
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
    // Strip markdown symbols so TTS reads smoothly.
    const clean = answer
      .replace(/[#*_`~]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) return;
    setSpeaking(true);
    await speak(clean, answerLang || lang, () => setSpeaking(false));
  }

  function askAnother() {
    setText("");
    setAnswer("");
    setError("");
    setSent(false);
  }

  return (
    <div className="mx-auto max-w-2xl px-5 pt-8 pb-16">
      <PageTitle
        title={t("Ask a question")}
        subtitle={t(
          "Ask any question and get an instant, step-by-step answer from your AI tutor. Your question is also saved to the Family corner.",
        )}
      />

      {!activeLearner ? (
        <Card className="mt-8">
          <p className="text-lg text-cocoa-700">
            {learners.length === 0
              ? t("Add a learner in the Family corner first, then come back to ask.")
              : t("Choose who is learning today, then come back to ask.")}
          </p>
          <LinkButton href={learners.length === 0 ? "/family" : "/lessons"} className="mt-5">
            {learners.length === 0
              ? t("Go to the Family corner")
              : t("Choose a name")}
          </LinkButton>
        </Card>
      ) : (
        <>
          <form
            className="mt-8"
            onSubmit={submit}
          >
            <label
              htmlFor="question"
              className="mb-2 block text-lg font-bold text-cocoa-800"
            >
              {t("What would you like to ask, {name}?", {
                name: activeLearner.name,
              })}
            </label>
            <textarea
              id="question"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setSent(false);
                setAnswer("");
                setError("");
              }}
              rows={4}
              placeholder={t(
                "For example: How do I send a photo to my sister?",
              )}
              className="w-full rounded-2xl border-2 border-sand-300 bg-white px-4 py-3 text-lg text-cocoa-800 outline-none placeholder:text-cocoa-500/60 focus:border-forest-500"
            />
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <Button
                type="submit"
                disabled={
                  !text.trim() ||
                  loading ||
                  (!isPaid && remaining <= 0)
                }
                size="lg"
              >
                {loading ? t("Thinking…") : t("Ask the tutor")}
              </Button>
              <span className="text-base font-semibold text-cocoa-600">
                {isPaid
                  ? t("Unlimited questions (paid plan)")
                  : t("{remaining} of 3 free questions left today", {
                      remaining,
                    })}
              </span>
            </div>
          </form>

          {loading ? (
            <p
              role="status"
              className="mt-5 rounded-2xl border-2 border-sand-300 bg-white px-5 py-4 font-semibold text-cocoa-700"
            >
              {t("The tutor is thinking…")}
            </p>
          ) : null}

          {error ? (
            <p
              role="alert"
              className="mt-5 rounded-2xl border-2 border-red-300 bg-red-50 px-5 py-4 font-semibold text-red-700"
            >
              {error}
            </p>
          ) : null}

          {answer ? (
            <div className="mt-5 rounded-2xl border-2 border-forest-500 bg-white px-5 py-4">
              {translating ? (
                <p className="text-base font-semibold text-cocoa-600 mb-2">
                  {t("Translating…")}
                </p>
              ) : null}
              <p className="text-lg leading-relaxed text-cocoa-800 whitespace-pre-wrap">
                {answer}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Button variant="outline" onClick={readAloud}>
                  {speaking ? t("Stop") : t("Read aloud")}
                </Button>
                <Button variant="outline" onClick={askAnother}>
                  {t("Ask another question")}
                </Button>
              </div>
            </div>
          ) : null}

          {sent && !loading && !answer && !error ? (
            <p
              role="status"
              className="mt-5 rounded-2xl border-2 border-forest-500 bg-white px-5 py-4 font-semibold text-forest-700"
            >
              {t("Thank you — your question is saved for your family to read.")}
            </p>
          ) : null}

          <section className="mt-10">
            <h2 className="text-2xl text-cocoa-800">{t("Your questions")}</h2>
            {mine.length === 0 ? (
              <p className="mt-3 text-cocoa-700">
                {t(
                  "Nothing yet. Ask anything — there is no such thing as a silly question here.",
                )}
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {[...mine].reverse().map((question) => (
                  <li key={question.id}>
                    <Card className="p-5">
                      <p className="text-lg text-cocoa-800">{question.text}</p>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
