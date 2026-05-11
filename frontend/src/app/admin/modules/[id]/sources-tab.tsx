"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Upload,
  FileText,
  Link2,
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  Trash2,
  AlertTriangle,
  Type,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";

type Source = {
  id: string;
  kind: string;
  url: string | null;
  status: string;
  createdAt: string;
};

type Props = {
  moduleId: string;
  /** Bumps when sources change so the parent can refetch the module if needed. */
  onMutated?: () => void | Promise<void>;
};

export function SourcesTab({ moduleId, onMutated }: Props) {
  const [sources, setSources] = useState<Source[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Track current sources for transition detection inside the polling callback
  // without putting `sources` in `refresh`'s dep array (which would loop).
  const sourcesRef = useRef<Source[]>([]);
  sourcesRef.current = sources;

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const { data } = await api.get<{ items: Source[] }>(
          `/api/admin/modules/${moduleId}/sources`,
          { signal },
        );
        const next = data.items;
        // If anything just transitioned from in-flight → terminal, tell the
        // parent so SectionsTab sees the updated processed-source count.
        const transitioned = next.some((n) => {
          const before = sourcesRef.current.find((p) => p.id === n.id);
          return (
            before &&
            (before.status === "pending" || before.status === "processing") &&
            (n.status === "processed" || n.status === "failed")
          );
        });
        setSources(next);
        if (transitioned) void onMutated?.();
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : "Failed to load sources");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [moduleId, onMutated],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    refresh(ctrl.signal);
    return () => ctrl.abort();
  }, [refresh]);

  // Poll every 3s while anything is still in-flight.
  useEffect(() => {
    const inFlight = sources.some(
      (s) => s.status === "pending" || s.status === "processing",
    );
    if (!inFlight) return;
    const t = setInterval(() => {
      refresh();
    }, 3000);
    return () => clearInterval(t);
  }, [sources, refresh]);

  async function deleteSource(id: string) {
    const prev = sources;
    setSources((s) => s.filter((x) => x.id !== id));
    try {
      await api.delete(`/api/admin/sources/${id}`);
      await onMutated?.();
    } catch (err) {
      setSources(prev);
      setError(err instanceof ApiError ? err.message : "Could not delete");
    }
  }

  return (
    <div className="space-y-5">
      <AddSourceCard
        moduleId={moduleId}
        onAdded={async () => {
          await refresh();
          await onMutated?.();
        }}
      />

      <div className="card-surface rounded-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-white/5 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-mute-50">
              Knowledge sources
            </h3>
            <p className="mt-0.5 text-xs text-mute-500">
              Files and links that power this module&apos;s AI brain. Once
              processed, they feed the WhatsApp bot and seed section
              generation.
            </p>
          </div>
          <span className="hidden sm:inline-flex h-7 items-center rounded-full border border-white/10 bg-white/5 px-2.5 text-[11px] font-medium text-mute-300">
            {sources.length} total
          </span>
        </header>

        {error ? (
          <div className="border-b border-white/5 bg-moto-batwing/10 px-6 py-3 text-sm text-mute-50">
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="px-6 py-12 text-center text-sm text-mute-400">
            <Loader2 size={16} className="inline animate-spin" /> Loading…
          </div>
        ) : sources.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <div className="mb-3 inline-flex size-10 items-center justify-center rounded-2xl border border-white/10 bg-moto-blue/10 text-moto-blue">
              <Upload size={18} />
            </div>
            <p className="text-sm text-mute-400">
              No sources yet. Upload a PDF or paste your training notes above.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-white/5">
            {sources.map((s) => (
              <SourceRow
                key={s.id}
                source={s}
                onDelete={() => deleteSource(s.id)}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ---------- Add source card ---------- */

type AddMode = "upload" | "text" | "link";

function AddSourceCard({
  moduleId,
  onAdded,
}: {
  moduleId: string;
  onAdded: () => Promise<void>;
}) {
  const [mode, setMode] = useState<AddMode>("upload");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");

  async function uploadFile(file: File) {
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      // axios picks the right Content-Type when given FormData.
      await api.post(`/api/admin/modules/${moduleId}/sources/file`, fd);
      await onAdded();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed");
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function submitText() {
    if (text.trim().length < 20) {
      setError("Paste at least 20 characters of training notes.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/admin/modules/${moduleId}/sources/text`, {
        rawText: text,
      });
      setText("");
      await onAdded();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to add text");
    } finally {
      setBusy(false);
    }
  }

  async function submitLink() {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/admin/modules/${moduleId}/sources/link`, { url });
      setUrl("");
      await onAdded();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to add link");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card-surface rounded-2xl p-6">
      <h3 className="text-base font-semibold text-mute-50">Add source</h3>
      <p className="mt-0.5 text-xs text-mute-500">
        PDF, DOCX, PPTX, TXT, or images. Or paste raw notes / a link.
      </p>

      {/* Mode pills */}
      <div className="mt-4 inline-flex flex-wrap gap-1 rounded-full border border-white/10 bg-white/5 p-1 text-xs">
        <ModePill
          active={mode === "upload"}
          onClick={() => setMode("upload")}
          icon={Upload}
        >
          Upload file
        </ModePill>
        <ModePill
          active={mode === "text"}
          onClick={() => setMode("text")}
          icon={Type}
        >
          Paste text
        </ModePill>
        <ModePill
          active={mode === "link"}
          onClick={() => setMode("link")}
          icon={Link2}
        >
          Add link
        </ModePill>
      </div>

      <div className="mt-5">
        {mode === "upload" ? (
          <UploadPanel
            onPick={(f) => uploadFile(f)}
            busy={busy}
            inputRef={fileInputRef}
          />
        ) : null}

        {mode === "text" ? (
          <div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={6}
              placeholder="Paste talking points, FAQs, objection-handling notes, product spec snippets…"
              className="block w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-mute-50 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40"
            />
            <div className="mt-3 flex items-center justify-between text-[11px] text-mute-500">
              <span>{text.length} chars</span>
              <button
                type="button"
                onClick={submitText}
                disabled={busy || text.trim().length === 0}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-full bg-white px-4 text-xs font-semibold text-ink-950 transition-transform hover:scale-[1.02] hover:bg-mute-200 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? <Loader2 size={14} className="animate-spin" /> : "Add notes"}
              </button>
            </div>
          </div>
        ) : null}

        {mode === "link" ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/spec-sheet"
              className="block h-10 flex-1 min-w-[260px] rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-mute-50 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40"
            />
            <button
              type="button"
              onClick={submitLink}
              disabled={busy || !url}
              className="inline-flex h-10 items-center justify-center gap-1 rounded-full bg-white px-5 text-xs font-semibold text-ink-950 transition-transform hover:scale-[1.02] hover:bg-mute-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : "Add link"}
            </button>
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-moto-batwing/30 bg-moto-batwing/10 px-3 py-1.5 text-xs text-mute-50">
          <AlertTriangle size={12} />
          {error}
        </div>
      ) : null}
    </div>
  );
}

function ModePill({
  active,
  onClick,
  icon: Icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof Upload;
  children: React.ReactNode;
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
      {children}
    </button>
  );
}

function UploadPanel({
  onPick,
  busy,
  inputRef,
}: {
  onPick: (file: File) => void;
  busy: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const [dragOver, setDragOver] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onPick(f);
      }}
      className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition-colors ${
        dragOver
          ? "border-moto-blue/60 bg-moto-blue/10"
          : "border-white/10 bg-white/[0.02]"
      }`}
    >
      <div className="mb-3 inline-flex size-10 items-center justify-center rounded-2xl border border-white/10 bg-moto-blue/10 text-moto-blue">
        <Upload size={18} />
      </div>
      <p className="text-sm font-medium text-mute-50">
        Drop a file here, or click to browse
      </p>
      <p className="mt-1 text-xs text-mute-500">
        PDF · DOCX · PPTX · TXT · PNG / JPG · max 50 MB
      </p>
      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        accept=".pdf,.docx,.pptx,.txt,.png,.jpg,.jpeg,.webp"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="mt-4 inline-flex h-10 items-center justify-center rounded-full bg-white px-5 text-xs font-semibold text-ink-950 transition-transform hover:scale-[1.02] hover:bg-mute-200 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : "Choose file"}
      </button>
    </div>
  );
}

/* ---------- Source row ---------- */

function SourceRow({
  source,
  onDelete,
}: {
  source: Source;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);

  return (
    <li className="flex items-center gap-3 px-6 py-3.5">
      <div className="shrink-0 inline-flex size-9 items-center justify-center rounded-lg border border-white/5 bg-white/5 text-mute-300">
        {kindIcon(source.kind)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-mute-50">
          {sourceLabel(source)}
        </div>
        <div className="text-[11px] text-mute-500">
          {source.kind.toUpperCase()} · {timeAgo(source.createdAt)}
        </div>
      </div>
      <SourceStatus status={source.status} />
      {confirming ? (
        <>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="text-xs text-mute-400 hover:text-mute-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-moto-batwing px-3 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          >
            <Trash2 size={12} /> Confirm
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          aria-label="Delete source"
          className="inline-flex size-8 items-center justify-center rounded-full text-mute-500 transition-colors hover:bg-white/5 hover:text-moto-batwing"
        >
          <Trash2 size={14} />
        </button>
      )}
    </li>
  );
}

function SourceStatus({ status }: { status: string }) {
  if (status === "processed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
        <CheckCircle2 size={12} />
        Processed
      </span>
    );
  }
  if (status === "processing") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-moto-blue/15 px-2 py-0.5 text-[11px] font-medium text-moto-blue">
        <Loader2 size={12} className="animate-spin" />
        Processing
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-moto-batwing/15 px-2 py-0.5 text-[11px] font-medium text-moto-batwing">
        <XCircle size={12} />
        Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-0.5 text-[11px] font-medium text-mute-400">
      <Clock size={12} />
      Pending
    </span>
  );
}

function kindIcon(kind: string) {
  if (kind === "link") return <Link2 size={15} />;
  if (kind === "text") return <Type size={15} />;
  return <FileText size={15} />;
}

function sourceLabel(s: Source): string {
  if (s.kind === "text") return "Pasted notes";
  if (s.kind === "link") return s.url ?? "(link)";
  if (s.url) {
    // Strip the uploads/ prefix and the UUID, show a friendlier label
    const name = s.url.split(/[\\/]/).pop() ?? s.url;
    return name;
  }
  return s.kind;
}

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return "just now";
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return `${Math.floor(ms / 86_400_000)}d ago`;
}
