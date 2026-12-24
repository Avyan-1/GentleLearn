"use client";

import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Button, Card } from "@/components/ui";
import {
  guessLanguageFromText,
  needsNativeScriptTranslation,
  normalizeLanguageCode,
} from "@/lib/languages";
import {
  translateQuestionRemote,
  type QuestionTranslation,
} from "@/lib/question-translation";
import type { Question } from "@/lib/store";

type RequestState =
  | { key: string; status: "loading" }
  | { key: string; status: "success"; translation: QuestionTranslation }
  | { key: string; status: "error" };

export function FamilyQuestionCard({
  question,
  language,
  speakingKey,
  onToggleSpeak,
}: {
  question: Question;
  language: string;
  speakingKey: string | null;
  onToggleSpeak: (key: string, text: string, language: string) => void;
}) {
  const t = useT();
  const targetLang = normalizeLanguageCode(language) || "en";
  const sourceLang =
    normalizeLanguageCode(question.language) ||
    guessLanguageFromText(question.text) ||
    "";
  const needsTranslation =
    Boolean(sourceLang && question.text.trim()) &&
    (sourceLang !== targetLang ||
      needsNativeScriptTranslation(question.text, targetLang) ||
      needsNativeScriptTranslation(question.answer, targetLang));
  const requestKey = `${question.id}:${targetLang}`;

  const [attempt, setAttempt] = useState(0);
  const [requestState, setRequestState] = useState<RequestState>({
    key: "",
    status: "loading",
  });

  useEffect(() => {
    if (!needsTranslation) return;
    let cancelled = false;
    setRequestState({ key: requestKey, status: "loading" });
    translateQuestionRemote(question.id, targetLang)
      .then((result) => {
        if (cancelled) return;
        if (result.ok) {
          setRequestState({
            key: requestKey,
            status: "success",
            translation: result.translation,
          });
        } else {
          setRequestState({ key: requestKey, status: "error" });
        }
      })
      .catch(() => {
        if (cancelled) return;
        setRequestState({ key: requestKey, status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [question.id, targetLang, needsTranslation, requestKey, attempt]);

  const activeState = requestState.key === requestKey ? requestState : null;
  const waiting =
    needsTranslation && (!activeState || activeState.status === "loading");
  const failed = needsTranslation && activeState?.status === "error";
  const currentTranslation =
    activeState?.status === "success" ? activeState.translation : null;

  const shownQuestion = waiting
    ? t("Translating…")
    : currentTranslation?.question ?? question.text;
  const shownAnswer = waiting
    ? t("Translating…")
    : currentTranslation?.answer ?? question.answer ?? "";

  const questionVoiceLang = currentTranslation?.question
    ? targetLang
    : sourceLang || targetLang;
  const answerVoiceLang = currentTranslation?.answer
    ? targetLang
    : sourceLang || targetLang;
  const questionKey = `${question.id}:question`;
  const answerKey = `${question.id}:answer`;

  function retryTranslation() {
    setRequestState({ key: requestKey, status: "loading" });
    setAttempt((count) => count + 1);
  }

  return (
    <Card className="p-5">
      <p className="text-lg text-cocoa-800">{shownQuestion}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <p className="text-base font-semibold text-cocoa-600">
          {t("From {name}", { name: question.learnerName })}
        </p>
        {failed ? (
          <Button
            variant="outline"
            className="min-h-11 px-4 text-base"
            onClick={retryTranslation}
          >
            {t("Try again")}
          </Button>
        ) : null}
        {!waiting && shownQuestion ? (
          <Button
            variant="ghost"
            className="min-h-11 px-3 text-base"
            onClick={() =>
              onToggleSpeak(questionKey, shownQuestion, questionVoiceLang)
            }
          >
            {speakingKey === questionKey ? t("Stop") : t("Read aloud")}
          </Button>
        ) : null}
      </div>

      {question.answer ? (
        <details className="group mt-3 rounded-2xl border-2 border-sand-200">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 font-bold text-cocoa-800 hover:bg-sand-50 [&::-webkit-details-marker]:hidden">
            <span>{t("AI answer")}</span>
            <span
              aria-hidden="true"
              className="text-base transition-transform group-open:rotate-180"
            >
              ▾
            </span>
          </summary>
          <div className="border-t-2 border-sand-100 px-4 py-3">
            <p className="whitespace-pre-wrap text-base leading-relaxed text-cocoa-800">
              {shownAnswer}
            </p>
            {!waiting && shownAnswer ? (
              <Button
                variant="outline"
                className="mt-3 min-h-11 px-4 text-base"
                onClick={() =>
                  onToggleSpeak(answerKey, shownAnswer, answerVoiceLang)
                }
              >
                {speakingKey === answerKey ? t("Stop") : t("Read aloud")}
              </Button>
            ) : null}
          </div>
        </details>
      ) : null}
    </Card>
  );
}
