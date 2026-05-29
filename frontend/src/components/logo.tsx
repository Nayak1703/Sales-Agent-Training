import Image from "next/image";
import Link from "next/link";

type LogoProps = {
  size?: number;
  withWordmark?: boolean;
  href?: string;
};

export function Logo({ size = 28, withWordmark = true, href = "/" }: LogoProps) {
  const content = (
    <div className="flex items-center gap-2.5">
      <Image
        src="/motorola-logo.webp"
        alt="Motorola"
        width={size}
        height={size}
        priority
        className="rounded-full"
      />
      {withWordmark ? (
        <span className="hidden sm:flex flex-col leading-tight">
          <span className="text-sm font-semibold tracking-tight text-mute-50">
            Motorola
          </span>
          <span className="text-[11px] font-medium tracking-wide text-mute-400">
            SALES TRAINING
          </span>
        </span>
      ) : null}
    </div>
  );
  return href ? (
    <Link
      href={href}
      aria-label="Home"
      className="inline-flex rounded-md outline-none transition-opacity hover:opacity-90"
    >
      {content}
    </Link>
  ) : (
    content
  );
}
