/**
 * Item Details — replaces Settings + What you said (consciously-heal-details-slider).
 */

import { Pencil } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  HEAL_EYEBROW,
  HEAL_OUTLINE,
  HEAL_PRIMARY,
} from "@/components/heal/heal-bits";
import { SelectChevron } from "@/components/select-chevron";
import {
  HEAL_CARRYING_TYPES,
  HEAL_TYPES_PICKABLE,
  healItemKindLabel,
} from "@/lib/heal-copy";
import {
  deleteHealItem,
  loadHealStore,
  patchHealItem,
  resolveThoughtField,
  setHealThoughtBehind,
  type HealItem,
  type HealStoreV1,
  type HealType,
} from "@/lib/heal-store";
import { useRouter } from "@/lib/spa-nav";

function PencilBtn({
  onClick,
  label,
}: {
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-accent-strong"
    >
      <Pencil className="size-3.5" strokeWidth={1.85} aria-hidden />
    </button>
  );
}

function FieldRow({
  label,
  value,
  editing,
  onEdit,
  children,
}: {
  label: string;
  value: string;
  editing: boolean;
  onEdit: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2 border-b border-border/70 py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="text-[12px] text-muted">{label}</p>
        {editing ? (
          <div className="mt-1">{children}</div>
        ) : (
          <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] font-semibold leading-snug text-foreground">
            {value || "—"}
          </p>
        )}
      </div>
      {!editing ? <PencilBtn onClick={onEdit} label={`Edit ${label}`} /> : null}
    </div>
  );
}

export function HealItemDetailsPage({
  item,
  onStore,
}: {
  item: HealItem;
  store: HealStoreV1;
  onStore: (next: HealStoreV1) => void;
  onBack: () => void;
}) {
  const router = useRouter();
  const carrying = item.sensitive === true;
  const [edit, setEdit] = useState<
    null | "name" | "kind" | "when" | "happened" | "thought" | "shared"
  >(null);
  const [sharedOpen, setSharedOpen] = useState(false);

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
  const happened = resolveThoughtField(
    item.thoughtBehind,
    "whatHappened",
    item.useOwnWords,
  );
  const thought = resolveThoughtField(
    item.thoughtBehind,
    "thought",
    item.useOwnWords,
  );
  const sharedText =
    happened.trim() || item.aboutText?.trim() || thought.trim() || "";
  const [happenedDraft, setHappenedDraft] = useState(happened);
  const [thoughtDraft, setThoughtDraft] = useState(thought);
  const [sharedDraft, setSharedDraft] = useState(sharedText);

  useEffect(() => {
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
    const h = resolveThoughtField(
      item.thoughtBehind,
      "whatHappened",
      item.useOwnWords,
    );
    const t = resolveThoughtField(
      item.thoughtBehind,
      "thought",
      item.useOwnWords,
    );
    setHappenedDraft(h);
    setThoughtDraft(t);
    setSharedDraft(h.trim() || item.aboutText?.trim() || t.trim() || "");
  }, [item]);

  function saveMeta() {
    const custom = kindCustom.trim();
    onStore(
      patchHealItem(loadHealStore(), item.id, {
        title: title.trim() || item.title,
        type: custom && !carrying ? "other" : type,
        kindLabel: custom || null,
        sinceApprox: when.trim() || null,
      }),
    );
    setEdit(null);
  }

  function saveThoughtFields(next: {
    whatHappened?: string;
    thought?: string;
  }) {
    let s = loadHealStore();
    const curThought = resolveThoughtField(
      s.items.find((i) => i.id === item.id)?.thoughtBehind ?? item.thoughtBehind,
      "thought",
      item.useOwnWords,
    );
    s = setHealThoughtBehind(s, item.id, {
      thought: next.thought != null ? next.thought : curThought,
      whatHappened: next.whatHappened,
    });
    if (next.whatHappened != null) {
      s = patchHealItem(s, item.id, {
        aboutText: next.whatHappened.trim(),
      });
    }
    onStore(s);
    setEdit(null);
  }

  function removeItem() {
    if (!window.confirm("Delete this item and everything saved with it?")) {
      return;
    }
    onStore(deleteHealItem(loadHealStore(), item.id));
    router.push("/heal");
  }

  function clearShared() {
    if (!window.confirm("Delete what you shared?")) return;
    let s = loadHealStore();
    s = setHealThoughtBehind(s, item.id, {
      thought: "",
      whatHappened: "",
    });
    s = patchHealItem(s, item.id, { aboutText: "" });
    onStore(s);
    setSharedDraft("");
    setSharedOpen(false);
    setEdit(null);
  }

  const kindTypes = carrying ? HEAL_CARRYING_TYPES : HEAL_TYPES_PICKABLE;
  const kindDisplay = healItemKindLabel({
    type,
    kindLabel: kindCustom.trim() || null,
  });

  /* Was: HealWhatYouSaidPage with ← Back + eyebrow + Update this item. */

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
      <section className="rounded-2xl border border-border bg-card px-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <h2 className={`${HEAL_EYEBROW} px-1 pt-4`}>The item</h2>
        <FieldRow
          label="Name"
          value={item.title}
          editing={edit === "name"}
          onEdit={() => {
            setTitle(item.title);
            setEdit("name");
          }}
        >
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none"
            autoFocus
          />
          <button type="button" className={`${HEAL_PRIMARY} mt-2`} onClick={saveMeta}>
            Save
          </button>
        </FieldRow>
        <FieldRow
          label="Kind"
          value={kindDisplay || "—"}
          editing={edit === "kind"}
          onEdit={() => setEdit("kind")}
        >
          <div className="flex flex-wrap gap-1.5">
            {kindTypes.map((row) => {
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
          {!carrying ? (
            <input
              value={kindCustom}
              onChange={(e) => setKindCustom(e.target.value)}
              placeholder="Or type your own"
              className="mt-2 w-full rounded-xl border border-border bg-background px-3 py-2 text-[14px] outline-none"
            />
          ) : null}
          <button type="button" className={`${HEAL_PRIMARY} mt-2`} onClick={saveMeta}>
            Save
          </button>
        </FieldRow>
        <FieldRow
          label="When"
          value={
            item.sinceApprox?.trim() ||
            (item.since
              ? new Date(item.since).toLocaleDateString(undefined, {
                  month: "long",
                  year: "numeric",
                })
              : "")
          }
          editing={edit === "when"}
          onEdit={() => setEdit("when")}
        >
          <input
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            placeholder="e.g. Last year"
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none"
            autoFocus
          />
          <button type="button" className={`${HEAL_PRIMARY} mt-2`} onClick={saveMeta}>
            Save
          </button>
        </FieldRow>
      </section>

      <section className="rounded-2xl border border-border bg-card px-4 pb-1 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <h2 className={`${HEAL_EYEBROW} px-1 pt-4`}>What you told us</h2>
        {carrying ? (
          sharedOpen || edit === "shared" ? (
            <div className="py-3">
              {edit === "shared" ? (
                <>
                  <textarea
                    value={sharedDraft}
                    onChange={(e) => setSharedDraft(e.target.value)}
                    rows={5}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none"
                    autoFocus
                  />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={HEAL_PRIMARY}
                      onClick={() =>
                        saveThoughtFields({
                          whatHappened: sharedDraft,
                          thought: "",
                        })
                      }
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className={HEAL_OUTLINE}
                      onClick={() => setEdit(null)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="cursor-pointer text-[14px] font-semibold text-red-600"
                      onClick={clearShared}
                    >
                      Delete
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-[15px] leading-snug text-foreground">
                    {sharedText || "Nothing shared yet."}
                  </p>
                  <PencilBtn
                    onClick={() => {
                      setSharedDraft(sharedText);
                      setEdit("shared");
                    }}
                    label="Edit what you shared"
                  />
                </div>
              )}
              {edit !== "shared" ? (
                <button
                  type="button"
                  className="mt-2 cursor-pointer text-[13px] font-semibold text-accent-strong"
                  onClick={() => setSharedOpen(false)}
                >
                  Hide
                </button>
              ) : null}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSharedOpen(true)}
              className="flex w-full cursor-pointer items-center gap-3 py-3.5 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-foreground">
                  Show what you shared
                </span>
                <span className="mt-0.5 block text-[13px] text-muted">
                  Hidden until you open it. You can edit or delete it.
                </span>
              </span>
              <SelectChevron direction="right" />
            </button>
          )
        ) : (
          <>
            <FieldRow
              label="What happened"
              value={happened}
              editing={edit === "happened"}
              onEdit={() => {
                setHappenedDraft(happened);
                setEdit("happened");
              }}
            >
              <textarea
                value={happenedDraft}
                onChange={(e) => setHappenedDraft(e.target.value)}
                rows={4}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none"
                autoFocus
              />
              <button
                type="button"
                className={`${HEAL_PRIMARY} mt-2`}
                onClick={() => saveThoughtFields({ whatHappened: happenedDraft })}
              >
                Save
              </button>
            </FieldRow>
            <FieldRow
              label="The thought behind it"
              value={thought}
              editing={edit === "thought"}
              onEdit={() => {
                setThoughtDraft(thought);
                setEdit("thought");
              }}
            >
              <textarea
                value={thoughtDraft}
                onChange={(e) => setThoughtDraft(e.target.value)}
                rows={3}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none"
                autoFocus
              />
              <button
                type="button"
                className={`${HEAL_PRIMARY} mt-2`}
                onClick={() => saveThoughtFields({ thought: thoughtDraft })}
              >
                Save
              </button>
            </FieldRow>
          </>
        )}
      </section>

      <button
        type="button"
        onClick={removeItem}
        className="w-full cursor-pointer rounded-2xl border border-border bg-card px-5 py-4 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
      >
        <span className="block text-[15px] font-semibold text-red-600">
          Delete this item
        </span>
        <span className="mt-0.5 block text-[13px] text-muted">
          Removes it and everything saved with it.
        </span>
      </button>
    </div>
  );
}
