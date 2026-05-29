import Image from "next/image";
import Link from "next/link";
import { FeatureCard } from "@/components/feature-card";
import { BreatheScrollDriver } from "@/components/breathe-scroll-driver";

export default function Home() {
  return (
    <>
      <BreatheScrollDriver />

      {/* HERO */}
      <section className="relative isolate overflow-hidden">
        {/* Layered backdrop: dot grid + breathing Motorola-blue glow */}
        <div className="bg-dotgrid absolute inset-0 -z-10" aria-hidden />
        <div className="bg-batwing-glow breathe-glow absolute inset-0 -z-10" aria-hidden />

        <div className="mx-auto flex max-w-6xl flex-col items-center px-5 pt-20 pb-24 text-center sm:px-8 sm:pt-28 sm:pb-32">
          {/* Eyebrow pill */}
          <div className="mb-20 inline-flex items-center gap-2 rounded-full border border-moto-blue/20 bg-moto-blue/5 px-3.5 py-1.5 text-xs font-medium text-mute-200 backdrop-blur-sm sm:mb-24">
            <span className="size-1.5 rounded-full bg-moto-blue breathe-strong" />
            For Motorola sales agents
          </div>

          {/* Hero artwork — Motorola batwing with sonar + orbit + breathing */}
          <div className="relative mb-10 size-48 sm:size-56">
            {/* Breathing color glow behind logo — synced to logo's rhythm */}
            <div
              aria-hidden
              className="hero-breathe-glow absolute inset-0 -z-10 scale-[1.6] rounded-full bg-moto-batwing/20 blur-3xl"
            />
            <div
              aria-hidden
              className="hero-breathe-glow absolute inset-0 -z-10 scale-[2] rounded-full bg-moto-blue/15 blur-3xl"
            />

            {/* Sonar ripple rings — emanate outward from the logo center
                all the way to viewport edges. Negative delays seed the
                loop so all phases are visible on first paint. Hero
                section's overflow-hidden clips rings at the section
                bounds. */}
            <div
              aria-hidden
              className="sonar-ring-bright"
              style={{ animationDelay: "0s" }}
            />
            <div
              aria-hidden
              className="sonar-ring"
              style={{ animationDelay: "-1.375s" }}
            />
            <div
              aria-hidden
              className="sonar-ring"
              style={{ animationDelay: "-2.75s" }}
            />
            <div
              aria-hidden
              className="sonar-ring"
              style={{ animationDelay: "-4.125s" }}
            />

            {/* One-shot intro burst — plays once on page load */}
            <div aria-hidden className="sonar-flash" />
            <div aria-hidden className="sonar-burst" />

            {/* Two orbiting concentric rings — Motorola blue gradients */}
            <div
              aria-hidden
              className="orbit-slow absolute inset-[-18px] rounded-full border border-moto-blue/30"
              style={{
                background:
                  "conic-gradient(from 0deg, transparent 0deg, rgba(0,165,229,0.45) 90deg, transparent 180deg, rgba(0,202,255,0.35) 270deg, transparent 360deg)",
                WebkitMask:
                  "radial-gradient(circle, transparent 56%, black 58%, black 100%)",
                mask: "radial-gradient(circle, transparent 56%, black 58%, black 100%)",
              }}
            />
            <div
              aria-hidden
              className="orbit-reverse absolute inset-[-34px] rounded-full border border-moto-batwing/30"
              style={{
                background:
                  "conic-gradient(from 90deg, transparent 0deg, rgba(0,95,190,0.45) 110deg, transparent 220deg, rgba(54,148,237,0.35) 330deg, transparent 360deg)",
                WebkitMask:
                  "radial-gradient(circle, transparent 60%, black 62%, black 100%)",
                mask: "radial-gradient(circle, transparent 60%, black 62%, black 100%)",
              }}
            />

            {/* The logo itself — synced to the glow's rhythm */}
            <div className="hero-breathe-logo absolute inset-0 flex items-center justify-center">
              <Image
                src="/motorola-logo.webp"
                alt="Motorola"
                width={160}
                height={160}
                priority
                className="drop-shadow-[0_8px_32px_rgba(0,95,190,0.65)]"
              />
            </div>
          </div>

          <h1 className="text-display-gradient text-balance text-5xl font-bold leading-[1.05] tracking-tight sm:text-6xl md:text-7xl">
            Train better.
            <br />
            Sell more.
          </h1>

          <p className="mt-6 max-w-xl text-balance text-base leading-relaxed text-mute-400 sm:text-lg">
            Modules, quizzes and a WhatsApp assistant — built on the Motorola product
            knowledge base. Designed for the showroom floor.
          </p>

          <div className="mt-10 flex w-full flex-col items-center gap-3 sm:w-auto sm:flex-row">
            <Link
              href="/login"
              className="sweep-shine inline-flex h-12 w-full items-center justify-center rounded-full bg-moto-batwing px-7 text-sm font-semibold text-white transition-transform hover:scale-[1.02] hover:bg-moto-batwing-shade-30 sm:w-auto"
            >
              Sign in as Sales Agent
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden
                className="ml-1.5"
              >
                <path
                  d="M5 12h14M13 5l7 7-7 7"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </Link>
            <Link
              href="/login?role=admin"
              className="inline-flex h-12 w-full items-center justify-center rounded-full border border-moto-blue/30 bg-white/3 px-7 text-sm font-semibold text-mute-50 backdrop-blur-sm transition-colors hover:border-moto-blue/60 hover:bg-moto-blue/10 sm:w-auto"
            >
              Admin sign in
            </Link>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section className="mx-auto w-full max-w-6xl px-5 pt-8 pb-28 sm:px-8 sm:pt-12 sm:pb-32">
        <div className="breathe-scroll mb-14 flex items-end justify-between sm:mb-16">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-mute-50 sm:text-3xl">
              Everything an agent needs on the floor
            </h2>
            <p className="mt-3 max-w-xl text-sm text-mute-400">
              One platform. One source of product truth. Available on web and WhatsApp.
            </p>
          </div>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 sm:gap-7 lg:grid-cols-3 lg:gap-8">
          <div className="breathe-scroll">
            <FeatureCard
              title="Training modules"
              description="Admins build modules from PDFs, slide decks, videos and links. Agents read, watch and progress section by section."
              accent="red"
              icon={
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path
                    d="M4 4h11a3 3 0 013 3v13a2 2 0 00-2-2H4V4z"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M4 4v14"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              }
            />
          </div>
          <div className="breathe-scroll">
            <FeatureCard
              title="Quizzes & progress"
              description="Each section ends with a check-for-understanding. Pass to unlock the next. Admins see exactly who knows what."
              accent="blue"
              icon={
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path
                    d="M5 12l4 4L19 6"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              }
            />
          </div>
          <div className="breathe-scroll">
            <FeatureCard
              title="WhatsApp assistant"
              description="Stuck with a customer? Ping the bot in English or Hinglish. It answers from the same knowledge base — no hallucinations."
              accent="neutral"
              icon={
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path
                    d="M5 19l1.2-3.6A8 8 0 1110 18a8 8 0 01-5-1z"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                </svg>
              }
            />
          </div>
        </div>
      </section>
    </>
  );
}
