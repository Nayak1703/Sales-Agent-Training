"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Loader2,
  FileText,
  Layers,
  Send,
  Settings,
  Trash2,
} from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { api, ApiError } from "@/lib/api";
import { SourcesTab } from "./sources-tab";
import { SectionsTab } from "./sections-tab";

type Question = {
  id: string;
  type: string;
  text: string;
  options: string[] | null;
  answer: string;
};

type Section = {
  id: string;
  order: number;
  title: string;
  body: string;
  videoUrl: string | null;
  imageUrl: string | null;
  questions: Question[];
};

type Source = {
  id: string;
  kind: string;
  url: string | null;
  status: "pending" | "processing" | "processed" | "failed" | string;
  createdAt: string;
};

export type ModuleDetail = {
  id: string;
  title: string;
  productName: string;
  modelName: string;
  category: string;
  description: string;
  isPublished: boolean;
  createdAt: string;
  sections: Section[];
  sources: Source[];
};

type Tab = "overview" | "sources" | "sections" | "publish";
const TAB_ORDER: Tab[] = ["overview", "sources", "sections", "publish"];

export default function ModuleEditorPage() {
  return (
    <Suspense fallback={null}>
      <ModuleEditorPageInner />
    </Suspense>
  );
}

function ModuleEditorPageInner() {
  const params = useParams<{ id: string }>();
  const moduleId = params.id;
  const search = useSearchParams();
  const router = useRouter();
  const tabParam = search.get("tab");
  const activeTab: Tab = (TAB_ORDER as string[]).includes(tabParam ?? "")
    ? (tabParam as Tab)
    : "overview";

  const [data, setData] = useState<ModuleDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchModule = useCallback(
    async (signal?: AbortSignal) => {
      setError(null);
      try {
        const { data } = await api.get<{ module: ModuleDetail }>(
          `/api/admin/modules/${moduleId}`,
          { signal },
        );
        setData(data.module);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : "Failed to load");
      }
    },
    [moduleId],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    fetchModule(ctrl.signal);
    return () => ctrl.abort();
  }, [fetchModule]);

  function setTab(tab: Tab) {
    const sp = new URLSearchParams(search.toString());
    sp.set("tab", tab);
    router.replace(`/admin/modules/${moduleId}?${sp.toString()}`);
  }

  if (error) {
    return (
      <AdminShell>
        <CenterMessage title="Couldn't load module" body={error} />
      </AdminShell>
    );
  }
  if (!data) {
    return (
      <AdminShell>
        <CenterMessage title="Loading…" body="Fetching the module." />
      </AdminShell>
    );
  }

  return (
    <AdminShell>
      {/* Breadcrumb back link */}
      <div className="mb-5">
        <Link
          href="/admin/modules"
          className="inline-flex items-center gap-1 text-xs font-medium text-mute-400 transition-colors hover:text-mute-50"
        >
          <ArrowLeft size={14} />
          Back to modules
        </Link>
      </div>

      {/* Header with title + status pill */}
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wide text-moto-batwing">
            Module editor
          </p>
          <h1 className="mt-1.5 wrap-break-word text-2xl font-semibold tracking-tight text-mute-50 sm:text-3xl">
            {data.title}
          </h1>
          <p className="mt-1 text-xs text-mute-500">
            {data.productName}
            {data.modelName && data.modelName !== data.productName
              ? ` · ${data.modelName}`
              : ""}
            {data.category ? ` · ${data.category}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <StatusPill published={data.isPublished} />
        </div>
      </header>

      {/* Tabs */}
      <nav className="mb-6 inline-flex flex-wrap gap-1 rounded-full border border-white/10 bg-white/5 p-1 text-xs">
        <TabButton
          active={activeTab === "overview"}
          onClick={() => setTab("overview")}
          icon={Settings}
          label="Overview"
        />
        <TabButton
          active={activeTab === "sources"}
          onClick={() => setTab("sources")}
          icon={FileText}
          label="Sources"
          badge={data.sources.length}
        />
        <TabButton
          active={activeTab === "sections"}
          onClick={() => setTab("sections")}
          icon={Layers}
          label="Sections"
          badge={data.sections.length}
        />
        <TabButton
          active={activeTab === "publish"}
          onClick={() => setTab("publish")}
          icon={Send}
          label="Publish"
        />
      </nav>

      {/* Tab body */}
      {activeTab === "overview" && (
        <OverviewTab module={data} onChanged={fetchModule} />
      )}
      {activeTab === "sources" && (
        <SourcesTab moduleId={moduleId} onMutated={fetchModule} />
      )}
      {activeTab === "sections" && (
        <SectionsTab module={data} onMutated={fetchModule} />
      )}
      {activeTab === "publish" && <ComingSoon what="Publish" />}
    </AdminShell>
  );
}

/* ---------- Overview tab ---------- */

function OverviewTab({
  module: m,
  onChanged,
}: {
  module: ModuleDetail;
  onChanged: () => Promise<void>;
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    title: m.title,
    productName: m.productName,
    modelName: m.modelName,
    category: m.category,
    description: m.description,
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [topError, setTopError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  function update<K extends keyof typeof form>(
    key: K,
    value: (typeof form)[K],
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const dirty =
    form.title !== m.title ||
    form.productName !== m.productName ||
    form.modelName !== m.modelName ||
    form.category !== m.category ||
    form.description !== m.description;

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFieldErrors({});
    setTopError(null);
    try {
      await api.patch(`/api/admin/modules/${m.id}`, form);
      await onChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VALIDATION_ERROR" && err.details) {
          setFieldErrors(err.details as Record<string, string[]>);
        }
        setTopError(err.message);
      } else {
        setTopError("Could not save changes");
      }
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    setDeleting(true);
    try {
      await api.delete(`/api/admin/modules/${m.id}`);
      router.replace("/admin/modules");
    } catch (err) {
      setTopError(err instanceof ApiError ? err.message : "Could not delete");
      setDeleting(false);
    }
  }

  return (
    <form onSubmit={onSave} className="space-y-5">
      <div className="card-surface rounded-2xl p-6 sm:p-8">
        <h2 className="text-base font-semibold text-mute-50">Module details</h2>
        <p className="mt-1 text-xs text-mute-500">
          Visible to admins and used to filter retrieval at chat-time.
        </p>

        <div className="mt-5 space-y-5">
          <Field label="Title" error={fieldErrors.title?.[0]}>
            <input
              value={form.title}
              onChange={(e) => update("title", e.target.value)}
              required
              className={inputCls}
            />
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label="Product name"
              error={fieldErrors.productName?.[0]}
            >
              <input
                value={form.productName}
                onChange={(e) => update("productName", e.target.value)}
                required
                className={inputCls}
              />
            </Field>
            <Field label="Model name" error={fieldErrors.modelName?.[0]}>
              <input
                value={form.modelName}
                onChange={(e) => update("modelName", e.target.value)}
                required
                className={inputCls}
              />
            </Field>
            <Field label="Category" error={fieldErrors.category?.[0]}>
              <input
                value={form.category}
                onChange={(e) => update("category", e.target.value)}
                required
                className={inputCls}
              />
            </Field>
          </div>

          <Field label="Description" error={fieldErrors.description?.[0]}>
            <textarea
              value={form.description}
              onChange={(e) => update("description", e.target.value)}
              rows={3}
              className={`${inputCls} h-auto resize-none py-2.5`}
            />
          </Field>
        </div>

        {topError ? (
          <div className="mt-5 rounded-lg border border-moto-batwing/30 bg-moto-batwing/10 px-3 py-2 text-sm text-mute-50">
            {topError}
          </div>
        ) : null}

        <div className="mt-6 flex items-center justify-end gap-2">
          {dirty ? (
            <button
              type="button"
              onClick={() =>
                setForm({
                  title: m.title,
                  productName: m.productName,
                  modelName: m.modelName,
                  category: m.category,
                  description: m.description,
                })
              }
              disabled={saving}
              className="inline-flex h-10 items-center justify-center rounded-full border border-white/15 bg-transparent px-5 text-sm font-medium text-mute-200 transition-colors hover:border-white/25 hover:text-mute-50"
            >
              Discard
            </button>
          ) : null}
          <button
            type="submit"
            disabled={saving || !dirty}
            className="inline-flex h-10 min-w-[120px] items-center justify-center rounded-full bg-white px-5 text-sm font-semibold text-ink-950 transition-transform hover:scale-[1.01] hover:bg-mute-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? (
              <Loader2 size={16} className="animate-spin" />
            ) : dirty ? (
              "Save"
            ) : (
              "Saved"
            )}
          </button>
        </div>
      </div>

      {/* Danger zone */}
      <div className="card-surface rounded-2xl p-6 sm:p-8">
        <h2 className="text-base font-semibold text-mute-50">Danger zone</h2>
        <p className="mt-1 text-xs text-mute-500">
          Deletes the module and all its sections, sources, and Qdrant points.
          Cannot be undone.
        </p>
        {confirmingDelete ? (
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            <span className="mr-auto text-sm text-mute-200">
              Are you sure? This is permanent.
            </span>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              disabled={deleting}
              className="inline-flex h-10 items-center justify-center rounded-full border border-white/15 bg-transparent px-5 text-sm font-medium text-mute-200 transition-colors hover:border-white/25 hover:text-mute-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onDelete}
              disabled={deleting}
              className="inline-flex h-10 min-w-[140px] items-center justify-center gap-1.5 rounded-full bg-moto-batwing px-5 text-sm font-semibold text-white transition-transform hover:scale-[1.01] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {deleting ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <>
                  <Trash2 size={14} />
                  Delete forever
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-moto-batwing/40 bg-moto-batwing/10 px-5 text-sm font-medium text-mute-50 transition-colors hover:bg-moto-batwing/20"
            >
              <Trash2 size={14} />
              Delete module
            </button>
          </div>
        )}
      </div>
    </form>
  );
}

/* ---------- bits ---------- */

function TabButton({
  active,
  onClick,
  icon: Icon,
  label,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof Settings;
  label: string;
  badge?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-medium transition-colors ${
        active ? "bg-white text-ink-950" : "text-mute-400 hover:text-mute-50"
      }`}
    >
      <Icon size={13} />
      {label}
      {typeof badge === "number" ? (
        <span
          className={`ml-0.5 rounded-full px-1.5 text-[10px] ${
            active ? "bg-ink-900/15 text-ink-950" : "bg-white/10 text-mute-300"
          }`}
        >
          {badge}
        </span>
      ) : null}
    </button>
  );
}

function StatusPill({ published }: { published: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
        published
          ? "bg-emerald-400/10 text-emerald-300"
          : "bg-mute-600/20 text-mute-400"
      }`}
    >
      <span
        className={`size-1.5 rounded-full ${
          published ? "bg-emerald-400" : "bg-mute-500"
        }`}
      />
      {published ? "Published" : "Draft"}
    </span>
  );
}

function CenterMessage({ title, body }: { title: string; body: string }) {
  return (
    <section className="mx-auto w-full max-w-md px-5 py-24 text-center">
      <h1 className="text-xl font-semibold text-mute-50">{title}</h1>
      <p className="mt-2 text-sm text-mute-400">{body}</p>
    </section>
  );
}

function ComingSoon({ what }: { what: string }) {
  return (
    <div className="card-surface rounded-2xl px-6 py-16 text-center">
      <h3 className="text-base font-semibold text-mute-50">
        {what} — coming next
      </h3>
      <p className="mt-1.5 text-sm text-mute-400">
        Wiring this tab in the next commit.
      </p>
    </div>
  );
}

const inputCls =
  "block h-10 w-full rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-mute-50 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40";

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-mute-400">
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-xs text-moto-batwing">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-mute-500">{hint}</p>
      ) : null}
    </div>
  );
}
