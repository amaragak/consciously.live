import { useEffect, useState, type ReactNode } from "react";
import { IconLoader2 } from "@tabler/icons-react";
import { ChevronLeft, GripVertical } from "lucide-react";
import {
  addCustomQuestion,
  addPresetQuestion,
  availablePresets,
  patchQuestionAnswer,
  patchQuestionText,
  removeIdeateReflectionQuestion,
  type IdeateReflectionQuestion,
} from "@/lib/ideate-reflection-questions";
import {
  addIdeateValue,
  MAX_VALUES,
  patchIdeateValue,
  removeIdeateValue,
  type IdeateValue,
} from "@/lib/ideate-values";
import {
  addIdeateQuote,
  addIdeateQuotes,
  patchIdeateQuote,
  type IdeateQuote,
} from "@/lib/ideate-quotes";
import { fetchFamousQuotes } from "@/lib/medimade-api";
import { SelectChevron } from "@/components/select-chevron";

function EditorShell({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/25 p-0 sm:items-center sm:p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={title}
        className="max-h-[min(92vh,44rem)] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border bg-card p-6 shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display text-[22px] font-medium text-foreground">
          {title}
        </h2>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

function moveItem<T extends { id: string }>(items: T[], fromId: string, toId: string): T[] {
  if (fromId === toId) return items;
  const from = items.findIndex((item) => item.id === fromId);
  const to = items.findIndex((item) => item.id === toId);
  if (from < 0 || to < 0) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (!item) return items;
  next.splice(to, 0, item);
  return next;
}

export function ValuesEditorDialog({
  open,
  values,
  startWithBlank,
  onClose,
  onChange,
}: {
  open: boolean;
  values: IdeateValue[];
  startWithBlank: boolean;
  onClose: () => void;
  onChange: (next: IdeateValue[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraft("");
    setEditingId(null);
    setEditDraft("");
  }, [open, startWithBlank]);

  return (
    <EditorShell open={open} title="Values" onClose={onClose}>
      <ul className="flex flex-col gap-2">
        {values.map((v) => (
          <li
            key={v.id}
            className="flex items-center gap-2 rounded-xl border border-border bg-background px-2 py-1.5"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const fromId = e.dataTransfer.getData("text/plain") || dragId;
              if (!fromId) return;
              onChange(moveItem(values, fromId, v.id));
              setDragId(null);
            }}
          >
            <button
              type="button"
              draggable
              aria-label={`Reorder ${v.text}`}
              onDragStart={(e) => {
                setDragId(v.id);
                e.dataTransfer.setData("text/plain", v.id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragEnd={() => setDragId(null)}
              className="flex h-8 w-6 shrink-0 cursor-grab items-center justify-center text-muted active:cursor-grabbing"
            >
              <GripVertical className="size-4" aria-hidden />
            </button>
            {editingId === v.id ? (
              <form
                className="flex min-w-0 flex-1 items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  onChange(
                    patchIdeateValue({ v: 1, values }, v.id, editDraft).values,
                  );
                  setEditingId(null);
                }}
              >
                <input
                  autoFocus
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  maxLength={120}
                  aria-label="Edit value"
                  className="min-w-0 flex-1 rounded-lg border border-border bg-card px-2 py-1.5 font-display text-lg outline-none ring-accent/30 focus:ring-2"
                />
                <button
                  type="submit"
                  disabled={!editDraft.trim()}
                  className="rounded-full accent-fill-gradient px-3 py-1 text-xs font-medium text-on-accent disabled:opacity-40"
                >
                  Save
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEditingId(v.id);
                  setEditDraft(v.text);
                }}
                className="min-w-0 flex-1 cursor-pointer truncate text-left font-display text-lg text-foreground"
              >
                {v.text}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onChange(removeIdeateValue({ v: 1, values }, v.id).values)
              }
              className="shrink-0 cursor-pointer px-1 text-xs text-muted hover:text-foreground"
              aria-label={`Remove ${v.text}`}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      {values.length >= MAX_VALUES ? (
        <p className="mt-3 text-[12.5px] text-muted">
          Up to 10 values. Remove one to add another.
        </p>
      ) : (
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (values.length >= MAX_VALUES) return;
            const next = addIdeateValue({ v: 1, values }, draft);
            if (next.values.length === values.length) return;
            onChange(next.values);
            setDraft("");
          }}
        >
          <label className="sr-only" htmlFor="foundations-value-new">
            New value
          </label>
          <input
            id="foundations-value-new"
            autoFocus={startWithBlank}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="e.g. Honesty, Presence, Craft"
            maxLength={120}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 font-display text-lg outline-none ring-accent/30 focus:ring-2"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-3 py-1.5 text-xs font-medium text-muted hover:text-foreground"
            >
              Done
            </button>
            <button
              type="submit"
              disabled={!draft.trim() || values.length >= MAX_VALUES}
              className="rounded-full accent-fill-gradient px-3 py-1.5 text-xs font-medium text-on-accent disabled:opacity-40"
            >
              Add
            </button>
          </div>
        </form>
      )}
      {values.length >= MAX_VALUES ? (
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1.5 text-xs font-medium text-muted hover:text-foreground"
          >
            Done
          </button>
        </div>
      ) : null}
    </EditorShell>
  );
}

/*
 * Commented out (manifest-foundations). Chooser modes replaced by one search.
 * type QuoteMode = "choose" | "author" | "work" | "original";
 */
type QuoteMode = "search" | "results" | "original";

/** Person first, then work — same famous-quotes backend. */
async function findQuotesForQuery(query: string) {
  try {
    return await fetchFamousQuotes({ kind: "author", query });
  } catch {
    return await fetchFamousQuotes({ kind: "work", query });
  }
}

export function QuoteComposerDialog({
  open,
  quotes,
  editing,
  onClose,
  onChange,
}: {
  open: boolean;
  quotes: IdeateQuote[];
  editing: IdeateQuote | null;
  onClose: () => void;
  onChange: (next: IdeateQuote[]) => void;
}) {
  const [mode, setMode] = useState<QuoteMode>("search");
  const [text, setText] = useState("");
  const [attribution, setAttribution] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolved, setResolved] = useState<string | null>(null);
  const [found, setFound] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!open) return;
    setError(null);
    setResolved(null);
    setFound([]);
    setSelected(new Set());
    setQuery("");
    setLoading(false);
    if (editing) {
      setMode("original");
      setText(editing.text);
      setAttribution(editing.attribution ?? "");
    } else {
      setMode("search");
      setText("");
      setAttribution("");
    }
  }, [open, editing]);

  async function runSearch() {
    const q = query.trim();
    if (q.length < 2 || loading) return;
    setLoading(true);
    setError(null);
    setFound([]);
    setSelected(new Set());
    setResolved(null);
    try {
      const result = await findQuotesForQuery(q);
      setResolved(result.attribution);
      setFound(result.quotes);
      setMode("results");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not find quotes for that person or work",
      );
    } finally {
      setLoading(false);
    }
  }

  const shellTitle = editing
    ? "Edit quote"
    : mode === "original"
      ? "Type it in"
      : "Add quote";

  const searchRow = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void runSearch();
      }}
      className="flex items-center gap-2"
    >
      <input
        autoFocus={mode === "search"}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="A person, book or film"
        maxLength={80}
        disabled={loading}
        aria-label="Person, book or film"
        className="h-11 min-w-0 flex-1 rounded-xl bg-accent-soft px-3 font-sans text-base text-foreground outline-none ring-accent/30 placeholder:text-muted focus:ring-2 disabled:opacity-60"
      />
      <button
        type="submit"
        disabled={query.trim().length < 2 || loading}
        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full accent-fill-gradient px-4 text-sm font-semibold text-on-accent disabled:opacity-40"
      >
        {loading ? (
          <>
            <IconLoader2
              size={14}
              stroke={1.75}
              className="animate-spin"
              aria-hidden
            />
            Finding…
          </>
        ) : (
          "Find quotes"
        )}
      </button>
    </form>
  );

  return (
    <EditorShell open={open} title={shellTitle} onClose={onClose}>
      {/*
        Commented out (manifest-foundations): three-option chooser
        (From a thinker / From a work / Write your own).
      */}

      {!editing && (mode === "search" || mode === "results") ? (
        <div className="flex flex-col gap-3">
          {mode === "results" ? (
            <button
              type="button"
              onClick={() => {
                setMode("search");
                setError(null);
                setFound([]);
                setSelected(new Set());
                setResolved(null);
              }}
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground"
              aria-label="Back"
            >
              <ChevronLeft className="size-4" strokeWidth={2} />
            </button>
          ) : null}
          {mode === "search" ? (
            <p className="text-[13px] text-muted">
              Search a person or a work and pick from ten well-known lines.
            </p>
          ) : null}
          {searchRow}
          {error ? (
            <p className="font-sans text-sm text-red-700/80 dark:text-red-300/90">
              {error}
            </p>
          ) : null}
          {mode === "search" ? (
            <button
              type="button"
              onClick={() => {
                setAttribution("");
                setText("");
                setMode("original");
              }}
              className="inline-flex cursor-pointer items-center gap-0.5 self-start text-[14px] font-semibold text-accent-link"
            >
              Type it in instead
              <SelectChevron direction="right" className="text-accent-link" />
            </button>
          ) : null}
          {mode === "results" && resolved && found.length > 0 ? (
            <>
              <p className="text-[13px] text-muted">
                Quotes from{" "}
                <span className="font-medium text-foreground">{resolved}</span>.
                Pick the ones to keep.
              </p>
              <ul className="flex flex-col gap-2">
                {found.map((line) => {
                  const on = selected.has(line);
                  return (
                    <li key={line}>
                      <label
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 ${
                          on
                            ? "border-[color-mix(in_srgb,var(--primary)_45%,transparent)] bg-[color-mix(in_srgb,var(--primary)_12%,transparent)]"
                            : "border-border/80"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => {
                            setSelected((prev) => {
                              const next = new Set(prev);
                              if (next.has(line)) next.delete(line);
                              else next.add(line);
                              return next;
                            });
                          }}
                          className="mt-1.5 shrink-0"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-display text-[15px] font-normal italic leading-[1.4] text-foreground">
                            &ldquo;{line}&rdquo;
                          </span>
                          <span className="mt-1 block text-[12px] font-semibold text-accent-link">
                            — {resolved}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              <button
                type="button"
                onClick={() => {
                  setAttribution(resolved ?? query.trim());
                  setText("");
                  setMode("original");
                }}
                className="inline-flex cursor-pointer items-center gap-0.5 self-start text-[14px] font-semibold text-accent-link"
              >
                Not here? Type it in
                <SelectChevron direction="right" className="text-accent-link" />
              </button>
              <button
                type="button"
                disabled={selected.size === 0 || !resolved}
                onClick={() => {
                  if (!resolved || selected.size === 0) return;
                  const existing = new Set(
                    quotes.map((q) => q.text.trim().toLowerCase()),
                  );
                  const inputs = found
                    .filter((t) => selected.has(t))
                    .filter((t) => !existing.has(t.trim().toLowerCase()))
                    .map((line) => ({ text: line, attribution: resolved }));
                  if (inputs.length > 0) {
                    onChange(
                      addIdeateQuotes({ v: 1, quotes }, inputs).quotes,
                    );
                  }
                  onClose();
                }}
                className="mt-1 inline-flex h-11 w-full items-center justify-center rounded-full accent-fill-gradient text-sm font-semibold text-on-accent disabled:opacity-40"
              >
                Keep {selected.size} quote{selected.size === 1 ? "" : "s"}
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {mode === "original" ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (editing) {
              onChange(
                patchIdeateQuote({ v: 1, quotes }, editing.id, {
                  text,
                  attribution: attribution.trim() ? attribution : null,
                }).quotes,
              );
            } else {
              const next = addIdeateQuote(
                { v: 1, quotes },
                { text, attribution },
              );
              if (next.quotes.length === quotes.length) return;
              onChange(next.quotes);
            }
            onClose();
          }}
        >
          {!editing ? (
            <button
              type="button"
              onClick={() =>
                setMode(found.length > 0 ? "results" : "search")
              }
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground"
              aria-label="Back"
            >
              <ChevronLeft className="size-4" strokeWidth={2} />
            </button>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="foundations-quote-text"
              className="text-[14px] font-semibold text-foreground"
            >
              Quote
            </label>
            <textarea
              id="foundations-quote-text"
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="The quote, or your own words"
              rows={4}
              maxLength={400}
              className="min-h-24 w-full resize-none rounded-xl bg-accent-soft px-3 py-2.5 font-sans text-base outline-none ring-accent/30 focus:ring-2"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="foundations-quote-attr"
              className="text-[14px] font-semibold text-foreground"
            >
              Who said it (optional)
            </label>
            <input
              id="foundations-quote-attr"
              value={attribution}
              onChange={(e) => setAttribution(e.target.value)}
              placeholder="Author or work"
              maxLength={80}
              className="h-11 w-full rounded-xl bg-accent-soft px-3 font-sans text-base outline-none ring-accent/30 focus:ring-2"
            />
            <p className="text-[12.5px] text-muted">
              Leave blank for your own words.
            </p>
          </div>
          <button
            type="submit"
            disabled={!text.trim()}
            className="mt-1 inline-flex h-11 w-full items-center justify-center rounded-full accent-fill-gradient text-sm font-semibold text-on-accent disabled:opacity-40"
          >
            {editing ? "Save" : "Save quote"}
          </button>
        </form>
      ) : null}
    </EditorShell>
  );
}

export function AddQuestionDialog({
  open,
  questions,
  onClose,
  onChange,
}: {
  open: boolean;
  questions: IdeateReflectionQuestion[];
  onClose: () => void;
  onChange: (next: IdeateReflectionQuestion[]) => void;
}) {
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");
  const presets = availablePresets({ v: 1, questions });

  useEffect(() => {
    if (!open) return;
    setWriting(false);
    setDraft("");
  }, [open]);

  return (
    <EditorShell open={open} title="Add a question" onClose={onClose}>
      <ul className="max-h-56 overflow-y-auto rounded-xl border border-border">
        {presets.length === 0 ? (
          <li className="px-3 py-2.5 text-sm text-muted">
            All suggested questions are already added.
          </li>
        ) : (
          presets.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  onChange(addPresetQuestion({ v: 1, questions }, p.id).questions);
                  onClose();
                }}
                className="flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left text-sm text-foreground hover:bg-accent-soft/25"
              >
                <span className="min-w-0 flex-1 leading-snug">{p.text}</span>
                <span className="shrink-0 text-base font-medium text-accent-link" aria-hidden>
                  +
                </span>
              </button>
            </li>
          ))
        )}
      </ul>
      <div className="mt-3">
        {writing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const next = addCustomQuestion({ v: 1, questions }, draft);
              if (next.questions.length === questions.length) return;
              onChange(next.questions);
              onClose();
            }}
            className="flex flex-col gap-2"
          >
            <label className="sr-only" htmlFor="foundations-custom-q">
              Write your own question
            </label>
            <input
              id="foundations-custom-q"
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Your question…"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-base outline-none ring-accent/30 focus:ring-2"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setWriting(false);
                  setDraft("");
                }}
                className="rounded-full px-3 py-1 text-xs font-medium text-muted hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!draft.trim()}
                className="rounded-full accent-fill-gradient px-3 py-1 text-xs font-medium text-on-accent disabled:opacity-40"
              >
                Add
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setWriting(true)}
            className="cursor-pointer text-sm font-semibold text-accent-link"
          >
            Write your own
          </button>
        )}
      </div>
    </EditorShell>
  );
}

export function AnswerQuestionDialog({
  question,
  questions,
  onClose,
  onChange,
}: {
  question: IdeateReflectionQuestion | null;
  questions: IdeateReflectionQuestion[];
  onClose: () => void;
  onChange: (next: IdeateReflectionQuestion[]) => void;
}) {
  const [draft, setDraft] = useState("");
  useEffect(() => {
    setDraft(question?.answer ?? "");
  }, [question]);

  return (
    <EditorShell
      open={Boolean(question)}
      title={question?.text ?? "Question"}
      onClose={onClose}
    >
      {question?.description ? (
        <p className="-mt-2 mb-3 text-sm text-muted">{question.description}</p>
      ) : null}
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Write freely — no need to polish."
        rows={8}
        autoFocus
        className="w-full resize-none rounded-2xl border border-border bg-background px-4 py-3 text-base leading-relaxed outline-none ring-accent/25 focus:ring-2"
      />
      <div className="mt-5 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            if (!question) return;
            onChange(
              removeIdeateReflectionQuestion(
                { v: 1, questions },
                question.id,
              ).questions,
            );
            onClose();
          }}
          className="cursor-pointer text-sm font-medium text-muted hover:text-foreground"
        >
          Remove question
        </button>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-border px-4 py-2 text-sm font-medium text-muted hover:bg-accent-soft/30 hover:text-foreground"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (!question) return;
              onChange(
                patchQuestionAnswer(
                  { v: 1, questions },
                  question.id,
                  draft,
                ).questions,
              );
              onClose();
            }}
            className="rounded-full accent-fill-gradient px-4 py-2 text-sm font-medium text-on-accent"
          >
            Save
          </button>
        </div>
      </div>
    </EditorShell>
  );
}

export function EditQuestionDialog({
  question,
  questions,
  onClose,
  onChange,
}: {
  question: IdeateReflectionQuestion | null;
  questions: IdeateReflectionQuestion[];
  onClose: () => void;
  onChange: (next: IdeateReflectionQuestion[]) => void;
}) {
  const [draft, setDraft] = useState("");
  useEffect(() => {
    setDraft(question?.text ?? "");
  }, [question]);

  return (
    <EditorShell open={Boolean(question)} title="Edit question" onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!question) return;
          onChange(
            patchQuestionText({ v: 1, questions }, question.id, draft).questions,
          );
          onClose();
        }}
      >
        <label className="sr-only" htmlFor="foundations-edit-question">
          Question
        </label>
        <textarea
          id="foundations-edit-question"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={3}
          className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2 font-display text-lg outline-none ring-accent/30 focus:ring-2"
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1.5 text-xs font-medium text-muted hover:text-foreground"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!draft.trim()}
            className="rounded-full accent-fill-gradient px-3 py-1.5 text-xs font-medium text-on-accent disabled:opacity-40"
          >
            Save
          </button>
        </div>
      </form>
    </EditorShell>
  );
}
