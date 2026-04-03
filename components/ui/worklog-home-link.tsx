import { Lobster_Two } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

export const worklogBrandFont = Lobster_Two({
  weight: ["400", "700"],
  subsets: ["latin"],
  display: "swap",
});

interface WorklogHomeLinkProps {
  className?: string;
  textClassName?: string;
  showText?: boolean;
  iconSize?: number;
}

interface WorklogBrandMarkProps {
  className?: string;
  textClassName?: string;
  iconClassName?: string;
  showText?: boolean;
  iconSize?: number;
  iconPriority?: boolean;
}

export function WorklogBrandMark({
  className,
  textClassName,
  iconClassName,
  showText = true,
  iconSize = 28,
  iconPriority = false,
}: WorklogBrandMarkProps) {
  return (
    <span
      className={cn("inline-flex items-center gap-2 select-none", className)}
    >
      <Image
        src="/branding/worklog-split-level-w-icon.svg"
        alt="Worklog"
        width={iconSize}
        height={iconSize}
        style={{ width: iconSize, height: iconSize }}
        className={cn("shrink-0", iconClassName)}
        priority={iconPriority}
      />
      {showText ? (
        <span
          className={cn(
            worklogBrandFont.className,
            "text-xl font-semibold tracking-tight dark:text-white text-gray-900",
            textClassName,
          )}
        >
          Worklog
        </span>
      ) : null}
    </span>
  );
}

export function WorklogHomeLink({
  className,
  textClassName,
  showText = true,
  iconSize = 28,
}: WorklogHomeLinkProps) {
  return (
    <Link
      href="/home"
      className={cn(
        "inline-flex items-center gap-2 rounded-lg px-2 py-1 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]",
        className,
      )}
      aria-label="Go to Home"
    >
      <WorklogBrandMark
        showText={showText}
        iconSize={iconSize}
        textClassName={textClassName}
      />
    </Link>
  );
}
