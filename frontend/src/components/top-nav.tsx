import Link from "next/link";
import { Logo } from "./logo";
import { LanguageSwitcher } from "./language-switcher";

export function TopNav() {
  return (
    <header className="sticky top-0 z-30 w-full border-b border-moto-gray-100 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo size={28} />
        <div className="flex items-center gap-3">
          <LanguageSwitcher />
          <Link
            href="/login"
            className="hidden sm:inline-flex h-9 items-center justify-center rounded-md bg-moto-blue px-4 text-sm font-medium text-white transition-opacity hover:opacity-90"
          >
            Sign in
          </Link>
        </div>
      </div>
    </header>
  );
}
