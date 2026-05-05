import Image from "next/image";
import Link from "next/link";

type LogoProps = {
  size?: number;
  withWordmark?: boolean;
  href?: string;
};

export function Logo({ size = 32, withWordmark = true, href = "/" }: LogoProps) {
  const content = (
    <div className="flex items-center gap-2">
      <Image
        src="/logo-placeholder.svg"
        alt="Motorola"
        width={size}
        height={size}
        priority
      />
      {withWordmark ? (
        <span className="hidden sm:inline text-base font-semibold tracking-tight">
          Motorola Sales Training
        </span>
      ) : null}
    </div>
  );
  return href ? (
    <Link href={href} aria-label="Home" className="inline-flex">
      {content}
    </Link>
  ) : (
    content
  );
}
