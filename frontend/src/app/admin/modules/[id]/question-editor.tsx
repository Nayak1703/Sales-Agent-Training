"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2, Loader2, GripVertical } from "lucide-react";
import { api, ApiError } from "@/lib/api";

export type QuestionDraft = {
  type: "mcq" | "open";
  text: string;
  options: string[];
  answer: string;
};

type SaveTarget =
  | { kind: "create"; sectionId: string }
  | { kind: "update"; questionId: string };

type Props = {
  initial?: QuestionDraft;
  target: SaveTarget;
  onSaved: () => Promise<void>;
  onCancel: () => void;
};

const blank = (): QuestionDraft => ({
  type: "mcq",
  text: "",
  options: ["", "", "", ""],
  answer: "",
});

export function QuestionEditor({ initial, target, onSaved, onCancel }: Props) {
  const [draft, setDraft] = useState<QuestionDraft>(initial ?? blank());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  // Reset draft when initial changes (e.g. switching between questions).
  useEffect(() => {
    if (initial) setDraft(initial);
  }, [initial]);

  function setOption(idx: number, value: string) {
    setDraft((d) => {
      const opts = [...d.options];
      const oldValue = opts[idx];
      opts[idx] = value;
      // If this option WAS the marked answer, follow the rename.
      const answer = d.answer === oldValue ? value : d.answer;
      return { ...d, options: opts, answer };
    });
  }

  function addOption() {
    if (draft.options.length >= 8) return;
    setDraft((d) => ({ ...d, options: [...d.options, ""] }));
  }

  function removeOption(idx: number) {
    if (draft.options.length <= 2) return;
    setDraft((d) => {
      const removed = d.options[idx];
      const opts = d.options.filter((_, i) => i !== idx);
      return {
        ...d,
        options: opts,
        answer: d.answer === removed ? "" : d.answer,
      };
    });
  }

  function moveOption(from: number, to: number) {
    if (to < 0 || to >= draft.options.length) return;
    setDraft((d) => {
      const opts = [...d.options];
      const [moved] = opts.splice(from, 1);
      opts.splice(to, 0, moved);
      return { ...d, options: opts };
    });
  }

  function setType(type: "mcq" | "open") {
    setDraft((d) => {
      if (type === "mcq" && d.options.length < 2) {
        return { ...d, type, options: ["", "", "", ""], answer: "" };
      }
      return { ...d, type, answer: type === "open" ? d.answer : d.answer };
    });
  }

  function validate(): string | null {
    if (draft.text.trim().length < 2) return "Question text is too short.";
    if (draft.type === "mcq") {
      const trimmed = draft.options.map((o) => o.trim()).filter(Boolean);
      if (trimmed.length < 2) return "MCQ needs at least 2 options.";
      if (trimmed.length > 8) return "MCQ supports at most 8 options.";
      if (!draft.answer.trim()) return "Mark the correct option.";
      if (!trimmed.includes(draft.answer.trim())) {
        return "Marked answer no longer matches any option.";
      }
    } else {
      if (draft.answer.trim().length < 1)
        return "Provide an expected answer.";
    }
    return null;
  }

  async function save() {
    const v = validate();
    if (v) {
      setError(v);
      return;
    }

    // Clean up empty options before sending.
    const payload: QuestionDraft = {
      ...draft,
      options:
        draft.type === "mcq"
          ? draft.options.map((o) => o.trim()).filter(Boolean)
          : [],
    };

    setSaving(true);
    setError(null);
    setFieldErrors({});
    try {
      if (target.kind === "create") {
        await api.post(
          `/api/admin/sections/${target.sectionId}/questions`,
          payload,
        );
      } else {
        await api.patch(`/api/admin/questions/${target.questionId}`, payload);
      }
      await onSaved();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VALIDATION_ERROR" && err.details) {
          setFieldErrors(err.details as Record<string, string[]>);
        }
        setError(err.message);
      } else {
        setError("Save failed");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-lg border border-moto-blue/20 bg-moto-blue/5 p-4">
      {/* Type toggle */}
      <div className="mb-4 inline-flex rounded-full border border-white/10 bg-white/5 p-1 text-[11px]">
        <TypePill
          active={draft.type === "mcq"}
          onClick={() => setType("mcq")}
        >
          Multiple choice
        </TypePill>
        <TypePill
          active={draft.type === "open"}
          onClick={() => setType("open")}
        >
          Open answer
        </TypePill>
      </div>

      {/* Question text */}
      <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-mute-400">
        Question
      </label>
      <textarea
        value={draft.text}
        onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))}
        rows={2}
        placeholder="What is the question you want the agent to answer?"
        className="block w-full rounded-md border border-white/10 bg-ink-900 px-3 py-2 text-sm text-mute-50 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40"
      />
      {fieldErrors.text ? (
        <p className="mt-1 text-[11px] text-moto-batwing">
          {fieldErrors.text[0]}
        </p>
      ) : null}

      {/* MCQ options OR open expected answer */}
      {draft.type === "mcq" ? (
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-[10px] font-semibold uppercase tracking-wider text-mute-400">
              Options ({draft.options.length})
            </label>
            <span className="text-[10px] text-mute-500">
              Tap the radio to mark the correct one
            </span>
          </div>
          <ul className="space-y-1.5">
            {draft.options.map((opt, idx) => {
              const trimmed = opt.trim();
              const isAnswer =
                trimmed.length > 0 && draft.answer.trim() === trimmed;
              return (
                <li key={idx} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => moveOption(idx, idx - 1)}
                    disabled={idx === 0}
                    aria-label="Move up"
                    className="text-mute-500 hover:text-mute-200 disabled:opacity-30"
                  >
                    <GripVertical size={14} />
                  </button>
                  <input
                    type="radio"
                    name="correctOption"
                    checked={isAnswer}
                    onChange={() => {
                      const t = opt.trim();
                      if (t) setDraft((d) => ({ ...d, answer: t }));
                    }}
                    aria-label="Mark as correct answer"
                    className="size-4 cursor-pointer accent-emerald-400"
                  />
                  <input
                    value={opt}
                    onChange={(e) => setOption(idx, e.target.value)}
                    placeholder={`Option ${idx + 1}`}
                    className={`block h-9 flex-1 rounded-md border bg-ink-900 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-moto-blue/40 ${
                      isAnswer
                        ? "border-emerald-400/40 text-emerald-200"
                        : "border-white/10 text-mute-100 focus:border-moto-blue"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => removeOption(idx)}
                    disabled={draft.options.length <= 2}
                    aria-label="Remove option"
                    className="inline-flex size-7 items-center justify-center rounded-md text-mute-500 transition-colors hover:bg-white/5 hover:text-moto-batwing disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    <Trash2 size={13} />
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={addOption}
            disabled={draft.options.length >= 8}
            className="mt-2 inline-flex items-center gap-1 text-xs text-mute-300 transition-colors hover:text-mute-50 disabled:opacity-40"
          >
            <Plus size={12} />
            Add option
          </button>
        </div>
      ) : (
        <div className="mt-4">
          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-mute-400">
            Expected answer
          </label>
          <textarea
            value={draft.answer}
            onChange={(e) =>
              setDraft((d) => ({ ...d, answer: e.target.value }))
            }
            rows={3}
            placeholder="Model answer used to grade trainee responses with an LLM."
            className="block w-full rounded-md border border-white/10 bg-ink-900 px-3 py-2 text-sm text-mute-100 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40"
          />
        </div>
      )}

      {error ? (
        <p className="mt-3 text-[11px] text-moto-batwing">{error}</p>
      ) : null}

      <div className="mt-4 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="inline-flex h-8 items-center rounded-full border border-white/15 bg-transparent px-3 text-xs font-medium text-mute-200 hover:border-white/25 hover:text-mute-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="inline-flex h-8 min-w-[80px] items-center justify-center rounded-full bg-white px-3 text-xs font-semibold text-ink-950 transition-transform hover:scale-[1.02] hover:bg-mute-200 disabled:opacity-50"
        >
          {saving ? (
            <Loader2 size={12} className="animate-spin" />
          ) : target.kind === "create" ? (
            "Add question"
          ) : (
            "Save"
          )}
        </button>
      </div>
    </div>
  );
}

function TypePill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-7 rounded-full px-3 font-medium transition-colors ${
        active ? "bg-white text-ink-950" : "text-mute-400 hover:text-mute-50"
      }`}
    >
      {children}
    </button>
  );
}
