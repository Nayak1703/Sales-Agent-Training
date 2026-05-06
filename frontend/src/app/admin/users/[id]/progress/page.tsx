"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Loader2,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  XCircle,
  CircleDot,
  BookOpen,
} from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { api, ApiError } from "@/lib/api";

type AnswerRow = { questionId: string; answer: string };
type ResultRow = {
  questionId: string;
  correct: boolean;
  feedback: string;
  expected?: string;
};

type Question = {
  id: string;
  type: string;
  text: string;
  options: string[] | null;
  answer: string; // canonical answer (admin sees this for context)
};

type SectionWithProgress = {
  id: string;
  order: number;
  title: string;
  questions: Question[];
  progress: {
    status: string;
    score: number | null;
    attempts: number;
    lastAttempt: string;
    lastAnswers: AnswerRow[] | null;
    lastResults: ResultRow[] | null;
  } | null;
};

type ModuleWithProgress = {
  id: string;
  title: string;
  productName: string;
  modelName: string;
  category: string;
  sections: SectionWithProgress[];
  completedSections: number;
  totalSections: number;
  completed: boolean;
};

type ProgressResponse = {
  user: {
    id: string;
    name: string;
    email: string;
    phone: string;
    city: string;
    state: string;
    storeId: string;
    status: string;
  };
  modules: ModuleWithProgress[];
};

export default function UserProgressPage() {
  const params = useParams<{ id: string }>();
  const userId = params.id;

  const [data, setData] = useState<ProgressResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setError(null);
      try {
        const { data } = await api.get<ProgressResponse>(
          `/api/admin/users/${userId}/progress`,
          { signal },
        );
        setData(data);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : "Failed to load");
      }
    },
    [userId],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    load(ctrl.signal);
    return () => ctrl.abort();
  }, [load]);

  if (error) {
    return (
      <AdminShell>
        <CenterMessage title="Couldn't load progress" body={error} />
      </AdminShell>
    );
  }
  if (!data) {
    return (
      <AdminShell>
        <CenterMessage title="Loading…" body="Fetching progress." />
      </AdminShell>
    );
  }

  return (
    <AdminShell>
      {/* Breadcrumb */}
      <div className="mb-5">
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-1 text-xs font-medium text-mute-400 transition-colors hover:text-mute-50"
        >
          <ArrowLeft size={14} />
          Back to users
        </Link>
      </div>

      {/* User header */}
      <header className="mb-7">
        <p className="text-xs font-medium uppercase tracking-wide text-moto-batwing">
          Admin / Users / Progress
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-mute-50 sm:text-3xl">
          {data.user.name}
        </h1>
        <p className="mt-1 text-xs text-mute-500">
          {data.user.email} · {data.user.phone} · Store {data.user.storeId} ·{" "}
          {data.user.city}, {data.user.state}
        </p>
      </header>

      {data.modules.length === 0 ? (
        <CenterMessage
          title="No published modules yet"
          body="Once admin publishes a module, agents' progress will appear here."
        />
      ) : (
        <div className="space-y-5">
          {data.modules.map((m) => (
            <ModuleProgressCard key={m.id} module={m} />
          ))}
        </div>
      )}
    </AdminShell>
  );
}

/* ---------- Module card ---------- */

function ModuleProgressCard({ module: m }: { module: ModuleWithProgress }) {
  const [open, setOpen] = useState(true);
  const pct =
    m.totalSections > 0
      ? Math.round((m.completedSections / m.totalSections) * 100)
      : 0;

  return (
    <div className="card-surface rounded-2xl">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 px-6 py-4 text-left"
      >
        <div className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-moto-batwing/10 text-moto-batwing">
          <BookOpen size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold text-mute-50">
            {m.title}
          </h2>
          <p className="text-xs text-mute-500">
            {m.productName}
            {m.category ? ` · ${m.category}` : ""}
          </p>
        </div>
        <div className="hidden sm:block w-32">
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span className="text-mute-500">
              {m.completedSections}/{m.totalSections}
            </span>
            <span
              className={`font-semibold ${
                m.completed ? "text-emerald-300" : "text-mute-300"
              }`}
            >
              {pct}%
            </span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/5">
            <div
              className={`h-full transition-all ${
                m.completed ? "bg-emerald-400" : "bg-moto-blue"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
        <span className="text-mute-500">
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </span>
      </button>

      {open ? (
        <ol className="divide-y divide-white/5 border-t border-white/5">
          {m.sections.map((s, i) => (
            <SectionProgressRow key={s.id} section={s} index={i + 1} />
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/* ---------- Section row ---------- */

function SectionProgressRow({
  section: s,
  index,
}: {
  section: SectionWithProgress;
  index: number;
}) {
  const [open, setOpen] = useState(false);
  const status = s.progress?.status ?? "not_attempted";
  const Icon =
    status === "passed"
      ? CheckCircle2
      : status === "failed"
        ? XCircle
        : CircleDot;
  const accent =
    status === "passed"
      ? "text-emerald-300 bg-emerald-400/10"
      : status === "failed"
        ? "text-moto-batwing bg-moto-batwing/10"
        : "text-mute-500 bg-white/5";

  const hasAttempt = s.progress !== null;

  return (
    <li className="px-6 py-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={!hasAttempt}
        className="flex w-full items-center gap-3 text-left disabled:cursor-default"
      >
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/5 text-xs font-semibold text-mute-300">
          {index}
        </span>
        <span
          className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full ${accent}`}
        >
          <Icon size={14} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-mute-50">
            {s.title}
          </div>
          {s.progress ? (
            <div className="text-[11px] text-mute-500">
              {s.progress.status === "passed"
                ? "Passed"
                : s.progress.status === "failed"
                  ? "Last attempt failed"
                  : "In progress"}{" "}
              · score {s.progress.score ?? 0}% · {s.progress.attempts}{" "}
              attempt{s.progress.attempts === 1 ? "" : "s"} · last{" "}
              {timeAgo(s.progress.lastAttempt)}
            </div>
          ) : (
            <div className="text-[11px] text-mute-500">Not attempted yet</div>
          )}
        </div>
        {hasAttempt ? (
          <span className="text-mute-500">
            {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </span>
        ) : null}
      </button>

      {open && hasAttempt ? (
        <div className="mt-4 space-y-3 border-t border-white/5 pt-4">
          {s.questions.map((q, qi) => {
            const submitted = s.progress?.lastAnswers?.find(
              (a) => a.questionId === q.id,
            )?.answer;
            const result = s.progress?.lastResults?.find(
              (r) => r.questionId === q.id,
            );
            return (
              <QuestionAttempt
                key={q.id}
                index={qi + 1}
                question={q}
                submitted={submitted}
                result={result}
              />
            );
          })}
        </div>
      ) : null}
    </li>
  );
}

/* ---------- Question attempt ---------- */

function QuestionAttempt({
  index,
  question: q,
  submitted,
  result,
}: {
  index: number;
  question: Question;
  submitted: string | undefined;
  result: ResultRow | undefined;
}) {
  const isCorrect = result?.correct ?? null;
  const accent =
    isCorrect === true
      ? "border-emerald-400/30 bg-emerald-400/5"
      : isCorrect === false
        ? "border-moto-batwing/30 bg-moto-batwing/5"
        : "border-white/10 bg-white/[0.02]";

  return (
    <div className={`rounded-lg border p-3 ${accent}`}>
      <div className="flex items-start gap-2">
        <span className="mt-0.5 inline-flex size-5 items-center justify-center rounded-md bg-white/5 text-[10px] font-bold uppercase text-mute-400">
          {q.type === "mcq" ? "M" : "O"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-mute-500">
            Q{index}
          </p>
          <p className="mt-0.5 text-sm text-mute-50">{q.text}</p>

          {q.type === "mcq" && q.options ? (
            <ul className="mt-2 space-y-1">
              {q.options.map((opt, i) => {
                const wasChosen = submitted === opt;
                const isCanonical = opt === q.answer;
                let cls =
                  "text-mute-400 before:bg-mute-600";
                if (wasChosen && isCanonical) {
                  cls = "text-emerald-300 before:bg-emerald-400";
                } else if (wasChosen && !isCanonical) {
                  cls = "text-moto-batwing before:bg-moto-batwing";
                } else if (isCanonical) {
                  cls = "text-emerald-300/70 before:bg-emerald-400/40";
                }
                return (
                  <li
                    key={i}
                    className={`flex items-center gap-2 text-xs before:size-1.5 before:rounded-full ${cls}`}
                  >
                    <span>{opt}</span>
                    {wasChosen ? (
                      <span className="text-[10px] uppercase tracking-wider opacity-80">
                        chose
                      </span>
                    ) : null}
                    {isCanonical && !wasChosen ? (
                      <span className="text-[10px] uppercase tracking-wider opacity-80">
                        correct
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="mt-2 space-y-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-mute-500">
                  Their answer
                </p>
                <p className="mt-0.5 whitespace-pre-wrap text-sm text-mute-200">
                  {submitted || (
                    <span className="italic text-mute-500">No answer.</span>
                  )}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-mute-500">
                  Expected
                </p>
                <p className="mt-0.5 text-sm text-mute-400">{q.answer}</p>
              </div>
            </div>
          )}

          {result?.feedback ? (
            <p
              className={`mt-2 inline-flex items-start gap-1 rounded-md px-2 py-1 text-[12px] ${
                result.correct
                  ? "bg-emerald-400/10 text-emerald-300"
                  : "bg-moto-batwing/10 text-mute-50"
              }`}
            >
              {result.correct ? (
                <CheckCircle2 size={11} className="mt-0.5 shrink-0" />
              ) : (
                <XCircle size={11} className="mt-0.5 shrink-0" />
              )}
              <span>{result.feedback}</span>
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* ---------- Helpers ---------- */

function CenterMessage({ title, body }: { title: string; body: string }) {
  return (
    <section className="mx-auto w-full max-w-md px-5 py-24 text-center">
      <h1 className="text-xl font-semibold text-mute-50">{title}</h1>
      <p className="mt-2 text-sm text-mute-400">
        <Loader2 size={14} className="mr-1 inline animate-spin opacity-60" />
        {body}
      </p>
    </section>
  );
}

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return "just now";
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return `${Math.floor(ms / 86_400_000)}d ago`;
}
