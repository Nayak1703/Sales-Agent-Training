"use client";

import { useEffect, useRef, useState } from "react";

type Lang = "en" | "hinglish";

const LABEL: Record<Lang, string> = {
  en: "English",
  hinglish: "Hinglish",
};

const COOKIE_KEY = "lang";

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[2]) : null;
}

function writeCookie(name: string, value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

export function LanguageSwitcher() {
  const [lang, setLang] = useState<Lang>("en");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const saved = readCookie(COOKIE_KEY) as Lang | null;
    if (saved === "en" || saved === "hinglish") setLang(saved);
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const choose = (next: Lang) => {
    setLang(next);
    writeCookie(COOKIE_KEY, next);
    setOpen(false);
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3.5 text-xs font-medium text-mute-200 transition-colors hover:border-white/20 hover:bg-white/10"
      >
        <span className="size-1.5 rounded-full bg-moto-blue" />
        {LABEL[lang]}
        <svg
          width="10"
          height="6"
          viewBox="0 0 10 6"
          fill="none"
          aria-hidden
          className={`ml-0.5 transition-transform ${open ? "rotate-180" : ""}`}
        >
          <path
            d="M1 1l4 4 4-4"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open ? (
        <ul
          role="listbox"
          className="absolute right-0 mt-2 w-40 overflow-hidden rounded-xl border border-white/10 bg-ink-800 p-1 shadow-2xl shadow-black/50"
        >
          {(Object.keys(LABEL) as Lang[]).map((key) => (
            <li key={key}>
              <button
                type="button"
                role="option"
                aria-selected={lang === key}
                onClick={() => choose(key)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors ${
                  lang === key
                    ? "bg-white/10 text-mute-50"
                    : "text-mute-200 hover:bg-white/5"
                }`}
              >
                {LABEL[key]}
                {lang === key ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path
                      d="M5 13l4 4L19 7"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
