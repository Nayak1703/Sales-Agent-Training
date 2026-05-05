"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";

type Me = { user: { sub: string; role: "admin" | "user" } };

export default function AgentDashboard() {
  const router = useRouter();
  const [me, setMe] = useState<Me["user"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api<Me>("/api/auth/me");
        if (cancelled) return;
        if (data.user.role !== "user") {
          router.replace("/login");
          return;
        }
        setMe(data.user);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace("/login");
          return;
        }
        setError(err instanceof ApiError ? err.message : "Failed to load");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  }

  if (error) {
    return (
      <section className="mx-auto w-full max-w-md px-5 py-24 text-center">
        <h1 className="text-xl font-semibold text-mute-50">Something went wrong</h1>
        <p className="mt-2 text-sm text-mute-400">{error}</p>
      </section>
    );
  }

  if (!me) {
    return (
      <section className="mx-auto w-full max-w-md px-5 py-24 text-center">
        <h1 className="text-xl font-semibold text-mute-50">Loading…</h1>
        <p className="mt-2 text-sm text-mute-400">Verifying your session.</p>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
      <div className="card-surface rounded-2xl p-8">
        <p className="text-xs font-medium uppercase tracking-wide text-moto-blue">
          Sales Agent
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-mute-50">
          You&apos;re signed in
        </h1>
        <p className="mt-2 text-sm text-mute-400">
          Signed in as <code className="rounded bg-white/5 px-1.5 py-0.5">{me.sub}</code>.
          Training modules and the WhatsApp assistant land in the next steps.
        </p>
        <button
          onClick={logout}
          className="mt-8 inline-flex h-10 items-center justify-center rounded-full border border-white/15 bg-white/5 px-5 text-sm font-medium text-mute-50 transition-colors hover:border-white/25 hover:bg-white/10"
        >
          Sign out
        </button>
      </div>
    </section>
  );
}
