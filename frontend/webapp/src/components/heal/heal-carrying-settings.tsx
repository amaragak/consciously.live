/**
 * Carrying-it item Settings: Name, Kind, When, Delete
 * (consciously-heal-carrying-it-v2).
 *
 * Superseded by HealItemDetailsPage (consciously-heal-details-slider).
 * Kept for reference; no longer mounted.
 */

import { useEffect, useState } from "react";
import { HEAL_PRIMARY, HealOverlay } from "@/components/heal/heal-bits";
import { BottomSheet } from "@/components/plan/raise-ceiling-panel";
import { useMinWidth } from "@/hooks/use-min-width";
import { HEAL_CARRYING_TYPES } from "@/lib/heal-copy";
import {
  deleteHealItem,
  loadHealStore,
  patchHealItem,
  type HealItem,
  type HealStoreV1,
  type HealType,
} from "@/lib/heal-store";
import { useRouter } from "@/lib/spa-nav";

export function HealCarryingSettingsSheet({
  open,
  item,
  onClose,
  onStore,
}: {
  open: boolean;
  item: HealItem;
  onClose: () => void;
  onStore: (next: HealStoreV1) => void;
}) {
  const wide = useMinWidth(768);
  const router = useRouter();
  const [title, setTitle] = useState(item.title);
  const [type, setType] = useState<HealType>(item.type);
  const [kindCustom, setKindCustom] = useState(item.kindLabel?.trim() || "");
  const [when, setWhen] = useState(
    item.sinceApprox?.trim() ||
      (item.since
        ? new Date(item.since).toLocaleDateString(undefined, {
            month: "long",
            year: "numeric",
          })
        : ""),
  );

  useEffect(() => {
    if (!open) return;
    setTitle(item.title);
    setType(item.type);
    setKindCustom(item.kindLabel?.trim() || "");
    setWhen(
      item.sinceApprox?.trim() ||
        (item.since
          ? new Date(item.since).toLocaleDateString(undefined, {
              month: "long",
              year: "numeric",
            })
          : ""),
    );
  }, [
    open,
    item.id,
    item.title,
    item.type,
    item.kindLabel,
    item.since,
    item.sinceApprox,
  ]);

  function save() {
    const nextTitle = title.trim() || item.title;
    const custom = kindCustom.trim();
    onStore(
      patchHealItem(loadHealStore(), item.id, {
        title: nextTitle,
        type: custom ? "other" : type,
        kindLabel: custom || null,
        sinceApprox: when.trim() || null,
      }),
    );
    onClose();
  }

  function remove() {
    if (!window.confirm("Delete this item and everything saved with it?")) {
      return;
    }
    onStore(deleteHealItem(loadHealStore(), item.id));
    onClose();
    router.push("/heal");
  }

  const body = (
    <div className="flex flex-col gap-4 px-1 pb-2">
      <label className="block">
        <span className="text-[13px] text-muted">Name</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-[15px] outline-none"
        />
      </label>
      <div>
        <span className="text-[13px] text-muted">Kind</span>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {HEAL_CARRYING_TYPES.map((row) => {
            const on = !kindCustom.trim() && type === row.id;
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => {
                  setKindCustom("");
                  setType(row.id);
                }}
                className={`cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-semibold ${
                  on
                    ? "bg-[#1E232E] text-[#F3EDE2]"
                    : "bg-[rgb(15_27_45_/_0.06)] text-foreground"
                }`}
              >
                {row.label}
              </button>
            );
          })}
        </div>
        <label className="mt-2 block">
          <span className="text-[12px] text-muted">Or type your own</span>
          <input
            value={kindCustom}
            onChange={(e) => setKindCustom(e.target.value)}
            placeholder="e.g. Money worry"
            className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-[14px] outline-none"
          />
        </label>
      </div>
      <label className="block">
        <span className="text-[13px] text-muted">When</span>
        <input
          value={when}
          onChange={(e) => setWhen(e.target.value)}
          placeholder="e.g. Last year"
          className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-[15px] outline-none"
        />
      </label>
      <button type="button" className={`${HEAL_PRIMARY} w-full`} onClick={save}>
        Save
      </button>
      <button
        type="button"
        className="mt-2 cursor-pointer text-[14px] font-semibold text-red-600"
        onClick={remove}
      >
        Delete this item
      </button>
    </div>
  );

  if (!open) return null;

  if (wide) {
    return (
      <HealOverlay title="Settings" onClose={onClose}>
        <div className="overflow-y-auto px-5 py-5 sm:px-6">
          <h2 className="font-display text-[22px]">Settings</h2>
          <div className="mt-4">{body}</div>
        </div>
      </HealOverlay>
    );
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Settings" top={120}>
      {body}
    </BottomSheet>
  );
}
