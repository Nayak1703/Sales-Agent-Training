"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Search,
  Loader2,
  ChevronLeft,
  ChevronRight,
  BookOpen,
} from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { api, ApiError } from "@/lib/api";

type TrainingModule = {
  id: string;
  title: string;
  productName: string;
  modelName: string;
  category: string;
  description: string;
  isPublished: boolean;
  createdAt: string;
  _count: {
    sections: number;
    sources: number;
  };
};

type ListResponse = {
  items: TrainingModule[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

type StatusFilter = "all" | "published" | "draft";

const PAGE_SIZE = 12;

export default function ModulesPage() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQ, status]);

  const fetchList = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const { data } = await api.get<ListResponse>("/api/admin/modules", {
          params: {
            q: debouncedQ || undefined,
            status,
            page,
            pageSize: PAGE_SIZE,
          },
          signal,
        });
        setData(data);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : "Failed to load");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [debouncedQ, status, page],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    fetchList(ctrl.signal);
    return () => ctrl.abort();
  }, [fetchList]);

  return (
    <AdminShell>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-moto-batwing">
            Admin / Modules
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-mute-50 sm:text-3xl">
            Training Modules
          </h1>
          <p className="mt-1 text-sm text-mute-400">
            Build courses for your sales agents. Upload product material, let AI
            draft the sections, then review &amp; publish.
          </p>
        </div>
        <Link
          href="/admin/modules/new"
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-white px-5 text-sm font-semibold text-ink-950 transition-transform hover:scale-[1.02] hover:bg-mute-200"
        >
          <Plus size={16} />
          New module
        </Link>
      </header>

      {/* Filter bar */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute-500"
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by title, product, model or category"
            className="block h-10 w-full rounded-full border border-white/10 bg-white/5 pl-9 pr-4 text-sm text-mute-50 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40"
          />
        </div>
        <StatusToggle value={status} onChange={setStatus} />
      </div>

      {/* Body */}
      {loading && !data ? (
        <CenteredMessage>
          <Loader2 size={16} className="inline animate-spin" /> Loading modules…
        </CenteredMessage>
      ) : error ? (
        <CenteredMessage tone="error">{error}</CenteredMessage>
      ) : !data || data.items.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((m) => (
              <ModuleCard key={m.id} module={m} />
            ))}
          </div>

          {data.totalPages > 1 ? (
            <div className="mt-6 flex items-center justify-between text-xs text-mute-400">
              <span>
                {(data.page - 1) * data.pageSize + 1}
                {"–"}
                {Math.min(data.page * data.pageSize, data.total)} of {data.total}
              </span>
              <div className="flex items-center gap-1">
                <PageBtn
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  <ChevronLeft size={14} />
                </PageBtn>
                <span className="px-2 text-mute-300">
                  {data.page} / {data.totalPages}
                </span>
                <PageBtn
                  disabled={page >= data.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  <ChevronRight size={14} />
                </PageBtn>
              </div>
            </div>
          ) : null}
        </>
      )}
    </AdminShell>
  );
}

/* ---------- bits ---------- */

function ModuleCard({ module: m }: { module: TrainingModule }) {
  // Simple deterministic gradient per module so each tile looks different
  // but stays consistent across renders. Photo upload comes in Phase 2.
  const hueA = hash(m.id) % 360;
  const hueB = (hueA + 60) % 360;

  return (
    <Link
      href={`/admin/modules/${m.id}`}
      className="card-surface group relative flex flex-col overflow-hidden rounded-2xl"
    >
      <div
        aria-hidden
        className="relative h-32 w-full overflow-hidden border-b border-white/5"
        style={{
          background: `linear-gradient(135deg, hsl(${hueA} 60% 18%), hsl(${hueB} 50% 10%))`,
        }}
      >
        <div className="absolute inset-0 bg-dotgrid opacity-50" />
        <BookOpen
          size={28}
          className="absolute right-4 top-4 text-white/30 transition-transform group-hover:scale-110"
        />
      </div>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-base font-semibold leading-snug text-mute-50">
            {m.title}
          </h3>
          <StatusPill published={m.isPublished} />
        </div>
        <p className="text-xs text-mute-500">
          {m.productName}
          {m.modelName && m.modelName !== m.productName ? ` · ${m.modelName}` : ""}
          {m.category ? ` · ${m.category}` : ""}
        </p>
        <p className="line-clamp-2 text-sm text-mute-400">
          {m.description || (
            <span className="italic text-mute-600">No description yet.</span>
          )}
        </p>
        <div className="mt-auto flex items-center gap-3 border-t border-white/5 pt-3 text-[11px] text-mute-500">
          <span>
            <span className="font-semibold text-mute-200">{m._count.sections}</span>{" "}
            sections
          </span>
          <span className="text-mute-700">·</span>
          <span>
            <span className="font-semibold text-mute-200">{m._count.sources}</span>{" "}
            sources
          </span>
        </div>
      </div>
    </Link>
  );
}

function StatusPill({ published }: { published: boolean }) {
  return (
    <span
      className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
        published
          ? "bg-emerald-400/10 text-emerald-300"
          : "bg-mute-600/20 text-mute-400"
      }`}
    >
      <span
        className={`size-1 rounded-full ${
          published ? "bg-emerald-400" : "bg-mute-500"
        }`}
      />
      {published ? "Published" : "Draft"}
    </span>
  );
}

function StatusToggle({
  value,
  onChange,
}: {
  value: StatusFilter;
  onChange: (v: StatusFilter) => void;
}) {
  const opts: { key: StatusFilter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "draft", label: "Draft" },
    { key: "published", label: "Published" },
  ];
  return (
    <div className="inline-flex rounded-full border border-white/10 bg-white/5 p-1 text-xs">
      {opts.map((o) => (
        <button
          key={o.key}
          onClick={() => onChange(o.key)}
          className={`h-8 rounded-full px-3 font-medium transition-colors ${
            value === o.key
              ? "bg-white text-ink-950"
              : "text-mute-400 hover:text-mute-50"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function PageBtn({
  children,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="inline-flex size-7 items-center justify-center rounded-md border border-white/10 bg-white/5 text-mute-300 transition-colors hover:border-white/20 hover:text-mute-50 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function CenteredMessage({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone?: "error";
}) {
  return (
    <div
      className={`card-surface rounded-2xl px-4 py-16 text-center text-sm ${
        tone === "error" ? "text-moto-batwing" : "text-mute-400"
      }`}
    >
      {children}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="card-surface flex flex-col items-center rounded-2xl px-6 py-16 text-center">
      <div className="mb-4 inline-flex size-12 items-center justify-center rounded-2xl border border-white/10 bg-moto-batwing/10 text-moto-batwing">
        <BookOpen size={22} />
      </div>
      <h2 className="text-base font-semibold text-mute-50">
        No training modules yet
      </h2>
      <p className="mt-1.5 max-w-sm text-sm text-mute-400">
        Build your first course: upload product PDFs, decks or paste notes —
        AI drafts the sections and quizzes for you to review.
      </p>
      <Link
        href="/admin/modules/new"
        className="mt-6 inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-white px-5 text-sm font-semibold text-ink-950 transition-transform hover:scale-[1.02] hover:bg-mute-200"
      >
        <Plus size={16} />
        Create the first module
      </Link>
    </div>
  );
}

/** Tiny stable hash so the card gradient is deterministic per module id. */
function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}
