"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { api, ApiError } from "@/lib/api";

type FormState = {
  title: string;
  productName: string;
  modelName: string;
  category: string;
  description: string;
};

const empty: FormState = {
  title: "",
  productName: "",
  modelName: "",
  category: "",
  description: "",
};

export default function NewModulePage() {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(empty);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [topError, setTopError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    setTopError(null);
    try {
      const { data } = await api.post<{ module: { id: string } }>(
        "/api/admin/modules",
        form,
      );
      router.replace(`/admin/modules/${data.module.id}?tab=sources`);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VALIDATION_ERROR" && err.details) {
          setFieldErrors(err.details as Record<string, string[]>);
        }
        setTopError(err.message);
      } else {
        setTopError("Could not create the module");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AdminShell>
      <div className="mb-6">
        <Link
          href="/admin/modules"
          className="inline-flex items-center gap-1 text-xs font-medium text-mute-400 transition-colors hover:text-mute-50"
        >
          <ArrowLeft size={14} />
          Back to modules
        </Link>
      </div>

      <header className="mb-6">
        <p className="text-xs font-medium uppercase tracking-wide text-moto-batwing">
          New module
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-mute-50 sm:text-3xl">
          Create a training module
        </h1>
        <p className="mt-1.5 max-w-xl text-sm text-mute-400">
          Add the basics first — title, product, category. You can edit
          anything later. The next step is to upload product material and let
          AI draft the sections + quizzes.
        </p>
      </header>

      <form
        onSubmit={onSubmit}
        noValidate
        className="card-surface max-w-2xl rounded-2xl p-6 sm:p-8"
      >
        <div className="space-y-5">
          <Field label="Module title" error={fieldErrors.title?.[0]}>
            <input
              autoFocus
              value={form.title}
              onChange={(e) => update("title", e.target.value)}
              required
              className={inputCls}
              placeholder="Edge 70 Pro — Nightography Camera"
            />
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label="Product name"
              error={fieldErrors.productName?.[0]}
              hint="The full product as customers know it."
            >
              <input
                value={form.productName}
                onChange={(e) => update("productName", e.target.value)}
                required
                className={inputCls}
                placeholder="Motorola Edge 70 Pro"
              />
            </Field>

            <Field
              label="Model name"
              error={fieldErrors.modelName?.[0]}
              hint="Short SKU-style identifier."
            >
              <input
                value={form.modelName}
                onChange={(e) => update("modelName", e.target.value)}
                required
                className={inputCls}
                placeholder="Edge 70 Pro"
              />
            </Field>

            <Field
              label="Category"
              error={fieldErrors.category?.[0]}
              hint="What facet of the product does this module cover?"
            >
              <input
                value={form.category}
                onChange={(e) => update("category", e.target.value)}
                required
                className={inputCls}
                placeholder="Smartphone Camera"
              />
            </Field>
          </div>

          <Field
            label="Description"
            error={fieldErrors.description?.[0]}
            hint="One sentence — what will the agent learn?"
          >
            <textarea
              value={form.description}
              onChange={(e) => update("description", e.target.value)}
              rows={3}
              className={`${inputCls} h-auto resize-none py-2.5`}
              placeholder="Selling the Nightography low-light camera feature on the Edge 70 Pro to walk-in customers."
            />
          </Field>
        </div>

        {topError ? (
          <div className="mt-5 rounded-lg border border-moto-batwing/30 bg-moto-batwing/10 px-3 py-2 text-sm text-mute-50">
            {topError}
          </div>
        ) : null}

        <div className="mt-7 flex items-center justify-end gap-2">
          <Link
            href="/admin/modules"
            className="inline-flex h-10 items-center justify-center rounded-full border border-white/15 bg-transparent px-5 text-sm font-medium text-mute-200 transition-colors hover:border-white/25 hover:text-mute-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-10 min-w-[160px] items-center justify-center rounded-full bg-white px-5 text-sm font-semibold text-ink-950 transition-transform hover:scale-[1.01] hover:bg-mute-200 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              "Create &amp; continue"
            )}
          </button>
        </div>
      </form>
    </AdminShell>
  );
}

const inputCls =
  "block h-10 w-full rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-mute-50 placeholder:text-mute-500 focus:border-moto-blue focus:outline-none focus:ring-2 focus:ring-moto-blue/40";

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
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
