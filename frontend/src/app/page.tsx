import Image from "next/image";
import Link from "next/link";
import { FeatureCard } from "@/components/feature-card";

export default function Home() {
  return (
    <>
      {/* HERO */}
      <section className="relative isolate overflow-hidden">
        {/* Layered backdrop: dot grid + soft red/blue glow */}
        <div className="bg-dotgrid absolute inset-0 -z-10" aria-hidden />
        <div className="bg-batwing-glow absolute inset-0 -z-10" aria-hidden />

        <div className="mx-auto flex max-w-6xl flex-col items-center px-5 pt-20 pb-24 text-center sm:px-8 sm:pt-28 sm:pb-32">
          {/* Eyebrow pill */}
          <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/3 px-3.5 py-1.5 text-xs font-medium text-mute-200 backdrop-blur-sm">
            <span className="size-1.5 rounded-full bg-moto-batwing" />
            For Motorola sales agents
          </div>

          {/* Hero artwork — large M with halo */}
          <div className="relative mb-10">
            <div
              aria-hidden
              className="absolute inset-0 -z-10 scale-150 rounded-full bg-moto-batwing/30 blur-3xl"
            />
            <Image
              src="/logo-placeholder.svg"
              alt=""
              aria-hidden
              width={88}
              height={88}
              priority
              className="drop-shadow-[0_8px_24px_rgba(225,20,10,0.45)]"
            />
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
              className="inline-flex h-12 w-full items-center justify-center rounded-full bg-white px-7 text-sm font-semibold text-ink-950 transition-transform hover:scale-[1.02] hover:bg-mute-200 sm:w-auto"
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
              className="inline-flex h-12 w-full items-center justify-center rounded-full border border-white/15 bg-white/3 px-7 text-sm font-semibold text-mute-50 backdrop-blur-sm transition-colors hover:border-white/25 hover:bg-white/6 sm:w-auto"
            >
              Admin sign in
            </Link>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section className="mx-auto w-full max-w-6xl px-5 pb-24 sm:px-8">
        <div className="mb-10 flex items-end justify-between">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-mute-50 sm:text-3xl">
              Everything an agent needs on the floor
            </h2>
            <p className="mt-2 max-w-xl text-sm text-mute-400">
              One platform. One source of product truth. Available on web and WhatsApp.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
      </section>
    </>
  );
}
