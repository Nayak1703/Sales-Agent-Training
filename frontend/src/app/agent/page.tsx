"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  BookOpen,
  ArrowRight,
  CheckCircle2,
  Loader2,
  MessageCircle,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { api, ApiError } from "@/lib/api";

type AgentModule = {
  id: string;
  title: string;
  productName: string;
  modelName: string;
  category: string;
  description: string;
  totalSections: number;
  completedSections: number;
  status: "not_started" | "in_progress" | "completed";
};

export default function AgentDashboard() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [items, setItems] = useState<AgentModule[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user || user.role !== "user") {
      router.replace("/login");
    }
  }, [user, authLoading, router]);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const { data } = await api.get<{ items: AgentModule[] }>(
        "/api/user/me/modules",
        { signal },
      );
      setItems(data.items);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof ApiError ? err.message : "Failed to load");
    }
  }, []);

  useEffect(() => {
    if (!user || user.role !== "user") return;
    const ctrl = new AbortController();
    load(ctrl.signal);
    return () => ctrl.abort();
  }, [user, load]);

  if (authLoading || !user) {
    return <Splash title="Loading…" body="Verifying your session." />;
  }

  return (
    <section className="mx-auto w-full max-w-5xl px-5 py-8 sm:px-8 sm:py-12">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-3 sm:mb-10">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-moto-blue">
            Sales Agent
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-mute-50 sm:text-3xl">
            Your training modules
          </h1>
          <p className="mt-1.5 max-w-xl text-sm text-mute-400">
            Read each section, take the quiz to unlock the next. Every module is
            built from real Motorola product material.
          </p>
        </div>
        <PingMeButton />
      </header>

      {error ? (
        <div className="card-surface rounded-2xl px-4 py-12 text-center text-sm text-moto-batwing">
          {error}
        </div>
      ) : items === null ? (
        <div className="card-surface rounded-2xl px-4 py-12 text-center text-sm text-mute-400">
          <Loader2 size={16} className="inline animate-spin" /> Loading…
        </div>
      ) : items.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {items.map((m) => (
            <ModuleCard key={m.id} module={m} />
          ))}
        </div>
      )}
    </section>
  );
}

/* ---------- bits ---------- */

/**
 * "Ping me on WhatsApp" — opens the Meta 24-hour conversation window so
 * the agent can ask the bot product questions during a customer interaction.
 * Calls POST /api/user/me/whatsapp/ping which dispatches the approved
 * `motorola_ping` template to the user's stored phone.
 *
 * If the backend has no Meta creds (dev), it console-fallback-logs and
 * returns dispatched=false. We surface that to the operator clearly.
 */
function PingMeButton() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<
    | { kind: "idle" }
    | { kind: "sent"; dispatched: boolean }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  async function ping() {
    setBusy(true);
    setStatus({ kind: "idle" });
    try {
      const { data } = await api.post<{ ok: boolean; dispatched: boolean }>(
        "/api/user/me/whatsapp/ping",
      );
      setStatus({ kind: "sent", dispatched: Boolean(data.dispatched) });
    } catch (err) {
      setStatus({
        kind: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Could not send the WhatsApp ping",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        onClick={ping}
        disabled={busy}
        className="inline-flex h-10 items-center gap-2 rounded-full bg-emerald-400 px-5 text-sm font-semibold text-emerald-950 transition-transform hover:scale-[1.02] hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? (
          <Loader2 size={14} className="animate-spin" />
        ) : (
          <MessageCircle size={14} />
        )}
        Ping me on WhatsApp
      </button>
      {status.kind === "sent" ? (
        <p className="text-[11px] text-emerald-300">
          {status.dispatched
            ? "✓ Sent — open WhatsApp to chat with the bot."
            : "✓ Logged in dev mode — Meta credentials not configured yet."}
        </p>
      ) : null}
      {status.kind === "error" ? (
        <p className="text-[11px] text-moto-batwing">{status.message}</p>
      ) : null}
    </div>
  );
}

function ModuleCard({ module: m }: { module: AgentModule }) {
  const pct =
    m.totalSections > 0
      ? Math.round((m.completedSections / m.totalSections) * 100)
      : 0;

  const hueA = hash(m.id) % 360;
  const hueB = (hueA + 60) % 360;
  const isComplete = m.status === "completed";

  return (
    <Link
      href={`/agent/modules/${m.id}`}
      className="card-surface group relative flex flex-col overflow-hidden rounded-2xl"
    >
      <div
        aria-hidden
        className="relative h-28 w-full overflow-hidden border-b border-white/5"
        style={{
          background: `linear-gradient(135deg, hsl(${hueA} 60% 18%), hsl(${hueB} 50% 10%))`,
        }}
      >
        <div className="absolute inset-0 bg-dotgrid opacity-50" />
        <BookOpen
          size={26}
          className="absolute right-4 top-4 text-white/30 transition-transform group-hover:scale-110"
        />
        {isComplete ? (
          <div className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full bg-emerald-400/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-950">
            <CheckCircle2 size={12} />
            Done
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-5">
        <h3 className="line-clamp-2 text-base font-semibold leading-snug text-mute-50">
          {m.title}
        </h3>
        <p className="text-xs text-mute-500">
          {m.productName}
          {m.category ? ` · ${m.category}` : ""}
        </p>
        {m.description ? (
          <p className="line-clamp-2 text-sm text-mute-400">{m.description}</p>
        ) : null}

        <div className="mt-auto pt-4">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-mute-500">
            <span>
              {m.completedSections}/{m.totalSections} sections
            </span>
            <span className="font-semibold text-mute-300">{pct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/5">
            <div
              className={`h-full transition-all ${
                isComplete ? "bg-emerald-400" : "bg-moto-blue"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="mt-4 flex items-center justify-between text-xs">
            <span className="text-mute-400">
              {m.status === "not_started"
                ? "Start training"
                : isComplete
                  ? "Review module"
                  : "Continue"}
            </span>
            <ArrowRight
              size={14}
              className="text-mute-400 transition-transform group-hover:translate-x-0.5 group-hover:text-mute-50"
            />
          </div>
        </div>
      </div>
    </Link>
  );
}

function EmptyState() {
  return (
    <div className="card-surface flex flex-col items-center rounded-2xl px-6 py-16 text-center">
      <div className="mb-4 inline-flex size-12 items-center justify-center rounded-2xl border border-white/10 bg-moto-blue/10 text-moto-blue">
        <BookOpen size={22} />
      </div>
      <h2 className="text-base font-semibold text-mute-50">
        No modules assigned yet
      </h2>
      <p className="mt-1.5 max-w-sm text-sm text-mute-400">
        Once your admin publishes a training module, it&apos;ll show up here.
        Check back in a bit.
      </p>
    </div>
  );
}

function Splash({ title, body }: { title: string; body: string }) {
  return (
    <section className="mx-auto w-full max-w-md px-5 py-24 text-center">
      <h1 className="text-xl font-semibold text-mute-50">{title}</h1>
      <p className="mt-2 text-sm text-mute-400">{body}</p>
    </section>
  );
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
