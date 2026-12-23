"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useApp } from "@/components/app-provider";
import { useT } from "@/components/i18n";
import { GameSummary } from "@/components/game-summary";
import { cx } from "@/components/ui";
import { localizeLesson } from "@/lib/i18n";
import {
  categories,
  freeLessons,
  lessons,
  learningPath,
  nextLesson,
  pathLessons,
  plusLessons,
  quizLesson,
} from "@/lib/lessons";

function StatusPill({
  done,
  next,
  plus,
  locked,
}: {
  done: boolean;
  next?: boolean;
  plus?: boolean;
  locked?: boolean;
}) {
  const t = useT();

  return (
    <span
      className={cx(
        "shrink-0 rounded-full px-3 py-1 text-base font-bold",
        done
          ? "bg-forest-600 text-white"
          : next
            ? "bg-amber-400 text-cocoa-800"
            : locked
              ? "bg-cocoa-200 text-cocoa-700"
              : plus
                ? "bg-sand-200 text-cocoa-700"
                : "bg-sand-100 text-cocoa-700",
      )}
    >
      {done
        ? t("Done")
        : next
          ? t("Next up")
          : locked
            ? t("Locked")
            : plus
              ? t("Plus")
              : t("Start")}
    </span>
  );
}

function Group({
  title,
  subtitle,
  done,
  total,
  open,
  children,
}: {
  title: string;
  subtitle: string;
  done: number;
  total: number;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details
      open={open}
      className="group overflow-hidden rounded-3xl border-2 border-sand-200 bg-white"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 hover:bg-sand-50 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="display block text-xl font-bold text-cocoa-800 sm:text-2xl">
            {title}
          </span>
          <span className="mt-0.5 block text-base font-semibold text-cocoa-600">
            {subtitle}
          </span>
        </span>

        <span className="hidden shrink-0 rounded-full bg-sand-100 px-3 py-1 text-base font-bold text-cocoa-700 sm:inline">
          {done}/{total}
        </span>
        <span
          aria-hidden="true"
          className="shrink-0 text-xl text-cocoa-600 transition-transform group-open:rotate-180"
        >
          ▾
        </span>
      </summary>

      <div className="border-t-2 border-sand-100 px-4 py-3 sm:px-5">{children}</div>
    </details>
  );
}

export default function LessonsPage() {
  const router = useRouter();
  const { ready, phone, activeLearner, progress, language, game } = useApp();
  const t = useT();

  useEffect(() => {
    if (ready && !phone) router.replace("/login");
  }, [ready, phone, router]);

  useEffect(() => {
    if (ready && phone && !activeLearner) router.replace("/learners");
  }, [ready, phone, activeLearner, router]);

  if (!ready || !phone || !activeLearner) {
    return <div className="min-h-[60vh]" aria-busy="true" />;
  }

  const freeDone = freeLessons.filter((lesson) => progress[lesson.slug]).length;
  const percent = Math.round((freeDone / freeLessons.length) * 100);
  const nextUp = nextLesson(progress);
  const quizUnlocked = freeDone >= freeLessons.length;

  return (
    <div className="mx-auto max-w-4xl px-5 pt-6 pb-16">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-base font-extrabold tracking-[0.14em] text-cocoa-600 uppercase">
            {t("Learning today")}
          </p>
          <h1 className="mt-1 text-4xl text-cocoa-800 sm:text-5xl">
            {t("Hi {name}", { name: activeLearner.name })}
          </h1>
          <p className="mt-2 max-w-lg text-lg text-cocoa-700">
            {t("Pick a lesson below. Everything is saved as you go.")}
          </p>
        </div>

        <Link
          href="/learners"
          className="group inline-flex items-center gap-3 rounded-2xl bg-forest-600 px-4 py-3 text-white shadow-md transition-all hover:-translate-y-0.5 hover:bg-forest-700 hover:shadow-lg"
        >
          <span
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-lg"
          >
            ⇄
          </span>
          <span>
            <span className="block text-base font-semibold text-white/85">
              {t("Not you, {name}?", { name: activeLearner.name })}
            </span>
            <span className="display block text-lg font-bold">
              {t("Switch learner")}
            </span>
          </span>
        </Link>
      </div>

      <div className="mt-6 rounded-3xl bg-sand-100 px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-bold text-cocoa-800">
            {t("{done} of {total} free lessons finished", {
              done: freeDone,
              total: freeLessons.length,
            })}
          </p>
          <p className="text-base font-semibold text-cocoa-600">
            {t("{percent}% of the free course", { percent })}
          </p>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-white">
          <div
            className="h-full rounded-full bg-forest-500 transition-all"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      <GameSummary game={game} className="mt-4" />

      <div className="mt-8 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-2xl text-cocoa-800 sm:text-3xl">
          {t("Your learning path")}
        </h2>
        <p className="text-base font-semibold text-cocoa-600">
          {t("A gentle path, one stage at a time.")}
        </p>
      </div>

      <ol className="mt-4 space-y-4">
        {learningPath.map((stage, stageIndex) => {
          const stageLessons = pathLessons(stage);
          const doneCount = stageLessons.filter(
            (lesson) => progress[lesson.slug],
          ).length;
          const stageDone =
            stageLessons.length > 0 && doneCount === stageLessons.length;
          const isCurrent =
            !stageDone &&
            stageLessons.some((lesson) => lesson.slug === nextUp?.slug);
          const isQuizStage = stageIndex === learningPath.length - 1;
          const locked = isQuizStage && !quizUnlocked;

          return (
            <li
              key={stage.title}
              className={cx(
                "rounded-3xl border-2 bg-white px-5 py-5",
                isCurrent ? "border-amber-400" : "border-sand-200",
              )}
            >
              <div className="flex flex-wrap items-center gap-3">
                <span
                  aria-hidden="true"
                  className={cx(
                    "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl",
                    stageDone
                      ? "bg-forest-600 text-white"
                      : isCurrent
                        ? "bg-amber-300"
                        : "bg-sand-100",
                  )}
                >
                  {stageDone ? "✓" : stage.emoji}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="text-base font-extrabold tracking-[0.12em] text-cocoa-600 uppercase">
                    {t("Stage {n} of {total}", {
                      n: stageIndex + 1,
                      total: learningPath.length,
                    })}
                  </p>
                  <h3 className="display text-xl font-bold text-cocoa-800 sm:text-2xl">
                    {t(stage.title)}
                  </h3>
                </div>

                <span className="shrink-0 rounded-full bg-sand-100 px-3 py-1 text-base font-bold text-cocoa-700">
                  {stageDone
                    ? t("Stage finished")
                    : t("{done} of {total} done", {
                        done: doneCount,
                        total: stageLessons.length,
                      })}
                </span>
              </div>

              {locked ? (
                <p className="mt-4 rounded-2xl bg-sand-100 px-4 py-3 text-cocoa-700">
                  {t(
                    "Complete all {n} free lessons to unlock the Safety Quiz.",
                    { n: freeLessons.length },
                  )}
                </p>
              ) : (
                <ul className="mt-4 space-y-2">
                  {stageLessons.map((lesson) => {
                    const done = Boolean(progress[lesson.slug]);
                    const isNext = nextUp?.slug === lesson.slug;
                    const text = localizeLesson(lesson, language);

                    return (
                      <li key={lesson.slug}>
                        <Link
                          href={`/lessons/${lesson.slug}`}
                          className={cx(
                            "flex items-center justify-between gap-3 rounded-2xl px-4 py-3 transition-colors",
                            done
                              ? "bg-forest-500/10 hover:bg-forest-500/15"
                              : isNext
                                ? "bg-amber-100 hover:bg-amber-200/70"
                                : "bg-sand-100 hover:bg-sand-200",
                          )}
                        >
                          <span className="min-w-0">
                            <span className="display block truncate text-lg font-bold text-cocoa-800">
                              {text.title}
                            </span>
                            <span className="block text-base font-semibold text-cocoa-600">
                              {t("about {n} minutes", { n: lesson.minutes })}
                              {lesson.quiz ? t(" · quiz") : ""}
                            </span>
                          </span>
                          <StatusPill
                            done={done}
                            next={isNext && !done}
                            locked={false}
                          />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ol>

      {quizLesson && !quizUnlocked ? (
        <p className="mt-3 text-base font-semibold text-cocoa-600">
          {t("{done} of {total} free lessons finished so far.", {
            done: freeDone,
            total: freeLessons.length,
          })}
        </p>
      ) : null}

      <div className="mt-10 flex items-baseline justify-between gap-3 px-2">
        <h2 className="text-xl text-cocoa-800 sm:text-2xl">
          {t("More lessons with Plus")}
        </h2>
        <span className="text-base font-bold text-cocoa-600">
          {t("{n} extra", { n: plusLessons.length })}
        </span>
      </div>

      <div className="mt-3 space-y-3">
        {categories.map((category) => {
          const items = lessons.filter(
            (lesson) => lesson.plus && lesson.category === category,
          );
          if (items.length === 0) return null;

          return (
            <Group
              key={category}
              title={t(category)}
              subtitle={t("{n} lessons in this group", { n: items.length })}
              done={0}
              total={items.length}
            >
              <ul className="space-y-2">
                {items.map((lesson) => (
                  <li key={lesson.slug}>
                    <Link
                      href="/plans"
                      className="flex items-center justify-between gap-3 rounded-2xl bg-sand-100 px-4 py-3 hover:bg-sand-200"
                    >
                      <span className="display min-w-0 truncate text-lg font-bold text-cocoa-800">
                        {localizeLesson(lesson, language).title}
                      </span>
                      <StatusPill done={false} plus />
                    </Link>
                  </li>
                ))}
              </ul>
            </Group>
          );
        })}
      </div>
    </div>
  );
}
