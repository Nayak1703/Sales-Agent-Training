"use client";

import { useEffect, useState } from "react";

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

  useEffect(() => {
    const saved = readCookie(COOKIE_KEY) as Lang | null;
    if (saved === "en" || saved === "hinglish") {
      setLang(saved);
    }
  }, []);

  const onChange = (next: Lang) => {
    setLang(next);
    writeCookie(COOKIE_KEY, next);
  };

  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="sr-only">Language</span>
      <select
        value={lang}
        onChange={(e) => onChange(e.target.value as Lang)}
        className="h-9 rounded-md border border-moto-gray-100 bg-white px-2 text-sm text-moto-black focus:outline-none focus:ring-2 focus:ring-moto-blue"
      >
        <option value="en">{LABEL.en}</option>
        <option value="hinglish">{LABEL.hinglish}</option>
      </select>
    </label>
  );
}
