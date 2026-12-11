/**
 * Story › one topic opened (consciously-story-by-topic §4): the user's notes
 * for that topic with where each came from, inline edit / delete, and
 * "Add more about <topic>".
 */

import { Mic, Pencil, Trash2 } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { StoryTopicId, StoryTopicNoteV1 } from "@/lib/manifesto-story";
import {
  formatTopicNoteDate,
  notesForTopic,
  storyTopicLabel,
  storyTopicLower,
  topicNoteSourceLabel,
  topicWordCount,
} from "@/lib/story-topics";

const CARD =
  "rounded-2xl border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]";
const BTN_PRIMARY =
  "accent-fill-gradient inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full px-[18px] text-[15px] font-semibold text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-[0.45]";
const BTN_OUTLINE =
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:border-accent/50 disabled:cursor-not-allowed disabled:opacity-[0.45]";

function NoteEditor({
  initial,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: string;
  onSave: (text: string) => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const [text, setText] = useState(initial);
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  return (
    <div className="flex flex-col gap-2.5">
      <textarea
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="Edit note"
        className="w-full resize-none overflow-hidden rounded-xl border border-border bg-background/40 px-3 py-2.5 text-[15.5px] leading-[1.55] text-foreground outline-none focus:border-accent/60"
      />
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (window.confirm("Delete this note from your input?")) onDelete();
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-semibold text-danger transition-opacity hover:opacity-80"
        >
          <Trash2 className="h-4 w-4" aria-hidden />
          Delete
        </button>
        <span className="ml-auto flex items-center gap-2">
          <button type="button" onClick={onCancel} className={`${BTN_OUTLINE} h-9`}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(text)}
            className={`${BTN_PRIMARY} h-9 text-sm`}
          >
            Save
          </button>
        </span>
      </div>
    </div>
  );
}

export function StoryTopicPage({
  topicId,
  notes,
  onEditStart,
  onSaveNote,
  onDeleteNote,
  onAddMore,
}: {
  topicId: StoryTopicId;
  notes: readonly StoryTopicNoteV1[];
  /** Return false to stop editing (shared guest → sign-up sheet). */
  onEditStart: () => boolean;
  onSaveNote: (id: string, text: string) => void;
  onDeleteNote: (id: string) => void;
  onAddMore: () => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const list = notesForTopic(notes, topicId);
  const label = storyTopicLabel(topicId);
  const words = topicWordCount(list);
  return (
    <div className="flex flex-col gap-4">
      <section className={`${CARD} flex flex-col px-[22px] pb-3 pt-5`}>
        <span className="font-ui text-[11px] font-semibold uppercase tracking-[1.6px] text-accent-link">
          {label} · {words.toLocaleString()} word{words === 1 ? "" : "s"}
        </span>
        {list.length === 0 ? (
          <p className="py-4 text-[15px] text-muted">Nothing here yet.</p>
        ) : (
          <ul className="mt-2 flex flex-col divide-y divide-border">
            {list.map((note) => {
              const when = formatTopicNoteDate(note.updatedAt || note.createdAt);
              const meta = `${topicNoteSourceLabel(note.source)}${when ? ` · ${when}` : ""}`;
              const editing = editingId === note.id;
              return (
                <li key={note.id} className="flex flex-col gap-1.5 py-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[12px] text-muted/70">{meta}</span>
                    {editing ? null : (
                      <button
                        type="button"
                        aria-label="Edit note"
                        onClick={() => {
                          if (!onEditStart()) return;
                          setEditingId(note.id);
                        }}
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-background hover:text-foreground"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    )}
                  </div>
                  {editing ? (
                    <NoteEditor
                      initial={note.text}
                      onCancel={() => setEditingId(null)}
                      onSave={(text) => {
                        setEditingId(null);
                        if (!text.trim()) onDeleteNote(note.id);
                        else if (text.trim() !== note.text.trim()) onSaveNote(note.id, text.trim());
                      }}
                      onDelete={() => {
                        setEditingId(null);
                        onDeleteNote(note.id);
                      }}
                    />
                  ) : (
                    <p className="whitespace-pre-wrap text-[15.5px] leading-[1.55] text-foreground">
                      {note.text}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <button type="button" onClick={onAddMore} className={`${BTN_PRIMARY} h-12 w-full`}>
        <Mic className="h-4 w-4" aria-hidden />
        Add more about {storyTopicLower(topicId)}
      </button>
    </div>
  );
}
