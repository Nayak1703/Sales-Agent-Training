import type { ReactNode } from "react";

type FeatureCardProps = {
  title: string;
  description: string;
  icon: ReactNode;
  accent?: "blue" | "red" | "neutral";
};

const accentClass: Record<NonNullable<FeatureCardProps["accent"]>, string> = {
  blue: "from-moto-blue/15 to-transparent text-moto-blue",
  red: "from-moto-batwing/15 to-transparent text-moto-batwing",
  neutral: "from-white/5 to-transparent text-mute-200",
};

export function FeatureCard({
  title,
  description,
  icon,
  accent = "neutral",
}: FeatureCardProps) {
  return (
    <div className="card-surface group relative overflow-hidden rounded-2xl p-7 sm:p-8">
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${accentClass[accent]} opacity-50 transition-opacity duration-300 group-hover:opacity-80`}
      />
      <div className="relative">
        <div
          className={`inline-flex size-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 ${accentClass[accent].split(" ").pop()}`}
        >
          {icon}
        </div>
        <h3 className="mt-5 text-base font-semibold text-mute-50">{title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-mute-400">{description}</p>
      </div>
    </div>
  );
}
