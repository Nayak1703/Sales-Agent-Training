"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Logo } from "./logo";
import { LanguageSwitcher } from "./language-switcher";
import { useAuth, type AuthUser } from "@/lib/auth-context";

export function TopNav() {
  const router = useRouter();
  const { user, loading, logout } = useAuth();

  async function handleLogout() {
    await logout();
    router.replace("/");
  }

  return (
    <header className="sticky top-0 z-40 w-full border-b border-white/5 bg-ink-950/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Logo size={28} />
        <div className="flex items-center gap-3">
          <LanguageSwitcher />
          {loading ? (
            <div
              aria-hidden
              className="h-9 w-24 animate-pulse rounded-full bg-white/5"
            />
          ) : user ? (
            <UserMenu user={user} onLogout={handleLogout} />
          ) : (
            <Link
              href="/login"
              className="inline-flex h-9 items-center justify-center rounded-full bg-white px-5 text-sm font-medium text-ink-950 transition-transform duration-150 hover:scale-[1.02] hover:bg-mute-200"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

function UserMenu({
  user,
  onLogout,
}: {
  user: AuthUser;
  onLogout: () => void;
}) {
  const isAdmin = user.role === "admin";
  const label = isAdmin ? "Admin" : "Sales Agent";
  const dotClass = isAdmin ? "bg-moto-batwing" : "bg-moto-blue";
  const home = isAdmin ? "/admin" : "/agent";

  return (
    <div className="flex items-center gap-2">
      <Link
        href={home}
        className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3.5 text-xs font-medium text-mute-200 transition-colors hover:border-white/20 hover:bg-white/10"
      >
        <span className={`size-1.5 rounded-full ${dotClass}`} />
        {label}
      </Link>
      <button
        onClick={onLogout}
        aria-label="Sign out"
        title="Sign out"
        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 text-xs font-medium text-mute-200 transition-colors hover:border-moto-batwing/40 hover:bg-moto-batwing/10 hover:text-mute-50"
      >
        <LogOut size={14} />
        <span className="hidden sm:inline">Sign out</span>
      </button>
    </div>
  );
}
