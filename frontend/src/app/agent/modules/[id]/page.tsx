"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Lock,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  ExternalLink,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import { useAuth } from "@/lib/auth-context";
import { api, ApiError } from "@/lib/api";

type Question = {
  id: string;
  type: "mcq" | "open";
  text: string;
  options: string[] | null;
};

type AnswerRow = { questionId: string; answer: string };
type ResultRow = {
  questionId: string;
  correct: boolean;
  feedback: string;
  expected?: string;
};

type SectionFull = {
  id: string;
  order: number;
  title: string;
  body: string;
  videoUrl: string | null;
  imageUrl: string | null;
  externalLinks: { label: string; url: string }[] | null;
  questions: Question[];
  locked: false;
  completed: boolean;
  progress: {
    status: string;
    attempts: number;
    score: number | null;
    lastAnswers?: AnswerRow[] | null;
    lastResults?: ResultRow[] | null;
  } | null;
};

type SectionLocked = {
  id: string;
  order: number;
  title: string;
  locked: true;
  completed: false;
};

type Section = SectionFull | SectionLocked;

type ModuleResponse = {
  module: {
    id: string;
    title: string;
    productName: string;
    modelName: string;
    category: string;
    description: string;
  };
  sections: Section[];
  currentSectionIndex: number;
  completed: boolean;
};

export default function AgentModulePage() {
  return (
    <Suspense fallback={null}>
      <AgentModulePageInner />
    </Suspense>
  );
}

function AgentModulePageInner() {
  const params = useParams<{ id: string }>();
  const moduleId = params.id;
  const router = useRouter();
  const search = useSearchParams();
  const { user, loading: authLoading } = useAuth();

  const [data, setData] = useState<ModuleResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const requestedIdx = (() => {
    const raw = search.get("s");
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  })();

  // Auth guard
  useEffect(() => {
    if (authLoading) return;
    if (!user || user.role !== "user") router.replace("/login");
  }, [user, authLoading, router]);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setError(null);
      try {
        const { data } = await api.get<ModuleResponse>(
          `/api/user/modules/${moduleId}`,
          { signal },
        );
        setData(data);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : "Failed to load");
      }
    },
    [moduleId],
  );

  useEffect(() => {
    if (!user || user.role !== "user") return;
    const ctrl = new AbortController();
    load(ctrl.signal);
    return () => ctrl.abort();
  }, [user, load]);

  // Active section: ?s= if it's a valid unlocked section, else currentSectionIndex.
  const activeIdx = useMemo(() => {
    if (!data) return 0;
    if (
      requestedIdx !== null &&
      requestedIdx >= 0 &&
      requestedIdx < data.sections.length &&
      !data.sections[requestedIdx].locked
    ) {
      return requestedIdx;
    }
    return data.currentSectionIndex;
  }, [data, requestedIdx]);

  function setActive(idx: number) {
    const sp = new URLSearchParams(search.toString());
    sp.set("s", String(idx));
    router.replace(`/agent/modules/${moduleId}?${sp.toString()}`, {
      scroll: true,
    });
  }

  if (authLoading || !user) return <Splash title="Loading…" body="" />;
  if (error)
    return (
      <Splash title="Couldn't load module" body={error} backHref="/agent" />
    );
  if (!data) return <Splash title="Loading…" body="Fetching the module." />;

  const activeSection = data.sections[activeIdx];
  const completedCount = data.sections.filter((s) => s.completed).length;

  return (
    <section className="mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 sm:py-10">
      {/* Top bar */}
      <div className="mb-6">
        <Link
          href="/agent"
          className="inline-flex items-center gap-1 text-xs font-medium text-mute-400 transition-colors hover:text-mute-50"
        >
          <ArrowLeft size={14} />
          Back to dashboard
        </Link>
      </div>

      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-moto-blue">
            Training module
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-mute-50 sm:text-3xl">
            {data.module.title}
          </h1>
          <p className="mt-1 text-xs text-mute-500">
            {data.module.productName}
            {data.module.category ? ` · ${data.module.category}` : ""}
          </p>
        </div>
        <div className="flex flex-col items-end">
          <span className="text-[11px] uppercase tracking-wider text-mute-500">
            Progress
          </span>
          <span className="mt-0.5 text-sm font-semibold text-mute-50">
            {completedCount} / {data.sections.length}
          </span>
        </div>
      </header>

      {data.completed ? <CompletedBanner /> : null}

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <SectionList
          sections={data.sections}
          activeIdx={activeIdx}
          onSelect={setActive}
        />

        <main className="min-w-0">
          {activeSection.locked ? (
            <LockedNotice />
          ) : (
            <SectionView
              key={activeSection.id}
              moduleId={moduleId}
              section={activeSection}
              hasNext={activeIdx < data.sections.length - 1}
              onPassedAdvance={async () => {
                await load();
                if (activeIdx < data.sections.length - 1) {
                  setActive(activeIdx + 1);
                }
              }}
            />
          )}
        </main>
      </div>
    </section>
  );
}

/* ---------- Section list (sidebar) ---------- */

function SectionList({
  sections,
  activeIdx,
  onSelect,
}: {
  sections: Section[];
  activeIdx: number;
  onSelect: (idx: number) => void;
}) {
  return (
    <aside className="card-surface h-fit rounded-2xl p-3">
      <p className="px-3 pb-2 pt-1 text-[10px] font-semibold uppercase tracking-wider text-mute-500">
        Sections
      </p>
      <ol className="space-y-0.5">
        {sections.map((s, i) => {
          const isActive = i === activeIdx;
          const isCompleted = !s.locked && s.completed;
          const Icon = s.locked
            ? Lock
            : isCompleted
              ? CheckCircle2
              : isActive
                ? Play
                : Play;

          return (
            <li key={s.id}>
              <button
                type="button"
                disabled={s.locked}
                onClick={() => onSelect(i)}
                className={`flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left transition-colors ${
                  s.locked
                    ? "cursor-not-allowed text-mute-600"
                    : isActive
                      ? "bg-white/10 text-mute-50"
                      : "text-mute-300 hover:bg-white/5 hover:text-mute-50"
                }`}
              >
                <span
                  className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full ${
                    s.locked
                      ? "bg-white/5 text-mute-600"
                      : isCompleted
                        ? "bg-emerald-400/20 text-emerald-300"
                        : isActive
                          ? "bg-moto-blue/20 text-moto-blue"
                          : "bg-white/5 text-mute-400"
                  }`}
                >
                  <Icon size={11} />
                </span>
                <span className="line-clamp-2 text-sm leading-snug">
                  {s.title}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

/* ---------- Section content + quiz ---------- */

function SectionView({
  moduleId: _moduleId,
  section,
  hasNext,
  onPassedAdvance,
}: {
  moduleId: string;
  section: SectionFull;
  hasNext: boolean;
  onPassedAdvance: () => Promise<void>;
}) {
  return (
    <article className="space-y-6">
      <div className="card-surface rounded-2xl p-6 sm:p-8">
        <h2 className="text-xl font-semibold tracking-tight text-mute-50 sm:text-2xl">
          {section.title}
        </h2>

        {section.videoUrl ? <VideoEmbed url={section.videoUrl} /> : null}
        {section.imageUrl ? (
          <div className="mt-4 overflow-hidden rounded-xl border border-white/5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={section.imageUrl}
              alt=""
              className="block h-auto max-h-[420px] w-full object-cover"
            />
          </div>
        ) : null}

        <div className="prose-section mt-5 max-w-none text-[15px] leading-relaxed text-mute-200">
          <ReactMarkdown
            components={{
              p: ({ ...props }) => (
                <p className="mb-3 leading-relaxed" {...props} />
              ),
              strong: ({ ...props }) => (
                <strong className="font-semibold text-mute-50" {...props} />
              ),
              ul: ({ ...props }) => (
                <ul className="mb-3 list-disc pl-5 space-y-1" {...props} />
              ),
              ol: ({ ...props }) => (
                <ol className="mb-3 list-decimal pl-5 space-y-1" {...props} />
              ),
              h1: ({ ...props }) => (
                <h1 className="mb-3 mt-4 text-lg font-semibold text-mute-50" {...props} />
              ),
              h2: ({ ...props }) => (
                <h2 className="mb-2 mt-4 text-base font-semibold text-mute-50" {...props} />
              ),
              h3: ({ ...props }) => (
                <h3 className="mb-2 mt-3 text-sm font-semibold text-mute-50" {...props} />
              ),
              code: ({ ...props }) => (
                <code className="rounded bg-white/5 px-1 py-0.5 text-xs" {...props} />
              ),
              blockquote: ({ ...props }) => (
                <blockquote
                  className="my-3 border-l-2 border-moto-blue/40 pl-3 text-mute-300 italic"
                  {...props}
                />
              ),
            }}
          >
            {section.body}
          </ReactMarkdown>
        </div>

        {section.externalLinks && section.externalLinks.length > 0 ? (
          <div className="mt-5">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-mute-500">
              References
            </p>
            <div className="flex flex-wrap gap-2">
              {section.externalLinks.map((l, i) => (
                <a
                  key={i}
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-mute-200 transition-colors hover:border-white/20 hover:bg-white/10 hover:text-mute-50"
                >
                  <ExternalLink size={11} />
                  {l.label}
                </a>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <Quiz
        sectionId={section.id}
        questions={section.questions}
        alreadyPassed={section.completed}
        priorAnswers={section.progress?.lastAnswers ?? null}
        priorResults={section.progress?.lastResults ?? null}
        priorScore={section.progress?.score ?? null}
        hasNext={hasNext}
        onPassed={onPassedAdvance}
      />
    </article>
  );
}

/* ---------- Quiz ---------- */

type AnswerState = Record<string, string>;
type Result = {
  questionId: string;
  correct: boolean;
  feedback: string;
  expected?: string;
};

function answersToState(rows: AnswerRow[] | null | undefined): AnswerState {
  if (!rows) return {};
  return Object.fromEntries(rows.map((r) => [r.questionId, r.answer]));
}

function Quiz({
  sectionId,
  questions,
  alreadyPassed,
  priorAnswers,
  priorResults,
  priorScore,
  hasNext,
  onPassed,
}: {
  sectionId: string;
  questions: Question[];
  alreadyPassed: boolean;
  priorAnswers: AnswerRow[] | null;
  priorResults: ResultRow[] | null;
  priorScore: number | null;
  hasNext: boolean;
  onPassed: () => Promise<void>;
}) {
  // Hydrate from the last submission so the agent can see what they typed
  // and which ones they got right when they revisit a passed section.
  const [answers, setAnswers] = useState<AnswerState>(
    answersToState(priorAnswers),
  );
  const [results, setResults] = useState<Result[] | null>(priorResults);
  const [passed, setPassed] = useState<boolean>(alreadyPassed);
  const [score, setScore] = useState<number | null>(priorScore);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set(qid: string, value: string) {
    setAnswers((a) => ({ ...a, [qid]: value }));
    // Clear previous result for this question when the user edits.
    if (results) {
      setResults(results.map((r) => (r.questionId === qid ? { ...r, feedback: "" } : r)));
    }
  }

  async function submit() {
    const payload = {
      answers: questions
        .map((q) => ({
          questionId: q.id,
          answer: (answers[q.id] ?? "").trim(),
        }))
        .filter((a) => a.answer.length > 0),
    };
    if (payload.answers.length === 0) {
      setError("Please answer at least one question.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const { data } = await api.post<{
        passed: boolean;
        score: number;
        results: Result[];
      }>(`/api/user/sections/${sectionId}/attempt`, payload, {
        timeout: 60_000, // open-Q grading via LLM can take a few seconds per Q
      });
      setResults(data.results);
      setScore(data.score);
      setPassed(data.passed);
      if (data.passed) {
        // Give the operator a beat to read the success state, then advance.
        setTimeout(() => {
          void onPassed();
        }, 1200);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  }

  function tryAgain() {
    setResults(null);
    setError(null);
  }

  if (questions.length === 0) {
    return null;
  }

  return (
    <div className="card-surface rounded-2xl p-6 sm:p-8">
      <header className="mb-5 flex items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-moto-blue">
            Section quiz
          </p>
          <h3 className="mt-1 text-base font-semibold text-mute-50">
            {alreadyPassed
              ? "You've passed this section"
              : `Answer all ${questions.length} questions to unlock the next section`}
          </h3>
        </div>
        {alreadyPassed ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
            <CheckCircle2 size={12} /> Completed
          </span>
        ) : null}
      </header>

      <ol className="space-y-5">
        {questions.map((q, i) => {
          const value = answers[q.id] ?? "";
          const result = results?.find((r) => r.questionId === q.id) ?? null;
          const wasGraded = result !== null && result.feedback.length > 0;

          return (
            <li key={q.id}>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-mute-500">
                Question {i + 1}
              </p>
              <p className="mt-1 text-[15px] font-medium text-mute-50">
                {q.text}
              </p>

              {q.type === "mcq" && q.options ? (
                <div className="mt-3 space-y-1.5">
                  {q.options.map((opt, oi) => {
                    const checked = value === opt;
                    const isThisCorrect =
                      wasGraded && result?.correct && checked;
                    const isThisWrong =
                      wasGraded && !result?.correct && checked;
                    const isExpected =
                      wasGraded && !result?.correct && opt === result?.expected;

                    return (
                      <label
                        key={oi}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 transition-colors ${
                          isThisCorrect
                            ? "border-emerald-400/40 bg-emerald-400/10"
                            : isExpected
                              ? "border-emerald-400/40 bg-emerald-400/10"
                              : isThisWrong
                                ? "border-moto-batwing/40 bg-moto-batwing/10"
                                : checked
                                  ? "border-moto-blue/40 bg-moto-blue/10"
                                  : "border-white/10 bg-white/[0.02] hover:border-white/20"
                        }`}
                      >
                        <input
                          type="radio"
                          name={q.id}
                          checked={checked}
                          onChange={() => set(q.id, opt)}
                          disabled={submitting || (wasGraded && passed)}
                          className="size-4 cursor-pointer accent-moto-blue"
                        />
                        <span className="text-sm text-mute-100">{opt}</span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <textarea
                  value={value}
                  onChange={(e) => set(q.id, e.target.value)}
                  disabled={submitting || (wasGraded && passed)}
                  rows={3}
                  placeholder="Type your answer…"
                  className="mt-3 block w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-mute-50 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40"
                />
              )}

              {wasGraded ? (
                <p
                  className={`mt-2 inline-flex items-start gap-1 rounded-md px-2 py-1 text-[12px] ${
                    result?.correct
                      ? "bg-emerald-400/10 text-emerald-300"
                      : "bg-moto-batwing/10 text-mute-50"
                  }`}
                >
                  {result?.correct ? (
                    <CheckCircle2 size={12} className="mt-0.5 shrink-0" />
                  ) : (
                    <RotateCcw size={12} className="mt-0.5 shrink-0" />
                  )}
                  <span>{result?.feedback}</span>
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>

      {error ? (
        <p className="mt-5 text-xs text-moto-batwing">{error}</p>
      ) : null}

      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-mute-500">
          {results && score !== null
            ? passed
              ? `🎉 Passed with ${score}%`
              : `Scored ${score}% — review the feedback and try again`
            : "Submit when you're ready."}
        </div>
        <div className="flex items-center gap-2">
          {results && !passed ? (
            <button
              type="button"
              onClick={tryAgain}
              className="inline-flex h-10 items-center gap-1 rounded-full border border-white/15 bg-transparent px-4 text-sm font-medium text-mute-200 hover:border-white/25 hover:text-mute-50"
            >
              <RotateCcw size={14} /> Try again
            </button>
          ) : null}
          {!alreadyPassed && !(results && passed) ? (
            <button
              type="button"
              onClick={submit}
              disabled={submitting}
              className="inline-flex h-10 min-w-[140px] items-center justify-center gap-1.5 rounded-full bg-white px-5 text-sm font-semibold text-ink-950 transition-transform hover:scale-[1.01] hover:bg-mute-200 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Grading…
                </>
              ) : results ? (
                "Resubmit"
              ) : (
                "Submit"
              )}
            </button>
          ) : null}
          {(alreadyPassed || (results && passed)) && hasNext ? (
            <span className="inline-flex h-10 items-center gap-1 rounded-full bg-emerald-400/10 px-4 text-sm font-medium text-emerald-300">
              <Sparkles size={14} /> Advancing…
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* ---------- bits ---------- */

function CompletedBanner() {
  return (
    <div className="card-surface mb-6 flex items-center gap-3 rounded-2xl border-emerald-400/20 bg-emerald-400/5 p-5">
      <div className="inline-flex size-10 items-center justify-center rounded-2xl border border-emerald-400/20 bg-emerald-400/10 text-emerald-300">
        <CheckCircle2 size={18} />
      </div>
      <div>
        <h3 className="text-base font-semibold text-mute-50">
          Module complete 🎉
        </h3>
        <p className="text-xs text-mute-400">
          Review any section anytime. The WhatsApp assistant can answer
          follow-up questions about this product.
        </p>
      </div>
    </div>
  );
}

function LockedNotice() {
  return (
    <div className="card-surface flex flex-col items-center rounded-2xl px-6 py-12 text-center">
      <div className="mb-3 inline-flex size-10 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-mute-400">
        <Lock size={18} />
      </div>
      <h3 className="text-base font-semibold text-mute-50">Section locked</h3>
      <p className="mt-1 max-w-sm text-sm text-mute-400">
        Pass the previous section&apos;s quiz to unlock this one.
      </p>
    </div>
  );
}

function VideoEmbed({ url }: { url: string }) {
  const youtubeId = parseYouTubeId(url);
  if (!youtubeId) return null;
  return (
    <div className="mt-5 aspect-video w-full overflow-hidden rounded-xl border border-white/5">
      <iframe
        title="Video"
        src={`https://www.youtube.com/embed/${youtubeId}`}
        className="h-full w-full"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
      />
    </div>
  );
}

function parseYouTubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname === "youtu.be") return u.pathname.slice(1);
    if (u.hostname.endsWith("youtube.com")) {
      const v = u.searchParams.get("v");
      if (v) return v;
      const m = u.pathname.match(/\/embed\/([^/]+)/);
      if (m) return m[1];
    }
  } catch {
    return null;
  }
  return null;
}

function Splash({
  title,
  body,
  backHref,
}: {
  title: string;
  body: string;
  backHref?: string;
}) {
  return (
    <section className="mx-auto w-full max-w-md px-5 py-24 text-center">
      <h1 className="text-xl font-semibold text-mute-50">{title}</h1>
      {body ? <p className="mt-2 text-sm text-mute-400">{body}</p> : null}
      {backHref ? (
        <Link
          href={backHref}
          className="mt-6 inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-5 text-sm font-medium text-mute-50 hover:border-white/25 hover:bg-white/10"
        >
          <ArrowRight size={14} className="rotate-180" />
          Back
        </Link>
      ) : null}
    </section>
  );
}
