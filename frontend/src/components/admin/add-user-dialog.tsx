"use client";

import { useEffect, useRef, useState } from "react";
import { X, Loader2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";

type Props = {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
};

type FormState = {
  name: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  pincode: string;
  storeId: string;
  storePincode: string;
  language: "en" | "hinglish";
};

const empty: FormState = {
  name: "",
  email: "",
  phone: "+91",
  city: "",
  state: "",
  pincode: "",
  storeId: "",
  storePincode: "",
  language: "en",
};

export function AddUserDialog({ open, onClose, onCreated }: Props) {
  const [form, setForm] = useState<FormState>(empty);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [topError, setTopError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const firstFieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setForm(empty);
    setFieldErrors({});
    setTopError(null);
    firstFieldRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    setTopError(null);
    try {
      await api.post("/api/admin/users", form);
      onCreated();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VALIDATION_ERROR" && err.details) {
          setFieldErrors(err.details as Record<string, string[]>);
        }
        setTopError(err.message);
      } else {
        setTopError("Could not create user");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4 py-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-user-title"
    >
      {/* Backdrop */}
      <button
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-ink-950/80 backdrop-blur-sm"
      />

      {/* Card */}
      <form
        onSubmit={onSubmit}
        className="relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-ink-900 shadow-2xl shadow-black/60"
        noValidate
      >
        <header className="flex items-start justify-between border-b border-white/5 px-6 py-4">
          <div>
            <h2 id="add-user-title" className="text-base font-semibold text-mute-50">
              Add a sales agent
            </h2>
            <p className="mt-0.5 text-xs text-mute-400">
              They&apos;ll sign in via OTP to the phone number you provide.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1.5 text-mute-400 transition-colors hover:bg-white/5 hover:text-mute-50"
          >
            <X size={18} />
          </button>
        </header>

        <div className="space-y-4 px-6 py-5">
          <Field label="Full name" error={fieldErrors.name?.[0]}>
            <input
              ref={firstFieldRef}
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
              required
              autoComplete="name"
              className={inputCls}
              placeholder="Ravi Kumar"
            />
          </Field>

          <Field label="Email" error={fieldErrors.email?.[0]}>
            <input
              type="email"
              value={form.email}
              onChange={(e) => update("email", e.target.value)}
              required
              autoComplete="email"
              className={inputCls}
              placeholder="ravi@example.com"
            />
          </Field>

          <Field label="Phone (E.164)" error={fieldErrors.phone?.[0]} hint="e.g. +919876543210">
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => update("phone", e.target.value)}
              required
              inputMode="tel"
              className={inputCls}
              placeholder="+919876543210"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="City" error={fieldErrors.city?.[0]}>
              <input
                value={form.city}
                onChange={(e) => update("city", e.target.value)}
                required
                className={inputCls}
                placeholder="Mumbai"
              />
            </Field>
            <Field label="State" error={fieldErrors.state?.[0]}>
              <input
                value={form.state}
                onChange={(e) => update("state", e.target.value)}
                required
                className={inputCls}
                placeholder="Maharashtra"
              />
            </Field>
            <Field label="Pincode" error={fieldErrors.pincode?.[0]}>
              <input
                value={form.pincode}
                onChange={(e) => update("pincode", e.target.value)}
                required
                inputMode="numeric"
                className={inputCls}
                placeholder="400001"
              />
            </Field>
            <Field label="Store ID" error={fieldErrors.storeId?.[0]}>
              <input
                value={form.storeId}
                onChange={(e) => update("storeId", e.target.value)}
                required
                className={inputCls}
                placeholder="STR-IN-001"
              />
            </Field>
            <Field label="Store pincode" error={fieldErrors.storePincode?.[0]}>
              <input
                value={form.storePincode}
                onChange={(e) => update("storePincode", e.target.value)}
                required
                inputMode="numeric"
                className={inputCls}
                placeholder="400001"
              />
            </Field>
            <Field label="Language" error={fieldErrors.language?.[0]}>
              <select
                value={form.language}
                onChange={(e) => update("language", e.target.value as FormState["language"])}
                className={`${inputCls} appearance-none`}
              >
                <option value="en">English</option>
                <option value="hinglish">Hinglish</option>
              </select>
            </Field>
          </div>

          {topError ? (
            <div className="rounded-lg border border-moto-batwing/30 bg-moto-batwing/10 px-3 py-2 text-sm text-mute-50">
              {topError}
            </div>
          ) : null}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-white/5 bg-white/[0.015] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="inline-flex h-10 items-center justify-center rounded-full border border-white/15 bg-transparent px-5 text-sm font-medium text-mute-200 transition-colors hover:border-white/25 hover:text-mute-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-10 min-w-[140px] items-center justify-center rounded-full bg-white px-5 text-sm font-semibold text-ink-950 transition-transform hover:scale-[1.01] hover:bg-mute-200 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? <Loader2 size={16} className="animate-spin" /> : "Create user"}
          </button>
        </footer>
      </form>
    </div>
  );
}

const inputCls =
  "block h-10 w-full rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-mute-50 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40";

function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-mute-400">
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-xs text-moto-batwing">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-mute-500">{hint}</p>
      ) : null}
    </div>
  );
}
