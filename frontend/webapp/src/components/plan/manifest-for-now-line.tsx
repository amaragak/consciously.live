/**
 * Quiet “for now” banner (consciously-manifest-getting-started).
 */

import { SelectChevron } from "@/components/select-chevron";
import { Link } from "@/lib/spa-nav";

export function ManifestForNowLine({
  text,
  href,
}: {
  text: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="mb-3 flex w-full items-center gap-2 rounded-2xl bg-accent-soft px-3.5 py-3 text-left text-[13px] leading-snug text-muted"
    >
      <span className="min-w-0 flex-1">{text}</span>
      <SelectChevron direction="right" className="shrink-0 text-muted" />
    </Link>
  );
}
