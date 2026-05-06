"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Search,
  Loader2,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { AdminShell } from "@/components/admin-shell";
import { AddUserDialog } from "@/components/admin/add-user-dialog";
import { api, ApiError } from "@/lib/api";

type User = {
  id: string;
  email: string;
  name: string;
  phone: string;
  city: string;
  state: string;
  pincode: string;
  storeId: string;
  storePincode: string;
  language: "en" | "hinglish";
  status: "ACTIVE" | "CLOSED";
  whatsappOptIn: boolean;
  createdAt: string;
};

type ListResponse = {
  items: User[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

type StatusFilter = "all" | "ACTIVE" | "CLOSED";

const PAGE_SIZE = 20;

export default function UsersPage() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);

  const [showAdd, setShowAdd] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [debouncedQ, status]);

  const fetchList = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const { data } = await api.get<ListResponse>("/api/admin/users", {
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

  async function toggleStatus(user: User) {
    setActingId(user.id);
    const action = user.status === "ACTIVE" ? "close" : "reopen";
    try {
      await api.patch(`/api/admin/users/${user.id}/${action}`);
      setData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((u) =>
                u.id === user.id
                  ? { ...u, status: action === "close" ? "CLOSED" : "ACTIVE" }
                  : u,
              ),
            }
          : prev,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action failed");
    } finally {
      setActingId(null);
    }
  }

  return (
    <AdminShell>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-moto-batwing">
            Admin / Users
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-mute-50 sm:text-3xl">
            Sales Agents
          </h1>
          <p className="mt-1 text-sm text-mute-400">
            Add agents and manage their access. Closed accounts cannot sign in or chat.
          </p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-white px-5 text-sm font-semibold text-ink-950 transition-transform hover:scale-[1.02] hover:bg-mute-200"
        >
          <Plus size={16} />
          Add user
        </button>
      </header>

      {/* Filter bar */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute-500"
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, phone, email, city or store ID"
            className="block h-10 w-full rounded-full border border-white/10 bg-white/5 pl-9 pr-4 text-sm text-mute-50 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40"
          />
        </div>
        <StatusToggle value={status} onChange={setStatus} />
      </div>

      {/* Table */}
      <div className="card-surface overflow-hidden rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-white/[0.02] text-left text-xs uppercase tracking-wider text-mute-500">
              <tr>
                <Th>Name</Th>
                <Th>Phone</Th>
                <Th className="hidden md:table-cell">Store</Th>
                <Th className="hidden lg:table-cell">City</Th>
                <Th>Status</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading && !data ? (
                <RowMessage colSpan={6}>
                  <Loader2 size={16} className="inline animate-spin" /> Loading…
                </RowMessage>
              ) : error ? (
                <RowMessage colSpan={6} tone="error">
                  {error}
                </RowMessage>
              ) : !data || data.items.length === 0 ? (
                <RowMessage colSpan={6}>
                  No users found.{" "}
                  <button
                    onClick={() => setShowAdd(true)}
                    className="text-moto-blue hover:underline"
                  >
                    Add the first one →
                  </button>
                </RowMessage>
              ) : (
                data.items.map((u) => (
                  <tr key={u.id} className="transition-colors hover:bg-white/[0.02]">
                    <Td>
                      <div className="font-medium text-mute-50">{u.name}</div>
                      <div className="text-xs text-mute-500">{u.email}</div>
                    </Td>
                    <Td>
                      <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs text-mute-200">
                        {u.phone}
                      </code>
                    </Td>
                    <Td className="hidden md:table-cell text-mute-300">
                      {u.storeId}
                      <div className="text-xs text-mute-500">{u.storePincode}</div>
                    </Td>
                    <Td className="hidden lg:table-cell text-mute-300">
                      {u.city}
                      <div className="text-xs text-mute-500">{u.state}</div>
                    </Td>
                    <Td>
                      <StatusPill status={u.status} />
                    </Td>
                    <Td className="text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/admin/users/${u.id}/progress`}
                          aria-label="View training progress"
                          title="View training progress"
                          className="inline-flex h-8 items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3 text-xs font-medium text-mute-200 transition-colors hover:border-moto-blue/40 hover:text-moto-blue"
                        >
                          <TrendingUp size={12} />
                          <span className="hidden sm:inline">Progress</span>
                        </Link>
                        <button
                          onClick={() => toggleStatus(u)}
                          disabled={actingId === u.id}
                          className="inline-flex h-8 items-center justify-center rounded-full border border-white/10 bg-white/5 px-3 text-xs font-medium text-mute-200 transition-colors hover:border-white/20 hover:text-mute-50 disabled:opacity-50"
                        >
                          {actingId === u.id ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : u.status === "ACTIVE" ? (
                            "Close"
                          ) : (
                            "Reopen"
                          )}
                        </button>
                      </div>
                    </Td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {data && data.total > 0 ? (
          <div className="flex items-center justify-between border-t border-white/5 px-4 py-3 text-xs text-mute-400">
            <span>
              {(data.page - 1) * data.pageSize + 1}
              {"–"}
              {Math.min(data.page * data.pageSize, data.total)} of {data.total}
            </span>
            <div className="flex items-center gap-1">
              <PageBtn disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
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
      </div>

      <AddUserDialog
        open={showAdd}
        onClose={() => setShowAdd(false)}
        onCreated={() => fetchList()}
      />
    </AdminShell>
  );
}

/* ---------- bits ---------- */

function Th({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <th className={`px-4 py-3 font-semibold ${className}`}>{children}</th>;
}

function Td({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <td className={`px-4 py-3 align-middle ${className}`}>{children}</td>;
}

function RowMessage({
  children,
  colSpan,
  tone,
}: {
  children: React.ReactNode;
  colSpan: number;
  tone?: "error";
}) {
  return (
    <tr>
      <td
        colSpan={colSpan}
        className={`px-4 py-12 text-center text-sm ${
          tone === "error" ? "text-moto-batwing" : "text-mute-400"
        }`}
      >
        {children}
      </td>
    </tr>
  );
}

function StatusPill({ status }: { status: "ACTIVE" | "CLOSED" }) {
  const isActive = status === "ACTIVE";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
        isActive
          ? "bg-emerald-400/10 text-emerald-300"
          : "bg-mute-600/20 text-mute-400"
      }`}
    >
      <span
        className={`size-1.5 rounded-full ${
          isActive ? "bg-emerald-400" : "bg-mute-500"
        }`}
      />
      {isActive ? "Active" : "Closed"}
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
    { key: "ACTIVE", label: "Active" },
    { key: "CLOSED", label: "Closed" },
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
