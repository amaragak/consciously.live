/**
 * Chat suggestion cards: Set it up / Not now / Undo / Tracker picker
 * (consciously-chat-suggest-items-cost-v2 → context-scope handoffs).
 */

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { Link, useRouter } from "@/lib/spa-nav";
import { openSuggestionSetupHref } from "@/lib/assistant-chat-handoff";
import {
  createButtonLabel,
  // DISABLED (context-scope): createFromSuggestion,
  // createFromSuggestion,
  dismissSuggestionKey,
  lifeAreaPickerOptions,
  rememberTrackerCorrection,
  suggestKindLabel,
  suggestionDismissKey,
  undismissSuggestionKey,
  type ChatSuggestion,
} from "@/lib/assistant-chat-suggest";

export function AssistantChatSuggestionCard({
  suggestion,
  onChange,
}: {
  suggestion: ChatSuggestion;
  onChange: (next: ChatSuggestion) => void;
}) {
  const router = useRouter();
  const [areaId, setAreaId] = useState(suggestion.lifeAreaId ?? "");
  const [parentId, setParentId] = useState(suggestion.parentTaskId ?? "");
  const options = lifeAreaPickerOptions();
  const area = options.find((o) => o.lifeAreaId === areaId) ?? null;
  const canAddTracker = suggestion.kind !== "tracker" || Boolean(areaId);

  if (suggestion.state === "dismissed") {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-muted">
        <span>Okay. I won&apos;t suggest this again.</span>
        <button
          type="button"
          className="cursor-pointer font-semibold text-accent-link"
          onClick={() => {
            undismissSuggestionKey(
              suggestionDismissKey(suggestion.kind, suggestion.title),
            );
            onChange({ ...suggestion, state: "pending" });
          }}
        >
          Undo
        </button>
      </div>
    );
  }

  /* DISABLED (consciously-chat-context-scope): Created state UI — Chat no longer
     creates entities from the card.
  if (suggestion.state === "created") {
    return (
      <div className="mt-2 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-3.5 py-3 shadow-[0_1px_3px_rgb(15_27_45_/_0.04)]">
        <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Check className="size-4 text-heal-accent" strokeWidth={2.5} aria-hidden />
          Created
          {suggestion.linkedEntryCount
            ? ` · linked to ${suggestion.linkedEntryCount} ${
                suggestion.linkedEntryCount === 1 ? "entry" : "entries"
              }`
            : ""}
        </p>
        {suggestion.createdHref ? (
          <Link
            href={suggestion.createdHref}
            className="inline-flex h-8 shrink-0 items-center rounded-full border border-border px-3 text-[13px] font-semibold"
          >
            Open
          </Link>
        ) : null}
      </div>
    );
  }
  */

  return (
    <div className="mt-2 rounded-2xl border border-border bg-card px-3.5 py-3.5 shadow-[0_2px_10px_rgb(15_27_45_/_0.05)]">
      <p className="text-[11px] font-semibold uppercase tracking-[1.4px] text-heal-accent">
        Suggestion · {suggestKindLabel(suggestion.kind)}
      </p>
      <p className="mt-1.5 font-display text-[17px] leading-snug text-foreground">
        {suggestion.kind === "heal" && suggestion.sensitive
          ? "Keep a space for this"
          : suggestion.kind === "heal"
            ? `New Heal item: ${suggestion.title}`
            : suggestion.title}
      </p>
      <p className="mt-1.5 text-[13px] leading-snug text-muted">
        {suggestion.kind === "heal" && suggestion.sensitive
          ? "Nothing is set up unless you say so."
          : suggestion.reason}
      </p>

      {suggestion.kind === "tracker" ? (
        <div className="relative mt-3">
          <div className="pointer-events-none flex h-10 items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 text-[13px] font-semibold text-foreground">
            <span className="min-w-0 truncate">
              {area
                ? `Add to ${area.lifeAreaTitle} › ${
                    area.parents.find((p) => (p.id ?? "") === parentId)?.title ||
                    "To do"
                  }`
                : "Choose a life area"}
            </span>
            <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden />
          </div>
          <select
            className="absolute inset-0 cursor-pointer opacity-0"
            value={`${areaId}::${parentId}`}
            onChange={(e) => {
              const [nextArea, nextParent] = e.target.value.split("::");
              setAreaId(nextArea || "");
              setParentId(nextParent || "");
            }}
            aria-label="Add to life area"
          >
            <option value="::">Choose…</option>
            {options.flatMap((o) =>
              o.parents.map((p) => (
                <option
                  key={`${o.lifeAreaId}-${p.id ?? "top"}`}
                  value={`${o.lifeAreaId}::${p.id ?? ""}`}
                >
                  {o.lifeAreaTitle} › {p.title}
                </option>
              )),
            )}
          </select>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!canAddTracker}
          className="inline-flex h-9 cursor-pointer items-center justify-center rounded-full px-4 text-sm font-semibold accent-fill-gradient disabled:cursor-not-allowed disabled:opacity-40"
          onClick={() => {
            const nextSug: ChatSuggestion = {
              ...suggestion,
              ...(suggestion.kind === "tracker"
                ? {
                    lifeAreaId: areaId || null,
                    parentTaskId: parentId || null,
                    lifeAreaTitle:
                      options.find((o) => o.lifeAreaId === areaId)
                        ?.lifeAreaTitle ?? suggestion.lifeAreaTitle,
                  }
                : {}),
            };
            if (
              suggestion.kind === "tracker" &&
              areaId &&
              (areaId !== suggestion.lifeAreaId ||
                parentId !== (suggestion.parentTaskId ?? ""))
            ) {
              const areaRow = options.find((o) => o.lifeAreaId === areaId);
              rememberTrackerCorrection({
                title: suggestion.title,
                lifeAreaId: areaId,
                lifeAreaTitle: areaRow?.lifeAreaTitle || "",
                parentTaskId: parentId || null,
                parentTaskTitle:
                  areaRow?.parents.find((p) => (p.id ?? "") === parentId)
                    ?.title || null,
              });
            }
            // DISABLED: createFromSuggestion — open setup flow instead.
            // const created = createFromSuggestion(nextSug, { … });
            // onChange(created);
            const href = openSuggestionSetupHref(nextSug);
            onChange({ ...nextSug, state: "pending" });
            router.push(href);
          }}
        >
          {createButtonLabel(suggestion.kind, {
            sensitive: suggestion.sensitive === true,
          })}
        </button>
        <button
          type="button"
          className="cursor-pointer text-[13px] font-semibold text-muted"
          onClick={() => {
            dismissSuggestionKey(
              suggestionDismissKey(suggestion.kind, suggestion.title),
            );
            onChange({ ...suggestion, state: "dismissed" });
          }}
        >
          Not now
        </button>
      </div>
    </div>
  );
}

export function AssistantChatSourceChips({
  sources,
}: {
  sources: Array<{ id: string; label: string; href?: string }>;
}) {
  if (!sources.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {sources.map((s) =>
        s.href ? (
          <Link
            key={s.id}
            href={s.href}
            className="inline-flex h-7 items-center rounded-full border border-border bg-card px-2.5 text-[11px] font-semibold text-muted"
          >
            {s.label}
          </Link>
        ) : (
          <span
            key={s.id}
            className="inline-flex h-7 items-center rounded-full border border-border bg-card px-2.5 text-[11px] font-semibold text-muted"
          >
            {s.label}
          </span>
        ),
      )}
    </div>
  );
}
