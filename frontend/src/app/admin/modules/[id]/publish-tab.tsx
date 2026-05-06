"use client";

import { useState } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Send,
  EyeOff,
  Layers,
  FileText,
  HelpCircle,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { ModuleDetail } from "./page";

type Props = {
  module: ModuleDetail;
  onMutated: () => Promise<void>;
};

export function PublishTab({ module: m, onMutated }: Props) {
  const sectionCount = m.sections.length;
  const questionCount = m.sections.reduce(
    (sum, s) => sum + (s.questions?.length ?? 0),
    0,
  );
  const processedSources = m.sources.filter(
    (s) => s.status === "processed",
  ).length;

  const blockingProblems: string[] = [];
  if (sectionCount === 0) blockingProblems.push("No sections yet.");
  if (questionCount === 0)
    blockingProblems.push("No quiz questions yet — agents need a quiz to progress.");
  if (processedSources === 0)
    blockingProblems.push(
      "No processed sources yet — the WhatsApp bot will have nothing to retrieve from.",
    );

  return (
    <div className="space-y-5">
      <StatusCard
        moduleId={m.id}
        published={m.isPublished}
        canPublish={blockingProblems.length === 0}
        onMutated={onMutated}
      />

      {/* Readiness checklist */}
      <div className="card-surface rounded-2xl p-6">
        <h3 className="text-base font-semibold text-mute-50">
          Readiness checklist
        </h3>
        <p className="mt-0.5 text-xs text-mute-500">
          What this module looks like to a sales agent right now.
        </p>

        <ul className="mt-5 space-y-2.5">
          <Check
            ok={sectionCount > 0}
            icon={Layers}
            label={`${sectionCount} section${sectionCount === 1 ? "" : "s"}`}
            sub={
              sectionCount === 0
                ? "Add at least one section in the Sections tab."
                : "Sections are what the agent reads, in order."
            }
          />
          <Check
            ok={questionCount > 0}
            icon={HelpCircle}
            label={`${questionCount} quiz question${
              questionCount === 1 ? "" : "s"
            }`}
            sub={
              questionCount === 0
                ? "Each section needs at least one question to gate progress."
                : "Agents must pass these to unlock the next section."
            }
          />
          <Check
            ok={processedSources > 0}
            icon={FileText}
            label={`${processedSources} processed source${
              processedSources === 1 ? "" : "s"
            }`}
            sub={
              processedSources === 0
                ? "Upload at least one source so the WhatsApp bot has knowledge to retrieve."
                : "Indexed in the bot's knowledge base."
            }
          />
        </ul>
      </div>
    </div>
  );
}

/* ---------- Status card ---------- */

function StatusCard({
  moduleId,
  published,
  canPublish,
  onMutated,
}: {
  moduleId: string;
  published: boolean;
  canPublish: boolean;
  onMutated: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  async function flip(next: boolean) {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/admin/modules/${moduleId}/publish`, {
        isPublished: next,
      });
      await onMutated();
      setConfirming(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  if (published) {
    return (
      <div className="card-surface rounded-2xl p-6">
        <div className="flex items-start gap-4">
          <div className="hidden sm:flex shrink-0 size-10 items-center justify-center rounded-2xl border border-emerald-400/20 bg-emerald-400/10 text-emerald-300">
            <CheckCircle2 size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold text-mute-50">
              This module is published
            </h3>
            <p className="mt-0.5 text-xs text-mute-500">
              Sales agents see it in their dashboard. The WhatsApp bot uses
              its sources to answer questions.
            </p>
          </div>
        </div>

        {error ? (
          <div className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-moto-batwing/30 bg-moto-batwing/10 px-3 py-1.5 text-xs text-mute-50">
            <AlertTriangle size={12} />
            {error}
          </div>
        ) : null}

        {confirming ? (
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-mute-50">
            <span className="mr-auto">
              Unpublish this module? Agents will lose access immediately. The
              bot will keep using its sources.
            </span>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={busy}
              className="inline-flex h-9 items-center rounded-full border border-white/15 bg-transparent px-4 text-xs font-medium text-mute-200 hover:border-white/25 hover:text-mute-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => flip(false)}
              disabled={busy}
              className="inline-flex h-9 min-w-[120px] items-center justify-center gap-1 rounded-full bg-white px-4 text-xs font-semibold text-ink-950 transition-transform hover:scale-[1.02] hover:bg-mute-200 disabled:opacity-50"
            >
              {busy ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <>
                  <EyeOff size={12} /> Unpublish
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-5 text-sm font-medium text-mute-50 transition-colors hover:border-white/25 hover:bg-white/10"
            >
              <EyeOff size={14} />
              Unpublish
            </button>
          </div>
        )}
      </div>
    );
  }

  // Draft state
  return (
    <div className="card-surface rounded-2xl p-6">
      <div className="flex items-start gap-4">
        <div
          className={`hidden sm:flex shrink-0 size-10 items-center justify-center rounded-2xl border ${
            canPublish
              ? "border-moto-blue/30 bg-moto-blue/10 text-moto-blue"
              : "border-amber-400/30 bg-amber-400/10 text-amber-300"
          }`}
        >
          {canPublish ? <Send size={18} /> : <AlertTriangle size={18} />}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-mute-50">
            {canPublish
              ? "Ready to publish"
              : "Module isn't ready to publish yet"}
          </h3>
          <p className="mt-0.5 text-xs text-mute-500">
            {canPublish
              ? "Agents will see this on their dashboard the moment you publish."
              : "Fix the items in the readiness checklist below, then publish."}
          </p>
        </div>
      </div>

      {error ? (
        <div className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-moto-batwing/30 bg-moto-batwing/10 px-3 py-1.5 text-xs text-mute-50">
          <AlertTriangle size={12} />
          {error}
        </div>
      ) : null}

      <div className="mt-5 flex justify-end">
        <button
          type="button"
          onClick={() => flip(true)}
          disabled={busy || !canPublish}
          className="inline-flex h-10 min-w-[160px] items-center justify-center gap-1.5 rounded-full bg-white px-5 text-sm font-semibold text-ink-950 transition-transform hover:scale-[1.02] hover:bg-mute-200 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <>
              <Send size={14} />
              Publish module
            </>
          )}
        </button>
      </div>
    </div>
  );
}

/* ---------- Check row ---------- */

function Check({
  ok,
  icon: Icon,
  label,
  sub,
}: {
  ok: boolean;
  icon: typeof Layers;
  label: string;
  sub: string;
}) {
  return (
    <li className="flex items-start gap-3 rounded-lg border border-white/5 bg-white/[0.02] p-3">
      <div
        className={`shrink-0 inline-flex size-7 items-center justify-center rounded-md ${
          ok
            ? "bg-emerald-400/10 text-emerald-300"
            : "bg-amber-400/10 text-amber-300"
        }`}
      >
        {ok ? <CheckCircle2 size={14} /> : <Icon size={14} />}
      </div>
      <div>
        <div className="text-sm font-medium text-mute-50">{label}</div>
        <p className="text-xs text-mute-500">{sub}</p>
      </div>
    </li>
  );
}
