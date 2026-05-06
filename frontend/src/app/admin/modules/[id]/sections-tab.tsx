"use client";

import { useMemo, useState } from "react";
import {
  Sparkles,
  Loader2,
  Plus,
  ChevronDown,
  ChevronRight,
  Pencil,
  Trash2,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { ModuleDetail } from "./page";
import { QuestionEditor, type QuestionDraft } from "./question-editor";

type Question = {
  id: string;
  type: string;
  text: string;
  options: string[] | null;
  answer: string;
};

type Section = ModuleDetail["sections"][number] & {
  questions: Question[];
};

type Props = {
  module: ModuleDetail;
  onMutated: () => Promise<void>;
};

export function SectionsTab({ module: m, onMutated }: Props) {
  const sections = m.sections as Section[];
  const processedSources = useMemo(
    () => m.sources.filter((s) => s.status === "processed").length,
    [m.sources],
  );

  return (
    <div className="space-y-5">
      <GeneratePanel
        moduleId={m.id}
        processedSources={processedSources}
        existingSections={sections.length}
        onMutated={onMutated}
      />

      <div className="card-surface rounded-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-white/5 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-mute-50">Sections</h3>
            <p className="mt-0.5 text-xs text-mute-500">
              Each section is shown to the agent in order. They take the quiz
              at the end before unlocking the next.
            </p>
          </div>
          <span className="hidden sm:inline-flex h-7 items-center rounded-full border border-white/10 bg-white/5 px-2.5 text-[11px] font-medium text-mute-300">
            {sections.length} total
          </span>
        </header>

        {sections.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <div className="mb-3 inline-flex size-10 items-center justify-center rounded-2xl border border-white/10 bg-moto-batwing/10 text-moto-batwing">
              <Sparkles size={18} />
            </div>
            <p className="text-sm text-mute-400">
              No sections yet. Click <strong className="text-mute-50">Generate</strong>{" "}
              once you&apos;ve uploaded at least one processed source.
            </p>
          </div>
        ) : (
          <ol className="divide-y divide-white/5">
            {sections.map((s, i) => (
              <SectionItem
                key={s.id}
                section={s}
                index={i + 1}
                onMutated={onMutated}
              />
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

/* ---------- Generate panel ---------- */

function GeneratePanel({
  moduleId,
  processedSources,
  existingSections,
  onMutated,
}: {
  moduleId: string;
  processedSources: number;
  existingSections: number;
  onMutated: () => Promise<void>;
}) {
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const canGenerate = processedSources > 0;

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      // Generation is the one slow endpoint — gpt-4o-mini takes 30-60s for
      // a full 4-7 section / 4-5 question journey. Override the default
      // 15s axios timeout so the browser doesn't cancel mid-flight.
      await api.post(
        `/api/admin/modules/${moduleId}/generate`,
        { instructionText: instruction || undefined },
        { timeout: 120_000 },
      );
      setInstruction("");
      setConfirming(false);
      await onMutated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Generation failed");
    } finally {
      setBusy(false);
    }
  }

  function tryStart() {
    if (existingSections > 0) {
      setConfirming(true);
    } else {
      void generate();
    }
  }

  return (
    <div className="card-surface rounded-2xl p-6">
      <div className="flex items-start gap-4">
        <div className="hidden sm:flex shrink-0 size-10 items-center justify-center rounded-2xl border border-white/10 bg-moto-batwing/10 text-moto-batwing">
          <Sparkles size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-mute-50">
            ✨ Generate sections from your sources
          </h3>
          <p className="mt-0.5 text-xs text-mute-500">
            Reads every processed source, then drafts 3–7 sections with quiz
            questions. Takes 10–20s. You can edit anything afterwards.
          </p>
        </div>
      </div>

      <textarea
        value={instruction}
        onChange={(e) => setInstruction(e.target.value)}
        rows={3}
        placeholder="(Optional) Extra instructions, e.g. 'Focus on Indian retail floor agents. Include angles for handling Samsung Galaxy comparisons.'"
        className="mt-5 block w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-mute-50 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40"
      />

      {!canGenerate ? (
        <div className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-mute-400">
          <AlertTriangle size={12} />
          Add and process at least one source first.
        </div>
      ) : null}

      {error ? (
        <div className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-moto-batwing/30 bg-moto-batwing/10 px-3 py-1.5 text-xs text-mute-50">
          <AlertTriangle size={12} />
          {error}
        </div>
      ) : null}

      {confirming ? (
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-mute-50">
          <span className="mr-auto">
            This will replace the {existingSections} existing section
            {existingSections === 1 ? "" : "s"}. Edits you&apos;ve made will be
            lost.
          </span>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="inline-flex h-9 items-center justify-center rounded-full border border-white/15 bg-transparent px-4 text-xs font-medium text-mute-200 transition-colors hover:border-white/25 hover:text-mute-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={generate}
            disabled={busy}
            className="inline-flex h-9 min-w-[140px] items-center justify-center gap-1 rounded-full bg-white px-4 text-xs font-semibold text-ink-950 transition-transform hover:scale-[1.02] hover:bg-mute-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              "Replace and regenerate"
            )}
          </button>
        </div>
      ) : (
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={tryStart}
            disabled={busy || !canGenerate}
            className="inline-flex h-10 min-w-[180px] items-center justify-center gap-1.5 rounded-full bg-white px-5 text-sm font-semibold text-ink-950 transition-transform hover:scale-[1.02] hover:bg-mute-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                Generating sections…
              </>
            ) : existingSections > 0 ? (
              <>
                <Sparkles size={14} />
                Regenerate sections
              </>
            ) : (
              <>
                <Sparkles size={14} />
                Generate sections
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- Section item ---------- */

function SectionItem({
  section: s,
  index,
  onMutated,
}: {
  section: Section;
  index: number;
  onMutated: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [title, setTitle] = useState(s.title);
  const [body, setBody] = useState(s.body);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setErr(null);
    try {
      await api.patch(`/api/admin/sections/${s.id}`, { title, body });
      await onMutated();
      setEditing(false);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function deleteSection() {
    setDeleting(true);
    try {
      await api.delete(`/api/admin/sections/${s.id}`);
      await onMutated();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Delete failed");
      setDeleting(false);
    }
  }

  return (
    <li className="px-6 py-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 text-left"
      >
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/5 text-xs font-semibold text-mute-300">
          {index}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-mute-50">
            {s.title}
          </div>
          {!open ? (
            <p className="mt-0.5 line-clamp-1 text-xs text-mute-500">
              {(s.body || "").slice(0, 140) || (
                <span className="italic">No content yet.</span>
              )}
            </p>
          ) : null}
        </div>
        <span className="hidden sm:inline rounded-full bg-white/5 px-2 py-0.5 text-[10px] font-medium text-mute-400">
          {s.questions.length} Q{s.questions.length === 1 ? "" : "s"}
        </span>
        <span className="text-mute-500">
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </span>
      </button>

      {open ? (
        <div className="mt-4 space-y-4 border-t border-white/5 pt-4">
          {!editing ? (
            <>
              <article className="prose-section text-sm text-mute-200">
                {s.body.split("\n").map((para, i) =>
                  para.trim() ? (
                    <p key={i} className="mb-2 leading-relaxed">
                      {para}
                    </p>
                  ) : null,
                )}
              </article>
            </>
          ) : (
            <div className="space-y-3">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="block h-10 w-full rounded-lg border border-white/10 bg-white/5 px-3 text-sm font-medium text-mute-50 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40"
              />
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={10}
                className="block w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm leading-relaxed text-mute-100 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40"
                placeholder="Markdown supported."
              />
            </div>
          )}

          {/* Questions */}
          <QuestionsList
            sectionId={s.id}
            questions={s.questions}
            onMutated={onMutated}
          />

          {err ? (
            <div className="rounded-md border border-moto-batwing/30 bg-moto-batwing/10 px-3 py-1.5 text-xs text-mute-50">
              {err}
            </div>
          ) : null}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            {confirmingDelete ? (
              <>
                <span className="mr-auto text-xs text-mute-300">
                  Delete this section permanently?
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  disabled={deleting}
                  className="inline-flex h-9 items-center rounded-full border border-white/15 bg-transparent px-4 text-xs font-medium text-mute-200 hover:border-white/25 hover:text-mute-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={deleteSection}
                  disabled={deleting}
                  className="inline-flex h-9 items-center gap-1 rounded-full bg-moto-batwing px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  {deleting ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <>
                      <Trash2 size={12} /> Delete
                    </>
                  )}
                </button>
              </>
            ) : editing ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setTitle(s.title);
                    setBody(s.body);
                    setErr(null);
                  }}
                  disabled={saving}
                  className="inline-flex h-9 items-center rounded-full border border-white/15 bg-transparent px-4 text-xs font-medium text-mute-200 hover:border-white/25 hover:text-mute-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={save}
                  disabled={saving}
                  className="inline-flex h-9 min-w-[80px] items-center justify-center rounded-full bg-white px-4 text-xs font-semibold text-ink-950 transition-transform hover:scale-[1.02] hover:bg-mute-200 disabled:opacity-50"
                >
                  {saving ? <Loader2 size={12} className="animate-spin" /> : "Save"}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="inline-flex h-9 items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3 text-xs font-medium text-mute-400 hover:border-moto-batwing/40 hover:text-mute-50"
                >
                  <Trash2 size={12} /> Delete
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="inline-flex h-9 items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3 text-xs font-medium text-mute-200 hover:border-white/20 hover:text-mute-50"
                >
                  <Pencil size={12} /> Edit
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </li>
  );
}

/* ---------- Questions list (per section) ---------- */

function QuestionsList({
  sectionId,
  questions,
  onMutated,
}: {
  sectionId: string;
  questions: Question[];
  onMutated: () => Promise<void>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-mute-500">
          Quiz · {questions.length} question
          {questions.length === 1 ? "" : "s"}
        </p>
        {!adding && editingId === null ? (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 text-[11px] font-medium text-mute-200 hover:border-white/20 hover:text-mute-50"
          >
            <Plus size={11} />
            Add question
          </button>
        ) : null}
      </div>

      {questions.length > 0 ? (
        <ul className="space-y-2">
          {questions.map((q) => (
            <li key={q.id}>
              {editingId === q.id ? (
                <QuestionEditor
                  initial={questionToDraft(q)}
                  target={{ kind: "update", questionId: q.id }}
                  onSaved={async () => {
                    setEditingId(null);
                    await onMutated();
                  }}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <QuestionRow
                  question={q}
                  onEdit={() => {
                    setAdding(false);
                    setEditingId(q.id);
                  }}
                  onDeleted={onMutated}
                />
              )}
            </li>
          ))}
        </ul>
      ) : adding ? null : (
        <p className="rounded-lg border border-dashed border-white/10 bg-white/[0.02] px-4 py-6 text-center text-xs text-mute-500">
          No quiz questions yet. Add at least one so the agent has to pass to
          unlock the next section.
        </p>
      )}

      {adding ? (
        <QuestionEditor
          target={{ kind: "create", sectionId }}
          onSaved={async () => {
            setAdding(false);
            await onMutated();
          }}
          onCancel={() => setAdding(false)}
        />
      ) : null}
    </div>
  );
}

function QuestionRow({
  question: q,
  onEdit,
  onDeleted,
}: {
  question: Question;
  onEdit: () => void;
  onDeleted: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function doDelete() {
    setDeleting(true);
    try {
      await api.delete(`/api/admin/questions/${q.id}`);
      await onDeleted();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Delete failed");
      setDeleting(false);
    }
  }

  return (
    <div className="group rounded-lg border border-white/5 bg-white/[0.02] p-3 transition-colors hover:border-white/10">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 inline-flex size-5 items-center justify-center rounded-md bg-white/5 text-[10px] font-bold uppercase text-mute-400">
          {q.type === "mcq" ? "M" : "O"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-mute-50">{q.text}</p>
          {q.type === "mcq" && q.options ? (
            <ul className="mt-2 space-y-1">
              {q.options.map((opt, i) => (
                <li
                  key={i}
                  className={`flex items-center gap-1.5 text-xs ${
                    opt === q.answer ? "text-emerald-300" : "text-mute-400"
                  }`}
                >
                  {opt === q.answer ? (
                    <CheckCircle2 size={11} />
                  ) : (
                    <span className="size-1 rounded-full bg-mute-600" />
                  )}
                  {opt}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-xs text-mute-500">
              <span className="text-mute-400">Expected:</span> {q.answer}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          {!confirming ? (
            <>
              <button
                type="button"
                onClick={onEdit}
                aria-label="Edit question"
                className="inline-flex size-7 items-center justify-center rounded-md text-mute-400 transition-colors hover:bg-white/5 hover:text-mute-50"
              >
                <Pencil size={12} />
              </button>
              <button
                type="button"
                onClick={() => setConfirming(true)}
                aria-label="Delete question"
                className="inline-flex size-7 items-center justify-center rounded-md text-mute-400 transition-colors hover:bg-white/5 hover:text-moto-batwing"
              >
                <Trash2 size={12} />
              </button>
            </>
          ) : null}
        </div>
      </div>

      {confirming ? (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-white/5 pt-3">
          <span className="mr-auto text-xs text-mute-300">Delete this question?</span>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            disabled={deleting}
            className="inline-flex h-7 items-center rounded-full border border-white/15 bg-transparent px-3 text-xs font-medium text-mute-200 hover:border-white/25 hover:text-mute-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={doDelete}
            disabled={deleting}
            className="inline-flex h-7 items-center gap-1 rounded-full bg-moto-batwing px-3 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {deleting ? (
              <Loader2 size={10} className="animate-spin" />
            ) : (
              <>
                <Trash2 size={10} /> Delete
              </>
            )}
          </button>
        </div>
      ) : null}

      {err ? (
        <p className="mt-2 text-[11px] text-moto-batwing">{err}</p>
      ) : null}
    </div>
  );
}

function questionToDraft(q: Question): QuestionDraft {
  return {
    type: q.type === "mcq" ? "mcq" : "open",
    text: q.text,
    options: q.type === "mcq" ? (q.options ?? ["", ""]) : [],
    answer: q.answer,
  };
}
