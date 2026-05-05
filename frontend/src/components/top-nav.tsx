import Link from "next/link";
import { Logo } from "./logo";
import { LanguageSwitcher } from "./language-switcher";

export function TopNav() {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-white/5 bg-ink-950/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Logo size={28} />
        <div className="flex items-center gap-3">
          <LanguageSwitcher />
          <Link
            href="/login"
            className="inline-flex h-9 items-center justify-center rounded-full bg-white px-5 text-sm font-medium text-ink-950 transition-transform duration-150 hover:scale-[1.02] hover:bg-mute-200"
          >
            Sign in
          </Link>
        </div>
      </div>
    </header>
  );
}
