/**
 * “+ Add to this chat” menu + simple pickers (consciously-chat-context-scope).
 */

import { BookOpen, Heart, Plus, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { AssistantChatAttachment } from "@/lib/assistant-chat-storage";
import { healItemColorDeep } from "@/lib/heal-item-colors";
import { loadHealStore } from "@/lib/heal-store";
import { lifeAreaColorToken } from "@/lib/ideate-life-area-colors";
import {
  formatJournalEntryCrumbDate,
  loadJournalStore,
  type JournalEntry,
} from "@/lib/journal-storage";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
import {
  APP_OVERLAY_SCRIM_CLASS,
  overlayDurationClass,
  useOverlayEnterExit,
} from "@/hooks/use-overlay-enter-exit";

type PickerKind = "menu" | "journal" | "heal" | "life_area" | null;

type Props = {
  busy?: boolean;
  disabled?: boolean;
  existing: AssistantChatAttachment[];
  onAdd: (att: AssistantChatAttachment) => void;
};

function entrySortMs(e: JournalEntry): number {
  const t = Date.parse(e.entryDate || e.updatedAt || e.createdAt);
  return Number.isFinite(t) ? t : 0;
}

function SheetFrame({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const { mounted, entered } = useOverlayEnterExit(open, "bottom");
  const motionMs = overlayDurationClass(entered, "bottom");

  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mounted, onClose]);

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[180] flex items-end justify-center sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Close"
        className={`absolute inset-0 ${APP_OVERLAY_SCRIM_CLASS} ${motionMs}`}
        style={{ opacity: entered ? 1 : 0 }}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative z-[1] flex max-h-[min(78vh,36rem)] w-full max-w-md flex-col rounded-t-[22px] border border-border bg-card shadow-[0_-8px_40px_rgb(0_0_0_/_0.12)] sm:rounded-[22px] ${motionMs}`}
        style={{
          transform: entered ? "translateY(0)" : "translateY(18px)",
          opacity: entered ? 1 : 0,
        }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border/70 px-4 pb-3 pt-4">
          <div className="min-w-0">
            <p className="font-display text-[1.15rem] font-medium text-foreground">
              {title}
            </p>
            {subtitle ? (
              <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-background hover:text-foreground"
          >
            <X className="size-4" strokeWidth={2} aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

function MenuRow({
  icon,
  label,
  detail,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-background"
    >
      <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft/70 text-accent">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-[14px] font-semibold text-foreground">
          {label}
        </span>
        <span className="mt-0.5 block text-[12px] text-muted">{detail}</span>
      </span>
    </button>
  );
}

export function AssistantChatAddContextButton({
  busy = false,
  disabled = false,
  existing,
  onAdd,
}: Props) {
  const [picker, setPicker] = useState<PickerKind>(null);
  const existingKeys = useMemo(
    () => new Set(existing.map((a) => `${a.kind}:${a.id}`)),
    [existing],
  );

  const journals = useMemo(() => {
    if (picker !== "journal") return [];
    return loadJournalStore()
      .entries.slice()
      .sort((a, b) => entrySortMs(b) - entrySortMs(a))
      .slice(0, 40);
  }, [picker]);

  const healItems = useMemo(() => {
    if (picker !== "heal") return [];
    return loadHealStore()
      .items.filter((item) => item.status !== "at_peace" && item.title.trim())
      .slice(0, 40);
  }, [picker]);

  const lifeAreas = useMemo(() => {
    if (picker !== "life_area") return [];
    return loadIdeateStore()
      .dreams.filter((d) => d.title.trim() && !d.demo)
      .slice(0, 40);
  }, [picker]);

  const close = () => setPicker(null);

  return (
    <>
      <button
        type="button"
        aria-label="Add to this chat"
        disabled={busy || disabled}
        onClick={() => setPicker("menu")}
        className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-foreground/80 hover:bg-card disabled:opacity-40"
      >
        <Plus className="h-5 w-5" strokeWidth={2.25} aria-hidden />
      </button>

      <SheetFrame
        open={picker === "menu"}
        onClose={close}
        title="Add to this chat"
        subtitle="Only what you attach is used as context."
      >
        <MenuRow
          icon={<BookOpen className="size-4" strokeWidth={2} aria-hidden />}
          label="Journal entry"
          detail="Pick one or more entries"
          onClick={() => setPicker("journal")}
        />
        <MenuRow
          icon={<Heart className="size-4" strokeWidth={2} aria-hidden />}
          label="Heal item"
          detail="Comes with its linked entries"
          onClick={() => setPicker("heal")}
        />
        <MenuRow
          icon={<Sparkles className="size-4" strokeWidth={2} aria-hidden />}
          label="Life area"
          detail="Its focus and to-dos"
          onClick={() => setPicker("life_area")}
        />
      </SheetFrame>

      <SheetFrame
        open={picker === "journal"}
        onClose={close}
        title="Journal entry"
        subtitle="Pick one or more entries"
      >
        {journals.length === 0 ? (
          <p className="px-3 py-4 text-[13px] text-muted">No journal entries yet.</p>
        ) : (
          <ul className="space-y-0.5">
            {journals.map((entry) => {
              const key = `journal:${entry.id}`;
              const attached = existingKeys.has(key);
              const date = formatJournalEntryCrumbDate(
                entry.entryDate || entry.createdAt,
              );
              const title = entry.title.trim() || "Untitled";
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    disabled={attached}
                    onClick={() => {
                      onAdd({ kind: "journal", id: entry.id });
                    }}
                    className="flex w-full items-baseline justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-background disabled:opacity-45"
                  >
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-foreground">
                        {date}
                      </span>
                      <span className="mt-0.5 block truncate text-[12px] text-muted">
                        {title}
                      </span>
                    </span>
                    {attached ? (
                      <span className="shrink-0 text-[11px] font-semibold text-muted">
                        Added
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </SheetFrame>

      <SheetFrame
        open={picker === "heal"}
        onClose={close}
        title="Heal item"
        subtitle="Comes with its linked entries"
      >
        {healItems.length === 0 ? (
          <p className="px-3 py-4 text-[13px] text-muted">No Heal items yet.</p>
        ) : (
          <ul className="space-y-0.5">
            {healItems.map((item) => {
              const key = `heal:${item.id}`;
              const attached = existingKeys.has(key);
              const color = healItemColorDeep(item.colorId);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={attached}
                    onClick={() => {
                      onAdd({ kind: "heal", id: item.id });
                      close();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-background disabled:opacity-45"
                  >
                    <span
                      className="size-4 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-foreground">
                      {item.title.trim() || "Heal"}
                    </span>
                    {attached ? (
                      <span className="shrink-0 text-[11px] font-semibold text-muted">
                        Added
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </SheetFrame>

      <SheetFrame
        open={picker === "life_area"}
        onClose={close}
        title="Life area"
        subtitle="Its focus and to-dos"
      >
        {lifeAreas.length === 0 ? (
          <p className="px-3 py-4 text-[13px] text-muted">No life areas yet.</p>
        ) : (
          <ul className="space-y-0.5">
            {lifeAreas.map((dream) => {
              const key = `life_area:${dream.id}`;
              const attached = existingKeys.has(key);
              const color = lifeAreaColorToken(dream.colorId).deep;
              return (
                <li key={dream.id}>
                  <button
                    type="button"
                    disabled={attached}
                    onClick={() => {
                      onAdd({ kind: "life_area", id: dream.id });
                      close();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-background disabled:opacity-45"
                  >
                    <span
                      className="size-4 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-foreground">
                      {dream.title.trim() || "Life area"}
                    </span>
                    {attached ? (
                      <span className="shrink-0 text-[11px] font-semibold text-muted">
                        Added
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </SheetFrame>
    </>
  );
}
