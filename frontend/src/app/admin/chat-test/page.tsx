"use client";

import { useEffect, useRef, useState } from "react";
import {
  Send,
  Loader2,
  Trash2,
  Bot,
  User as UserIcon,
  Filter,
  X,
  Copy,
  Check,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AdminShell } from "@/components/admin-shell";
import { api, ApiError } from "@/lib/api";

type ChatResponse = {
  reply: string;
  intent: string;
  language: string;
  refused: boolean;
  retrievalMax: number | null;
  latencyMs: number;
  contextSources: string[];
};

type Turn =
  | { role: "user"; text: string; ts: number }
  | {
      role: "assistant";
      text: string;
      ts: number;
      meta: ChatResponse;
    };

const STORAGE_KEY = "admin-chat-test-history-v1";

export default function ChatTestPage() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [productHint, setProductHint] = useState("");
  const [showHint, setShowHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Distinguishes the very first scroll-to-bottom (after localStorage hydration)
  // from subsequent ones. Initial uses behavior:"auto" so it lands instantly;
  // later messages use "smooth" so they feel chatty.
  const firstScrollRef = useRef(true);

  // Restore from localStorage so refreshes AND tab-closes don't lose the
  // thread. Chat persists indefinitely until the operator clicks Clear,
  // which wipes both UI state and the backend's ChatMessage rows.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        setTurns(JSON.parse(raw));
      } catch {
        /* ignore */
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(turns));
  }, [turns]);

  // Autoscroll to the latest message. Defer to rAF so we run after the
  // markdown finishes laying out — without this, scrollHeight is measured
  // before tables / tall replies expand and we land short of the bottom on
  // reload.
  useEffect(() => {
    if (turns.length === 0) return;
    const behavior = firstScrollRef.current ? "auto" : "smooth";
    firstScrollRef.current = false;
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el) return;
      el.scrollTo({ top: el.scrollHeight, behavior });
    });
  }, [turns, busy]);

  async function send() {
    const message = input.trim();
    if (!message || busy) return;

    const userTurn: Turn = { role: "user", text: message, ts: Date.now() };
    setTurns((t) => [...t, userTurn]);
    setInput("");
    setBusy(true);
    setError(null);

    try {
      const { data } = await api.post<ChatResponse>(
        "/api/chat/internal",
        {
          message,
          channel: "web",
          ...(productHint.trim()
            ? { productHintOverride: productHint.trim() }
            : {}),
        },
        { timeout: 60_000 }, // RAG pipeline LLM calls can take 5-15s
      );
      const aTurn: Turn = {
        role: "assistant",
        text: data.reply,
        ts: Date.now(),
        meta: data,
      };
      setTurns((t) => [...t, aTurn]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Chat failed");
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    setTurns([]);
    setError(null);
    localStorage.removeItem(STORAGE_KEY);
    // Wipe server-side history too, otherwise the next message inherits
    // the prior turns we just visually cleared and the bot keeps "remembering".
    try {
      await api.delete("/api/chat/internal");
    } catch {
      // best-effort — the UI is already clean either way
    }
  }

  return (
    <AdminShell>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-moto-batwing">
            Admin / Chat test
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-mute-50 sm:text-3xl">
            Bot playground
          </h1>
          <p className="mt-1 text-sm text-mute-400">
            Talk to the WhatsApp bot directly — same RAG pipeline. Use this to
            verify retrieval and prompt quality before showing the demo.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHint((v) => !v)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
              productHint.trim()
                ? "border-moto-blue/40 bg-moto-blue/10 text-moto-blue"
                : "border-white/10 bg-white/5 text-mute-300 hover:border-white/20 hover:text-mute-50"
            }`}
          >
            <Filter size={12} />
            {productHint.trim() ? `Filter: ${productHint.trim()}` : "Filter"}
          </button>
          {turns.length > 0 ? (
            <CopyButton
              getText={() => exportChatToText(turns)}
              label="Copy chat"
              className="inline-flex h-9 items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3 text-xs font-medium text-mute-400 transition-colors hover:border-white/20 hover:text-mute-50"
            />
          ) : null}
          {turns.length > 0 ? (
            <button
              type="button"
              onClick={clear}
              className="inline-flex h-9 items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3 text-xs font-medium text-mute-400 transition-colors hover:border-moto-batwing/40 hover:text-mute-50"
            >
              <Trash2 size={12} />
              Clear
            </button>
          ) : null}
        </div>
      </header>

      {/* Optional product filter (advanced) */}
      {showHint ? (
        <div className="card-surface mb-4 rounded-2xl p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-mute-500">
            Pin retrieval to a product
          </p>
          <p className="mt-0.5 text-xs text-mute-400">
            Type the exact <code className="rounded bg-white/5 px-1">productName</code>{" "}
            from a module (e.g. <code className="rounded bg-white/5 px-1">Motorola Edge 70 Pro</code>).
            Leave empty for global semantic retrieval.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <input
              value={productHint}
              onChange={(e) => setProductHint(e.target.value)}
              placeholder="Motorola Edge 70 Pro"
              className="block h-9 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-mute-50 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40"
            />
            {productHint ? (
              <button
                type="button"
                onClick={() => setProductHint("")}
                className="inline-flex size-9 items-center justify-center rounded-md text-mute-400 transition-colors hover:bg-white/5 hover:text-mute-50"
                aria-label="Clear filter"
              >
                <X size={14} />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Context hint — explain that the bot uses prior turns. */}
      {turns.length > 0 ? (
        <p className="mb-2 text-[11px] text-mute-500">
          The bot remembers the last 6 turns of this thread for context (so
          you can ask &quot;does it support 4k?&quot; after asking about a
          product). Click <strong className="text-mute-300">Clear</strong> to
          start fresh.
        </p>
      ) : null}

      {/* Conversation */}
      <div className="card-surface flex h-[78vh] min-h-[560px] flex-col overflow-hidden rounded-2xl">
        <div
          ref={scrollRef}
          className="chat-scroll flex-1 overflow-y-auto px-5 py-5"
        >
          {turns.length === 0 ? (
            <EmptyState />
          ) : (
            <ul className="space-y-5">
              {turns.map((t, i) => (
                <li key={i}>
                  {t.role === "user" ? (
                    <UserBubble text={t.text} />
                  ) : (
                    <AssistantBubble text={t.text} meta={t.meta} />
                  )}
                </li>
              ))}
            </ul>
          )}
          {busy ? (
            <div className="mt-4 flex items-center gap-2 text-xs text-mute-500">
              <Loader2 size={12} className="animate-spin" />
              The bot is thinking…
            </div>
          ) : null}
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className="border-t border-white/5 bg-white/1.5 p-3"
        >
          <div className="flex items-end gap-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="Ask a product question, or paste a customer objection…  (Enter to send, Shift+Enter for newline)"
              rows={2}
              className="block flex-1 resize-none rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-mute-50 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40"
            />
            <button
              type="submit"
              disabled={busy || input.trim().length === 0}
              aria-label="Send"
              className="inline-flex h-10 min-w-[44px] items-center justify-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-ink-950 transition-transform hover:scale-[1.02] hover:bg-mute-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Send size={14} />
              )}
            </button>
          </div>
          {error ? (
            <p className="mt-2 text-xs text-moto-batwing">{error}</p>
          ) : null}
        </form>
      </div>

      {/* Suggestion chips */}
      {turns.length === 0 ? (
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <SuggestionChip
            text="What sensor does the Edge 70 Pro use for night photography?"
            onClick={setInput}
          />
          <SuggestionChip
            text="Edge 70 Pro mein Nightography kaise kaam karta hai?"
            onClick={setInput}
          />
          <SuggestionChip
            text="client bol raha hai camera Samsung jaisa nahi hai, kya bolun?"
            onClick={setInput}
          />
          <SuggestionChip text="hi" onClick={setInput} />
        </div>
      ) : null}
    </AdminShell>
  );
}

/* ---------- bits ---------- */

function UserBubble({ text }: { text: string }) {
  return (
    <div className="group flex items-start gap-2 justify-end">
      <CopyButton
        getText={() => text}
        iconOnly
        className="mt-1 inline-flex size-7 items-center justify-center rounded-md text-mute-500 opacity-0 transition-opacity hover:bg-white/5 hover:text-mute-50 group-hover:opacity-100 focus:opacity-100"
      />
      <div className="max-w-[78%] rounded-2xl rounded-tr-md bg-moto-blue/15 px-4 py-2.5 text-sm text-mute-50">
        <p className="whitespace-pre-wrap leading-relaxed">{text}</p>
      </div>
      <span className="mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-mute-300">
        <UserIcon size={13} />
      </span>
    </div>
  );
}

function AssistantBubble({
  text,
  meta,
}: {
  text: string;
  meta: ChatResponse;
}) {
  return (
    <div className="group flex items-start gap-2">
      <span
        className={`mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-white/10 ${
          meta.refused
            ? "bg-moto-batwing/10 text-moto-batwing"
            : "bg-moto-blue/10 text-moto-blue"
        }`}
      >
        <Bot size={13} />
      </span>
      <div className="max-w-[80%] flex-1 min-w-0">
        <div className="rounded-2xl rounded-tl-md border border-white/5 bg-white/3 px-4 py-2.5 text-sm text-mute-100">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              p: ({ ...props }) => (
                <p className="mb-2 last:mb-0 leading-relaxed" {...props} />
              ),
              strong: ({ ...props }) => (
                <strong className="font-semibold text-mute-50" {...props} />
              ),
              ul: ({ ...props }) => (
                <ul className="my-2 list-disc pl-5 space-y-1" {...props} />
              ),
              ol: ({ ...props }) => (
                <ol className="my-2 list-decimal pl-5 space-y-1" {...props} />
              ),
              code: ({ ...props }) => (
                <code className="rounded bg-white/5 px-1 py-0.5 text-xs" {...props} />
              ),
              // Tables are wider than the chat bubble — wrap in a horizontal
              // scroller so the page layout doesn't blow out on small viewports.
              table: ({ ...props }) => (
                <div className="my-3 -mx-1 overflow-x-auto rounded-lg border border-white/10">
                  <table
                    className="min-w-full border-collapse text-xs"
                    {...props}
                  />
                </div>
              ),
              thead: ({ ...props }) => (
                <thead className="bg-white/5 text-mute-200" {...props} />
              ),
              th: ({ ...props }) => (
                <th
                  className="whitespace-nowrap border-b border-white/10 px-3 py-2 text-left font-semibold"
                  {...props}
                />
              ),
              td: ({ ...props }) => (
                <td
                  className="border-b border-white/5 px-3 py-2 align-top"
                  {...props}
                />
              ),
              tr: ({ ...props }) => (
                <tr className="hover:bg-white/[0.02]" {...props} />
              ),
            }}
          >
            {text}
          </ReactMarkdown>
        </div>
        <MetaRow meta={meta} text={text} />
      </div>
    </div>
  );
}

function MetaRow({ meta, text }: { meta: ChatResponse; text: string }) {
  const intentColor =
    meta.intent === "product_info"
      ? "text-moto-blue"
      : meta.intent === "objection_handling"
        ? "text-amber-300"
        : meta.intent === "smalltalk"
          ? "text-emerald-300"
          : meta.intent === "capabilities"
            ? "text-violet-300"
            : "text-mute-400";

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-mute-500">
      <span className={`font-semibold uppercase tracking-wider ${intentColor}`}>
        {meta.intent.replace("_", " ")}
      </span>
      <span>·</span>
      <span>{meta.language}</span>
      <span>·</span>
      <span>
        retMax{" "}
        <span className="font-mono text-mute-300">
          {meta.retrievalMax !== null
            ? meta.retrievalMax.toFixed(2)
            : "—"}
        </span>
      </span>
      <span>·</span>
      <span>{meta.latencyMs}ms</span>
      {meta.refused ? (
        <>
          <span>·</span>
          <span className="text-moto-batwing">refused</span>
        </>
      ) : null}
      {meta.contextSources.length > 0 ? (
        <>
          <span>·</span>
          <span title={meta.contextSources.join(", ")}>
            {meta.contextSources.length} source
            {meta.contextSources.length === 1 ? "" : "s"}
          </span>
        </>
      ) : null}
      <CopyButton
        getText={() => text}
        iconOnly
        className="ml-auto inline-flex size-6 items-center justify-center rounded-md text-mute-500 opacity-0 transition-opacity hover:bg-white/5 hover:text-mute-50 group-hover:opacity-100 focus:opacity-100"
      />
    </div>
  );
}

/* ---------- Copy helpers ---------- */

function CopyButton({
  getText,
  label,
  iconOnly,
  className,
}: {
  getText: () => string;
  label?: string;
  iconOnly?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  async function onClick() {
    try {
      await navigator.clipboard.writeText(getText());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API can fail in non-secure contexts. Silently swallow —
      // worst case the user notices the absent "Copied" feedback.
    }
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={copied ? "Copied" : label ?? "Copy"}
      className={className}
    >
      {copied ? <Check size={iconOnly ? 12 : 12} /> : <Copy size={iconOnly ? 12 : 12} />}
      {iconOnly ? null : <span>{copied ? "Copied" : label ?? "Copy"}</span>}
    </button>
  );
}

function exportChatToText(turns: Turn[]): string {
  return turns
    .map((t) => {
      if (t.role === "user") return `User: ${t.text}`;
      const m = t.meta;
      const tags = [
        m.intent,
        m.language,
        m.retrievalMax !== null ? `retMax ${m.retrievalMax.toFixed(2)}` : null,
        `${m.latencyMs}ms`,
        m.refused ? "refused" : null,
        m.contextSources.length > 0
          ? `${m.contextSources.length} source${m.contextSources.length === 1 ? "" : "s"}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ");
      return `Bot: ${t.text}\n[${tags}]`;
    })
    .join("\n\n");
}

function SuggestionChip({
  text,
  onClick,
}: {
  text: string;
  onClick: (s: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onClick(text)}
      className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-mute-300 transition-colors hover:border-white/20 hover:bg-white/10 hover:text-mute-50"
    >
      {text}
    </button>
  );
}

function EmptyState() {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <div className="mb-3 inline-flex size-12 items-center justify-center rounded-2xl border border-white/10 bg-moto-blue/10 text-moto-blue">
        <Bot size={20} />
      </div>
      <p className="text-base font-semibold text-mute-50">
        No messages yet
      </p>
      <p className="mt-1 max-w-sm text-sm text-mute-400">
        Type a question below — product specs, customer objections, anything
        the agent might ask the WhatsApp bot.
      </p>
    </div>
  );
}
