"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

type Tab = "agent" | "admin";

function LoginPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  // Tab is fully derived from the URL — no useState + useEffect dance, which
  // would cause the cascading-renders warning in React 19. Switching tabs
  // updates the URL via setTab below; "?role=admin" => Admin, anything else
  // => Sales Agent. Bonus: the browser back/forward buttons work for free.
  const tab: Tab = params.get("role") === "admin" ? "admin" : "agent";

  function setTab(next: Tab) {
    const sp = new URLSearchParams(params.toString());
    if (next === "admin") sp.set("role", "admin");
    else sp.delete("role");
    const qs = sp.toString();
    router.replace(qs ? `/login?${qs}` : "/login", { scroll: false });
  }

  return (
    <section className="relative isolate flex flex-1 items-center justify-center px-5 py-16 sm:px-8 sm:py-24">
      <div className="bg-batwing-glow breathe-glow absolute inset-0 -z-10" aria-hidden />
      <div className="bg-dotgrid absolute inset-0 -z-10" aria-hidden />

      <div className="w-full max-w-md">
        {/* Brand mark */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="relative mb-4 breathe">
            <div
              aria-hidden
              className="absolute inset-0 -z-10 scale-150 rounded-full bg-moto-batwing/30 blur-2xl"
            />
            <Image
              src="/motorola-logo.webp"
              alt="Motorola"
              width={56}
              height={56}
              priority
              className="rounded-full"
            />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-mute-50 sm:text-3xl">
            Sign in
          </h1>
          <p className="mt-1.5 text-sm text-mute-400">
            Welcome back. Choose how you want to sign in.
          </p>
        </div>

        {/* Card */}
        <div className="card-surface rounded-2xl p-6 sm:p-8">
          <TabStrip tab={tab} setTab={setTab} />
          <div className="mt-6">
            {tab === "agent" ? <AgentForm /> : <AdminForm />}
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-mute-500">
          Need help?{" "}
          <Link href="/" className="text-mute-200 hover:text-mute-50">
            Back to home
          </Link>
        </p>
      </div>
    </section>
  );
}

export default function LoginPage() {
  // Suspense boundary required because useSearchParams() suspends.
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  );
}

/* ---------- subcomponents ---------- */

function TabStrip({
  tab,
  setTab,
}: {
  tab: Tab;
  setTab: (t: Tab) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-full border border-white/10 bg-white/3 p-1 text-sm">
      {(["agent", "admin"] as const).map((key) => (
        <button
          key={key}
          type="button"
          onClick={() => setTab(key)}
          className={`h-9 rounded-full font-medium transition-colors ${
            tab === key
              ? "bg-white text-ink-950"
              : "text-mute-400 hover:text-mute-200"
          }`}
        >
          {key === "agent" ? "Sales Agent" : "Admin"}
        </button>
      ))}
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="mt-4 rounded-lg border border-moto-batwing/30 bg-moto-batwing/10 px-3 py-2 text-sm text-mute-50"
    >
      {message}
    </div>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-mute-400">
      {children}
    </label>
  );
}

function inputClass() {
  return "block w-full rounded-lg border border-white/10 bg-white/5 px-3.5 text-sm text-mute-50 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40";
}

function PrimaryButton({
  loading,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <button
      {...rest}
      disabled={loading || rest.disabled}
      className="inline-flex h-11 w-full items-center justify-center rounded-full bg-white px-6 text-sm font-semibold text-ink-950 transition-transform duration-150 hover:scale-[1.01] hover:bg-mute-200 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {loading ? <Spinner /> : children}
    </button>
  );
}

function Spinner() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      className="animate-spin"
      aria-hidden
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" opacity="0.25" />
      <path
        d="M21 12a9 9 0 00-9-9"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/* ---------- Admin login ---------- */

function AdminForm() {
  const router = useRouter();
  const { refresh } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.post("/api/auth/admin/login", { email, password });
      await refresh();
      router.push("/admin");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign in failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="space-y-4">
        <div>
          <FieldLabel>Email</FieldLabel>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@motorola.test"
            required
            className={`${inputClass()} h-11`}
          />
        </div>
        <div>
          <FieldLabel>Password</FieldLabel>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className={`${inputClass()} h-11 pr-11`}
            />
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-md text-mute-400 transition-colors hover:bg-white/5 hover:text-mute-50"
            >
              {showPassword ? (
                <EyeOff size={18} aria-hidden />
              ) : (
                <Eye size={18} aria-hidden />
              )}
            </button>
          </div>
        </div>
      </div>
      {error ? <ErrorBox message={error} /> : null}
      <div className="mt-6">
        <PrimaryButton type="submit" loading={loading}>
          Sign in
        </PrimaryButton>
      </div>
    </form>
  );
}

/* ---------- Sales Agent OTP ---------- */

type OtpStep = "phone" | "code";

function AgentForm() {
  const router = useRouter();
  const { refresh } = useAuth();
  const [step, setStep] = useState<OtpStep>("phone");
  const [phone, setPhone] = useState("+91");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);

  async function requestOtp(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setInfo(null);
    setDevCode(null);
    setLoading(true);
    try {
      const { data: res } = await api.post<{ ok: boolean; devCode?: string }>(
        "/api/auth/user/request-otp",
        { phone },
      );
      setStep("code");
      if (res.devCode) {
        setDevCode(res.devCode);
        setInfo("OTP shown below — no SMS provider configured.");
      } else {
        setInfo("OTP sent to your phone.");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to send OTP");
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.post("/api/auth/user/verify-otp", { phone, code });
      await refresh();
      router.push("/agent");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Verification failed");
    } finally {
      setLoading(false);
    }
  }

  if (step === "phone") {
    return (
      <form onSubmit={requestOtp} noValidate>
        <FieldLabel>Phone number</FieldLabel>
        <input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+919876543210"
          required
          className={`${inputClass()} h-11`}
        />
        <p className="mt-1.5 text-xs text-mute-500">
          E.164 format (e.g. <code className="rounded bg-white/5 px-1 py-0.5">+919876543210</code>).
        </p>
        {error ? <ErrorBox message={error} /> : null}
        <div className="mt-6">
          <PrimaryButton type="submit" loading={loading}>
            Send OTP
          </PrimaryButton>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={verifyOtp} noValidate>
      <FieldLabel>6-digit code</FieldLabel>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        placeholder="000000"
        required
        className={`${inputClass()} h-12 text-center text-xl tracking-[0.4em] font-semibold`}
      />
      <p className="mt-1.5 text-xs text-mute-500">Sent to {phone}.</p>
      {/* Shown whenever the backend returns devCode (i.e. no Twilio configured). */}
      {devCode ? (
        <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-center">
          <p className="text-[10px] font-medium uppercase tracking-widest text-emerald-400">
            Your OTP
          </p>
          <p className="mt-1 text-2xl font-bold tracking-[0.5em] text-emerald-300">
            {devCode}
          </p>
        </div>
      ) : null}
      {info ? (
        <div className="mt-3 rounded-lg border border-moto-blue/30 bg-moto-blue/5 px-3 py-2 text-xs text-mute-200">
          {info}
        </div>
      ) : null}
      {error ? <ErrorBox message={error} /> : null}
      <div className="mt-6 space-y-2">
        <PrimaryButton type="submit" loading={loading}>
          Verify &amp; sign in
        </PrimaryButton>
        <div className="flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={() => {
              setStep("phone");
              setCode("");
              setError(null);
              setInfo(null);
              setDevCode(null);
            }}
            className="text-mute-400 hover:text-mute-50"
          >
            ← Change number
          </button>
          <button
            type="button"
            onClick={() => requestOtp()}
            disabled={loading}
            className="text-mute-400 hover:text-mute-50 disabled:opacity-50"
          >
            Resend code
          </button>
        </div>
      </div>
    </form>
  );
}
