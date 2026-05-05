"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";

export default function AgentDashboard() {
  const router = useRouter();
  const { user, loading, logout } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!user || user.role !== "user") {
      router.replace("/login");
    }
  }, [user, loading, router]);

  async function onLogout() {
    await logout();
    router.replace("/login");
  }

  if (loading) {
    return <Message title="Loading…" body="Verifying your session." />;
  }
  if (!user || user.role !== "user") {
    return <Message title="Redirecting…" body="Taking you to sign in." />;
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
          Signed in as{" "}
          <code className="rounded bg-white/5 px-1.5 py-0.5">{user.sub}</code>.
          Training modules and the WhatsApp assistant land in the next steps.
        </p>
        <button
          onClick={onLogout}
          className="mt-8 inline-flex h-10 items-center justify-center rounded-full border border-white/15 bg-white/5 px-5 text-sm font-medium text-mute-50 transition-colors hover:border-white/25 hover:bg-white/10"
        >
          Sign out
        </button>
      </div>
    </section>
  );
}

function Message({ title, body }: { title: string; body: string }) {
  return (
    <section className="mx-auto w-full max-w-md px-5 py-24 text-center">
      <h1 className="text-xl font-semibold text-mute-50">{title}</h1>
      <p className="mt-2 text-sm text-mute-400">{body}</p>
    </section>
  );
}
