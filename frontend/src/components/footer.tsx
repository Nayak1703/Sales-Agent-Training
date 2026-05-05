export function Footer() {
  return (
    <footer className="mt-auto border-t border-white/5 bg-ink-950">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5 sm:px-8">
        <span className="text-xs text-mute-500">
          © {new Date().getFullYear()} Motorola Sales Training
        </span>
        <span className="hidden sm:inline text-xs text-mute-500">
          Internal training portal
        </span>
      </div>
    </footer>
  );
}
