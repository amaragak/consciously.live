import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "@/lib/spa-nav";
import { SelectChevron } from "@/components/select-chevron";
import {
  loadSayPositivelyFindings,
  subscribeSayPositively,
} from "@/lib/say-positively";

export function ManifestSayPositivelyRow({
  className,
}: {
  className?: string;
} = {}) {
  const [count, setCount] = useState(
    () => loadSayPositivelyFindings().length,
  );

  useEffect(() => {
    const sync = () => setCount(loadSayPositivelyFindings().length);
    sync();
    return subscribeSayPositively(sync);
  }, []);

  if (count === 0) return null;

  const row = (
    <Link
      href="/manifest/say-positively"
      className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3.5 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
    >
      <span
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-link"
        aria-hidden
      >
        <Sparkles className="size-[18px]" strokeWidth={1.8} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold leading-tight text-foreground">
          Say it positively
        </span>
        <span className="mt-0.5 block truncate text-[12.5px] leading-snug text-muted">
          {count} {count === 1 ? "line could" : "lines could"} be said more
          positively
        </span>
      </span>
      <SelectChevron direction="right" className="shrink-0" />
    </Link>
  );
  return className ? <div className={className}>{row}</div> : row;
}
