"use client";

import Link from "next/link";
import { Users, BookOpen, ArrowRight } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";

export default function AdminDashboard() {
  return (
    <AdminShell>
      <header className="mb-10">
        <p className="text-xs font-medium uppercase tracking-wide text-moto-batwing">
          Admin
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-mute-50 sm:text-4xl">
          Welcome back
        </h1>
        <p className="mt-2 text-sm text-mute-400 sm:text-base">
          Manage sales agents, training modules, and the knowledge base from here.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <DashCard
          href="/admin/users"
          title="Sales Agents"
          description="Add, view and manage agents on the floor."
          accent="blue"
          Icon={Users}
        />
        <DashCard
          href="/admin/modules"
          title="Training Modules"
          description="Build modules from PDFs, videos and links — coming next."
          accent="red"
          Icon={BookOpen}
          disabled
        />
      </div>
    </AdminShell>
  );
}

type DashCardProps = {
  href: string;
  title: string;
  description: string;
  accent: "blue" | "red";
  Icon: typeof Users;
  disabled?: boolean;
};

function DashCard({ href, title, description, accent, Icon, disabled }: DashCardProps) {
  const accentClass =
    accent === "blue"
      ? "bg-moto-blue/10 text-moto-blue"
      : "bg-moto-batwing/10 text-moto-batwing";

  const inner = (
    <div className="card-surface flex h-full flex-col rounded-2xl p-6 transition-transform duration-200 group-hover:-translate-y-0.5">
      <div className={`inline-flex size-10 items-center justify-center rounded-xl border border-white/10 ${accentClass}`}>
        <Icon size={20} />
      </div>
      <h2 className="mt-5 text-base font-semibold text-mute-50">{title}</h2>
      <p className="mt-1.5 text-sm text-mute-400">{description}</p>
      <div className="mt-6 flex items-center text-xs font-medium text-mute-400 transition-colors group-hover:text-mute-50">
        {disabled ? (
          <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] uppercase tracking-wider text-mute-500">
            Coming soon
          </span>
        ) : (
          <>
            Open <ArrowRight size={14} className="ml-1" />
          </>
        )}
      </div>
    </div>
  );

  if (disabled) {
    return <div className="group cursor-not-allowed opacity-60">{inner}</div>;
  }
  return (
    <Link href={href} className="group block">
      {inner}
    </Link>
  );
}
