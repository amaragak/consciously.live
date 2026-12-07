/**
 * Context attachment chips for Consciously Chat (consciously-chat-context-scope).
 */

import { X } from "lucide-react";
import { AssistantChatHealChip } from "@/components/assistant-chat-heal-chip";
import { lifeAreaHrefById } from "@/lib/entity-href";
import { lifeAreaColorToken } from "@/lib/ideate-life-area-colors";
import { journalHref } from "@/lib/journal-links";
import {
  formatJournalEntryCrumbDate,
  loadJournalStore,
} from "@/lib/journal-storage";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
import { Link } from "@/lib/spa-nav";
import type { AssistantChatAttachment } from "@/lib/assistant-chat-storage";

export function AssistantChatLifeAreaChip({
  lifeAreaId,
  removable,
  asLink,
  onRemove,
}: {
  lifeAreaId: string;
  removable?: boolean;
  asLink?: boolean;
  onRemove?: () => void;
}) {
  const dream = loadIdeateStore().dreams.find((d) => d.id === lifeAreaId);
  const name = dream?.title.trim() || "Life area";
  const color = lifeAreaColorToken(dream?.colorId).deep;
  const href = lifeAreaHrefById(lifeAreaId);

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
        Life area · {name}
      </span>
      {removable && onRemove ? (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onRemove();
          }}
          aria-label="Remove life area attachment"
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
        aria-label={`Open life area ${name}`}
      >
        {inner}
      </Link>
    );
  }

  return inner;
}

export function AssistantChatJournalChip({
  journalEntryId,
  removable,
  asLink,
  onRemove,
}: {
  journalEntryId: string;
  removable?: boolean;
  asLink?: boolean;
  onRemove?: () => void;
}) {
  const entry = loadJournalStore().entries.find((e) => e.id === journalEntryId);
  const date = formatJournalEntryCrumbDate(
    entry?.entryDate || entry?.createdAt || "",
  );
  const href = entry ? journalHref(entry) : "/journal/entries";

  const inner = (
    <span
      className={`inline-flex h-[34px] max-w-full items-center gap-2 rounded-[10px] border border-accent/40 bg-accent-soft/50 py-0 pl-2.5 text-[13px] ${
        removable || !asLink ? "pr-1.5" : "pr-2.5"
      }`}
    >
      <span className="min-w-0 truncate font-semibold text-foreground">
        Journal · {date || "Entry"}
      </span>
      {removable && onRemove ? (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onRemove();
          }}
          aria-label="Remove journal attachment"
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
        </button>
      ) : null}
    </span>
  );

  if (asLink && entry) {
    return (
      <Link
        href={href}
        className="inline-flex min-w-0 max-w-full no-underline"
        aria-label={`Open journal entry ${date}`}
      >
        {inner}
      </Link>
    );
  }

  return inner;
}

export function AssistantChatContextRow({
  attachments,
  removable,
  asLink,
  onRemove,
  className = "",
  /** When true (composer), hide the “Context for this chat” label. */
  compact,
}: {
  attachments: AssistantChatAttachment[];
  removable?: boolean;
  asLink?: boolean;
  onRemove?: (att: AssistantChatAttachment) => void;
  className?: string;
  compact?: boolean;
}) {
  if (!attachments.length) return null;

  const chips = attachments.map((att) => {
    const key = `${att.kind}:${att.id}`;
    const chipClass = "shrink-0 max-w-[min(100%,14rem)]";
    if (att.kind === "heal") {
      return (
        <span key={key} className={chipClass}>
          <AssistantChatHealChip
            healItemId={att.id}
            removable={removable}
            asLink={asLink}
            onRemove={
              removable && onRemove ? () => onRemove(att) : undefined
            }
          />
        </span>
      );
    }
    if (att.kind === "life_area") {
      return (
        <span key={key} className={chipClass}>
          <AssistantChatLifeAreaChip
            lifeAreaId={att.id}
            removable={removable}
            asLink={asLink}
            onRemove={
              removable && onRemove ? () => onRemove(att) : undefined
            }
          />
        </span>
      );
    }
    return (
      <span key={key} className={chipClass}>
        <AssistantChatJournalChip
          journalEntryId={att.id}
          removable={removable}
          asLink={asLink}
          onRemove={
            removable && onRemove ? () => onRemove(att) : undefined
          }
        />
      </span>
    );
  });

  // Composer: single horizontal scrolling row, no label (chips-in-composer).
  if (compact) {
    return (
      <div
        className={`-mx-0.5 flex flex-nowrap gap-1.5 overflow-x-auto px-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`.trim()}
        aria-label="Context for this chat"
      >
        {chips}
      </div>
    );
  }

  /* Was: labeled top bar under the chat list button (consciously-chat-chips-in-composer).
  return (
    <div className={`flex flex-col gap-1.5 ${className}`.trim()}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
        Context for this chat
      </p>
      <div className="flex flex-wrap gap-1.5">{chips}</div>
    </div>
  );
  */
  return (
    <div
      className={`flex flex-nowrap gap-1.5 overflow-x-auto ${className}`.trim()}
      aria-label="Context for this chat"
    >
      {chips}
    </div>
  );
}
