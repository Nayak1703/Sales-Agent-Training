"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { LayoutDashboard, Users, BookOpen, Bot, LogOut } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  disabled?: boolean;
};

const NAV: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/modules", label: "Modules", icon: BookOpen },
  { href: "/admin/chat-test", label: "Bot tester", icon: Bot },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, loading, logout } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!user || user.role !== "admin") {
      router.replace("/login?role=admin");
    }
  }, [user, loading, router]);

  async function onLogout() {
    await logout();
    router.replace("/login?role=admin");
  }

  if (loading)
    return <SimpleMessage title="Loading…" body="Verifying your session." />;
  if (!user || user.role !== "admin")
    return <SimpleMessage title="Redirecting…" body="Taking you to sign in." />;

  return (
    <div className="mx-auto flex w-full max-w-7xl gap-6 px-5 py-8 sm:px-8 sm:py-10">
      <Sidebar onLogout={onLogout} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function Sidebar({ onLogout }: { onLogout: () => void }) {
  const pathname = usePathname();
  return (
    <aside className="sticky top-24 hidden h-fit w-56 shrink-0 lg:block">
      <nav className="card-surface rounded-2xl p-3 text-sm">
        <p className="px-3 pb-2 pt-1 text-[10px] font-semibold uppercase tracking-wider text-mute-500">
          Admin
        </p>
        <ul className="space-y-0.5">
          {NAV.map((item) => {
            const isActive =
              pathname === item.href || pathname.startsWith(item.href + "/");
            const Icon = item.icon;
            const inner = (
              <span
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 transition-colors ${
                  item.disabled
                    ? "cursor-not-allowed text-mute-600"
                    : isActive
                      ? "bg-white/10 text-mute-50"
                      : "text-mute-400 hover:bg-white/5 hover:text-mute-50"
                }`}
              >
                <Icon size={16} />
                {item.label}
                {item.disabled ? (
                  <span className="ml-auto rounded-full bg-white/5 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-mute-500">
                    Soon
                  </span>
                ) : null}
              </span>
            );
            return (
              <li key={item.href}>
                {item.disabled ? inner : <Link href={item.href}>{inner}</Link>}
              </li>
            );
          })}
        </ul>
        <div className="mt-3 border-t border-white/5 pt-2">
          <button
            onClick={onLogout}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-mute-400 transition-colors hover:bg-white/5 hover:text-mute-50"
          >
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </nav>
    </aside>
  );
}

function SimpleMessage({ title, body }: { title: string; body: string }) {
  return (
    <section className="mx-auto w-full max-w-md px-5 py-24 text-center">
      <h1 className="text-xl font-semibold text-mute-50">{title}</h1>
      <p className="mt-2 text-sm text-mute-400">{body}</p>
    </section>
  );
}
