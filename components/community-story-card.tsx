"use client";

import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Button, Card, cx } from "@/components/ui";
import { needsStoryTranslation, normalizeLanguageCode } from "@/lib/languages";
import type { Story } from "@/lib/store";
import {
  translateStoryRemote,
  type StoryTranslation,
} from "@/lib/story-translation";

type RequestState =
  | { key: string; status: "loading" }
  | { key: string; status: "success"; translation: StoryTranslation }
  | { key: string; status: "error" };

function prettyDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function CommunityStoryCard({
  story,
  language,
  didHelp,
  onHelped,
}: {
  story: Story;
  language: string;
  didHelp: boolean;
  onHelped: () => void;
}) {
  const t = useT();
  const targetLang = normalizeLanguageCode(language) || "en";
  const needsTranslation = needsStoryTranslation(story.text, targetLang);
  const requestKey = `${story.id}:${targetLang}`;

  const [requestState, setRequestState] = useState<RequestState>({
    key: "",
    status: "loading",
  });
  const [showOriginal, setShowOriginal] = useState(false);

  useEffect(() => {
    setShowOriginal(false);
    if (!needsTranslation) return;

    let cancelled = false;
    setRequestState({ key: requestKey, status: "loading" });
    translateStoryRemote(story.id, story.text, targetLang)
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
  }, [story.id, story.text, targetLang, needsTranslation, requestKey]);

  const activeState = requestState.key === requestKey ? requestState : null;
  const waiting =
    needsTranslation && (!activeState || activeState.status === "loading");
  const currentTranslation =
    activeState?.status === "success" ? activeState.translation : null;

  const translatedText = currentTranslation?.text ?? "";
  const hasTranslatedText =
    Boolean(translatedText) && translatedText.trim() !== story.text.trim();
  const shownText = waiting
    ? t("Translating…")
    : hasTranslatedText && !showOriginal
      ? translatedText
      : story.text;

  return (
    <Card as="li">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="display text-lg font-bold text-cocoa-800">
          {story.name}
        </p>
        <p className="text-base font-semibold text-cocoa-600">
          {prettyDate(story.createdAt)}
        </p>
      </div>
      <p className="mt-2 text-lg leading-relaxed text-cocoa-700">
        {shownText}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={didHelp}
          onClick={onHelped}
          className={cx(
            "inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-4 py-2 font-bold transition-colors",
            didHelp
              ? "border-forest-500 bg-forest-500/10 text-forest-700"
              : "border-sand-200 bg-white text-cocoa-700 hover:bg-sand-100",
          )}
        >
          <span aria-hidden="true">{didHelp ? "🙏" : "🤝"}</span>
          {didHelp ? t("Thank you for saying so") : t("This helped me")}
        </button>
        {!waiting && hasTranslatedText ? (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 px-4 text-base"
            onClick={() => setShowOriginal((value) => !value)}
          >
            {showOriginal ? t("Show translation") : t("Show original")}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
