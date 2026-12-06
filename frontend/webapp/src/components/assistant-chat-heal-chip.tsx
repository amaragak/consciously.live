/**
 * Heal attachment chip for Consciously Chat (talk-it-through).
 */

import { healItemHref } from "@/lib/entity-href";
import { healItemColorDeep } from "@/lib/heal-item-colors";
import { healItemById, loadHealStore } from "@/lib/heal-store";
import { Link } from "@/lib/spa-nav";
import { X } from "lucide-react";

export function AssistantChatHealChip({
  healItemId,
  removable,
  asLink,
  onRemove,
}: {
  healItemId: string;
  removable?: boolean;
  asLink?: boolean;
  onRemove?: () => void;
}) {
  const item = healItemById(loadHealStore(), healItemId);
  const name = item?.title.trim() || "Heal";
  const color = healItemColorDeep(item?.colorId);
  const href = item ? healItemHref(item) : `/heal/${encodeURIComponent(healItemId)}`;

  const inner = (
    <span
      className={`inline-flex h-[34px] max-w-full items-center gap-2 rounded-[10px] border border-accent/40 bg-accent-soft/50 py-0 pl-1.5 text-[13px] ${
        removable || !asLink ? "pr-1.5" : "pr-2.5"
      }`}
    >
      <span
        className="size-5 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
        aria-hidden
      />
      <span className="min-w-0 truncate font-semibold text-foreground">
        Heal · {name}
      </span>
      {removable && onRemove ? (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onRemove();
          }}
          aria-label="Remove Heal attachment"
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
        </button>
      ) : null}
    </span>
  );

  if (asLink) {
    return (
      <Link
        href={href}
        className="inline-flex min-w-0 max-w-full no-underline"
        aria-label={`Open Heal item ${name}`}
      >
        {inner}
      </Link>
    );
  }

  return inner;
}
