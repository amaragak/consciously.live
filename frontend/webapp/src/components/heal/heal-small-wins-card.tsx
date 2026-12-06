/**
 * Small wins on a Heal item (consciously-heal-small-wins-seed).
 */

import { Plus, Star } from "lucide-react";
import { useState } from "react";
import { HEAL_OUTLINE, HEAL_PRIMARY } from "@/components/heal/heal-bits";
import {
  addHealSmallWin,
  deleteHealSmallWin,
  formatHealDate,
  loadHealStore,
  patchHealSmallWin,
  smallWinsForItem,
  type HealItem,
  type HealSmallWin,
  type HealStoreV1,
} from "@/lib/heal-store";

type WhenChip = "today" | "yesterday" | "pick";

function startOfLocalDay(d = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0);
}

function isoForChip(chip: WhenChip, picked: string): string {
  if (chip === "pick" && picked) {
    const [y, m, day] = picked.split("-").map(Number);
    if (y && m && day) {
      return new Date(y, m - 1, day, 12, 0, 0, 0).toISOString();
    }
  }
  const base = startOfLocalDay();
  if (chip === "yesterday") base.setDate(base.getDate() - 1);
  return base.toISOString();
}

function ymdFromIso(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function chipFromIso(iso: string): { chip: WhenChip; picked: string } {
  const picked = ymdFromIso(iso);
  const today = ymdFromIso(startOfLocalDay().toISOString());
  const y = startOfLocalDay();
  y.setDate(y.getDate() - 1);
  const yesterday = ymdFromIso(y.toISOString());
  if (picked === today) return { chip: "today", picked };
  if (picked === yesterday) return { chip: "yesterday", picked };
  return { chip: "pick", picked };
}

function WinEditor({
  initialText,
  initialAt,
  onSave,
  onCancel,
  onDelete,
}: {
  initialText: string;
  initialAt: string;
  onSave: (text: string, at: string) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const initial = chipFromIso(initialAt);
  const [text, setText] = useState(initialText);
  const [chip, setChip] = useState<WhenChip>(initial.chip);
  const [picked, setPicked] = useState(initial.picked || ymdFromIso(initialAt));

  return (
    <div className="flex flex-col gap-3">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="What did you manage?"
        className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-[15px] outline-none"
        autoFocus
      />
      <div>
        <p className="text-[12px] text-muted">When</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {(
            [
              ["today", "Today"],
              ["yesterday", "Yesterday"],
              ["pick", "Pick a date"],
            ] as const
          ).map(([id, label]) => {
            const on = chip === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setChip(id)}
                className={`cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-semibold ${
                  on
                    ? "bg-[#1E232E] text-[#F3EDE2]"
                    : "bg-[rgb(15_27_45_/_0.06)] text-foreground"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        {chip === "pick" ? (
          <input
            type="date"
            value={picked}
            onChange={(e) => setPicked(e.target.value)}
            className="mt-2 h-10 w-full rounded-xl border border-border bg-background px-3 text-[15px] outline-none"
          />
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={HEAL_PRIMARY}
          disabled={!text.trim() || (chip === "pick" && !picked)}
          onClick={() => onSave(text.trim(), isoForChip(chip, picked))}
        >
          Save
        </button>
        <button type="button" className={HEAL_OUTLINE} onClick={onCancel}>
          Cancel
        </button>
        {onDelete ? (
          <button
            type="button"
            className="cursor-pointer text-[13px] font-semibold text-red-600"
            onClick={onDelete}
          >
            Delete
          </button>
        ) : null}
      </div>
    </div>
  );
}

function WinRow({
  win,
  onOpen,
}: {
  win: HealSmallWin;
  onOpen: () => void;
}) {
  const date = formatHealDate(win.at) || "";
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full cursor-pointer items-start gap-3 border-b border-border py-3 text-left last:border-b-0"
    >
      <span
        className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border border-accent-strong text-accent-strong"
        aria-hidden
      >
        <Star className="size-3" strokeWidth={1.85} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-snug text-foreground">
          {win.text}
        </span>
        <span className="mt-0.5 block text-[13px] text-muted">
          {date}
          {win.fromFindingId || win.fromActionId
            ? " · ticked in Finding the feelings again"
            : ""}
        </span>
      </span>
    </button>
  );
}

export function HealSmallWinsCard({
  store,
  item,
  onStore,
  onOpenAll,
}: {
  store: HealStoreV1;
  item: HealItem;
  onStore: (next: HealStoreV1) => void;
  onOpenAll: () => void;
}) {
  const wins = smallWinsForItem(store, item.id);
  const preview = wins.slice(0, 3);
  const [editId, setEditId] = useState<string | "new" | null>(null);
  const editing = editId
    ? editId === "new"
      ? null
      : wins.find((w) => w.id === editId) ?? null
    : null;

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
          Small wins
        </h2>
        {wins.length ? (
          <button
            type="button"
            className="shrink-0 cursor-pointer text-[13px] font-semibold text-accent-strong"
            onClick={onOpenAll}
          >
            All ›
          </button>
        ) : null}
      </div>
      <p className="mt-2 text-sm leading-snug text-muted">
        Things you managed, however small.
      </p>

      <ul className="mt-3">
        {preview.map((win) =>
          editId === win.id && editing ? (
            <li key={win.id} className="border-b border-border py-3 last:border-b-0">
              <WinEditor
                initialText={editing.text}
                initialAt={editing.at}
                onCancel={() => setEditId(null)}
                onDelete={() => {
                  onStore(deleteHealSmallWin(loadHealStore(), win.id));
                  setEditId(null);
                }}
                onSave={(text, at) => {
                  onStore(
                    patchHealSmallWin(loadHealStore(), win.id, { text, at }),
                  );
                  setEditId(null);
                }}
              />
            </li>
          ) : (
            <li key={win.id}>
              <WinRow win={win} onOpen={() => setEditId(win.id)} />
            </li>
          ),
        )}

        {editId === "new" ? (
          <li className="border-b border-border py-3 last:border-b-0">
            <WinEditor
              initialText=""
              initialAt={startOfLocalDay().toISOString()}
              onCancel={() => setEditId(null)}
              onSave={(text, at) => {
                onStore(addHealSmallWin(loadHealStore(), item.id, text, at).store);
                setEditId(null);
              }}
            />
          </li>
        ) : (
          <li className="pt-3">
            <button
              type="button"
              onClick={() => setEditId("new")}
              className="flex w-full cursor-pointer items-center gap-3 text-left"
            >
              <span
                className="grid size-6 shrink-0 place-items-center rounded-full border border-dashed border-accent-strong text-accent-strong"
                aria-hidden
              >
                <Plus className="size-3.5" strokeWidth={2} />
              </span>
              <span className="text-[15px] font-semibold text-accent-strong">
                Add a win
              </span>
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

export function HealSmallWinsAllPage({
  store,
  item,
  onStore,
}: {
  store: HealStoreV1;
  item: HealItem;
  onStore: (next: HealStoreV1) => void;
}) {
  const wins = smallWinsForItem(store, item.id);
  const [editId, setEditId] = useState<string | null>(null);
  const groups = new Map<string, HealSmallWin[]>();
  for (const win of wins) {
    const d = new Date(win.at);
    const key = Number.isNaN(d.getTime())
      ? "Unknown"
      : d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const list = groups.get(key) ?? [];
    list.push(win);
    groups.set(key, list);
  }

  const nowMonthKey = new Date().toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
      <p className="text-[13px] text-muted">
        Things you managed, however small.
      </p>
      {[...groups.entries()].map(([month, rows]) => (
        <section
          key={month}
          className="rounded-2xl border border-border bg-card px-5 py-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
        >
          <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
            {month} · {rows.length}
          </h2>
          <ul className="mt-1">
            {rows.map((win) =>
              editId === win.id ? (
                <li
                  key={win.id}
                  className="border-b border-border py-3 last:border-b-0"
                >
                  <WinEditor
                    initialText={win.text}
                    initialAt={win.at}
                    onCancel={() => setEditId(null)}
                    onDelete={() => {
                      onStore(deleteHealSmallWin(loadHealStore(), win.id));
                      setEditId(null);
                    }}
                    onSave={(text, at) => {
                      onStore(
                        patchHealSmallWin(loadHealStore(), win.id, {
                          text,
                          at,
                        }),
                      );
                      setEditId(null);
                    }}
                  />
                </li>
              ) : (
                <li key={win.id}>
                  <WinRow win={win} onOpen={() => setEditId(win.id)} />
                </li>
              ),
            )}
            {month === nowMonthKey && editId === "new" ? (
              <li className="border-t border-border py-3">
                <WinEditor
                  initialText=""
                  initialAt={startOfLocalDay().toISOString()}
                  onCancel={() => setEditId(null)}
                  onSave={(text, at) => {
                    onStore(
                      addHealSmallWin(loadHealStore(), item.id, text, at).store,
                    );
                    setEditId(null);
                  }}
                />
              </li>
            ) : null}
            {month === nowMonthKey && editId !== "new" ? (
              <li className="border-t border-border pt-3">
                <button
                  type="button"
                  onClick={() => setEditId("new")}
                  className="cursor-pointer text-[15px] font-semibold text-accent-strong"
                >
                  Add something you did
                </button>
              </li>
            ) : null}
          </ul>
        </section>
      ))}
      {!wins.length ? (
        <section className="rounded-2xl border border-border bg-card px-5 py-4">
          <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
            {nowMonthKey} · 0
          </h2>
          {editId === "new" ? (
            <div className="mt-3">
              <WinEditor
                initialText=""
                initialAt={startOfLocalDay().toISOString()}
                onCancel={() => setEditId(null)}
                onSave={(text, at) => {
                  onStore(
                    addHealSmallWin(loadHealStore(), item.id, text, at).store,
                  );
                  setEditId(null);
                }}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setEditId("new")}
              className="mt-3 cursor-pointer text-[15px] font-semibold text-accent-strong"
            >
              Add something you did
            </button>
          )}
        </section>
      ) : null}
    </div>
  );
}
