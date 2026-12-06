/**
 * Item Details — replaces Settings + What you said (consciously-heal-details-slider).
 * Edit cards: consciously-heal-edit-checkins.
 */

import { ChevronRight, Pencil } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  HEAL_EYEBROW,
  HEAL_OUTLINE,
  HEAL_PRIMARY,
} from "@/components/heal/heal-bits";
import { HealItemColourRow } from "@/components/heal/heal-item-colour-row";
import { HealMoodSliderCard } from "@/components/heal/heal-mood-slider-card";
import { BottomSheet } from "@/components/plan/raise-ceiling-panel";
import { SelectChevron } from "@/components/select-chevron";
import {
  HEAL_CARRYING_TYPES,
  HEAL_TYPES_PICKABLE,
  healItemKindLabel,
} from "@/lib/heal-copy";
import {
  defaultDestinationLabel,
  normalizeDestinationToLifeArea,
  syncNextStepsToTracker,
} from "@/lib/heal-next-steps";
import {
  checkInLabelsForHealType,
  checkInLabelsForItem,
} from "@/lib/heal-setup-kinds";
import {
  actionsForItem,
  addHealLostFeeling,
  addHealQuality,
  deleteHealItem,
  loadHealStore,
  patchHealAction,
  patchHealItem,
  patchHealLostFeeling,
  qualityCheckinCount,
  qualityLabel,
  removeHealLostFeeling,
  removeHealQuality,
  renameHealQuality,
  resolveThoughtField,
  saveHealStore,
  setHealThoughtBehind,
  type HealItem,
  type HealNextStepDestination,
  type HealQuality,
  type HealStoreV1,
  type HealType,
} from "@/lib/heal-store";
import { loadPlanDreamsStore } from "@/lib/plan-dreams";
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
  emptyLabel,
}: {
  label: string;
  value: string;
  editing: boolean;
  onEdit: () => void;
  children?: ReactNode;
  /** Shown instead of "—" when value is empty. */
  emptyLabel?: string;
}) {
  return (
    <div className="flex items-start gap-2 border-b border-border/70 py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="text-[12px] text-muted">{label}</p>
        {editing ? (
          <div className="mt-1">{children}</div>
        ) : (
          <p
            className={`mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-snug ${
              value
                ? "font-semibold text-foreground"
                : "font-medium text-muted"
            }`}
          >
            {value || emptyLabel || "—"}
          </p>
        )}
      </div>
      {!editing ? <PencilBtn onClick={onEdit} label={`Edit ${label}`} /> : null}
    </div>
  );
}

export function HealItemDetailsPage({
  item,
  store,
  onStore,
  onLetItRest,
}: {
  item: HealItem;
  store: HealStoreV1;
  onStore: (next: HealStoreV1) => void;
  onBack: () => void;
  /** Opens Let it rest flow (consciously-heal-let-it-rest). */
  onLetItRest?: () => void;
}) {
  const router = useRouter();
  const carrying = item.sensitive === true;
  const [edit, setEdit] = useState<
    | null
    | "name"
    | "kind"
    | "when"
    | "happened"
    | "thought"
    | "shared"
    | "nextSteps"
    | "slider"
    | `feeling:${string}`
    | "addFeeling"
    | `lost:${string}`
    | "addLost"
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
  const labels = checkInLabelsForItem(item);
  const [sliderLeft, setSliderLeft] = useState(labels.left);
  const [sliderRight, setSliderRight] = useState(labels.right);
  const [sliderMids, setSliderMids] = useState<
    [string, string, string]
  >([labels.values[1], labels.values[2], labels.values[3]]);
  const [kindEndsChoice, setKindEndsChoice] = useState<
    null | "keep" | "new"
  >(null);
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
  const [feelingDraft, setFeelingDraft] = useState("");
  const [lostDraft, setLostDraft] = useState("");
  const [renamePrompt, setRenamePrompt] = useState<{
    quality: HealQuality;
    oldLabel: string;
    newLabel: string;
    count: number;
  } | null>(null);
  const [renameMode, setRenameMode] = useState<"same" | "fresh">("same");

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
    const nextLabels = checkInLabelsForItem(item);
    setSliderLeft(nextLabels.left);
    setSliderRight(nextLabels.right);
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

  function saveMeta(opts?: {
    ends?: "keep" | "new" | null;
    nextType?: HealType;
    nextKindLabel?: string | null;
  }) {
    const custom = (opts?.nextKindLabel !== undefined
      ? opts.nextKindLabel
      : kindCustom
    )?.trim() || "";
    const nextType =
      opts?.nextType ??
      (custom && !carrying ? "other" : type);
    const endsChoice = opts?.ends ?? null;
    let checkInLeft = item.checkInLeft;
    let checkInRight = item.checkInRight;
    let checkInMids = item.checkInMids;
    if (endsChoice === "new") {
      checkInLeft = null;
      checkInRight = null;
      checkInMids = null;
    } else if (endsChoice === "keep") {
      const cur = checkInLabelsForItem(item);
      checkInLeft = cur.left;
      checkInRight = cur.right;
      checkInMids = [
        cur.values[1],
        cur.values[2],
        cur.values[3],
      ];
    }
    onStore(
      patchHealItem(loadHealStore(), item.id, {
        title: title.trim() || item.title,
        type: nextType,
        kindLabel: custom || null,
        sinceApprox: when.trim() || null,
        checkInLeft,
        checkInRight,
        checkInMids,
      }),
    );
    setKindEndsChoice(null);
    setEdit(null);
  }

  function trySaveKind() {
    const custom = kindCustom.trim();
    const nextType = custom && !carrying ? "other" : type;
    const nextLabels = custom
      ? checkInLabelsForHealType("other")
      : checkInLabelsForHealType(nextType);
    const cur = checkInLabelsForItem(item);
    const kindChanged =
      nextType !== item.type ||
      (custom || null) !== (item.kindLabel?.trim() || null);
    if (
      kindChanged &&
      !carrying &&
      (nextLabels.left !== cur.left || nextLabels.right !== cur.right)
    ) {
      setKindEndsChoice("keep");
      return;
    }
    saveMeta({
      nextType,
      nextKindLabel: custom || null,
    });
  }

  function saveSliderEnds() {
    const L = sliderLeft.trim();
    const R = sliderRight.trim();
    const mids: [string, string, string] = [
      sliderMids[0].trim() || "Still often",
      sliderMids[1].trim() || "Mixed",
      sliderMids[2].trim() || "Less often",
    ];
    onStore(
      patchHealItem(loadHealStore(), item.id, {
        checkInLeft: L || null,
        checkInRight: R || null,
        checkInMids: mids,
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

  function commitFeelingRename(mode: "same" | "fresh") {
    if (!renamePrompt) return;
    onStore(
      renameHealQuality(
        loadHealStore(),
        item.id,
        renamePrompt.quality.id,
        renamePrompt.newLabel,
        mode,
      ),
    );
    setRenamePrompt(null);
    setEdit(null);
  }

  const kindTypes = carrying ? HEAL_CARRYING_TYPES : HEAL_TYPES_PICKABLE;
  const kindDisplay = healItemKindLabel({
    type,
    kindLabel: kindCustom.trim() || null,
  });
  const pendingKindLabels = kindCustom.trim()
    ? checkInLabelsForHealType("other")
    : checkInLabelsForHealType(type);
  const currentEnds = checkInLabelsForItem(item);

  /* Was: HealWhatYouSaidPage with ← Back + eyebrow + Update this item. */
  /* Was: section titled "The item" (consciously-heal-edit-checkins → What you're carrying). */

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
      <section className="rounded-2xl border border-border bg-card px-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <h2 className={`${HEAL_EYEBROW} px-1 pt-4`}>What you&apos;re carrying</h2>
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
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={HEAL_PRIMARY} onClick={() => saveMeta()}>
              Save
            </button>
            <button
              type="button"
              className={HEAL_OUTLINE}
              onClick={() => setEdit(null)}
            >
              Cancel
            </button>
          </div>
        </FieldRow>
        <FieldRow
          label="Kind"
          value={kindDisplay || "—"}
          editing={edit === "kind"}
          onEdit={() => {
            setKindEndsChoice(null);
            setEdit("kind");
          }}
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
          {kindEndsChoice ? (
            <div className="mt-3 rounded-xl border border-border bg-background px-3 py-3">
              <p className="text-[14px] font-semibold text-foreground">
                Slider ends for this kind
              </p>
              <p className="mt-1 text-[13px] text-muted">
                Current: {currentEnds.left} ↔ {currentEnds.right}
              </p>
              <p className="mt-0.5 text-[13px] text-muted">
                New: {pendingKindLabels.left} ↔ {pendingKindLabels.right}
              </p>
              <div className="mt-2 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setKindEndsChoice("keep")}
                  className={`w-full cursor-pointer rounded-xl border px-3 py-2.5 text-left ${
                    kindEndsChoice === "keep"
                      ? "border-[#C8A46A] bg-[rgb(200_164_106_/_0.12)]"
                      : "border-border"
                  }`}
                >
                  <span className="block text-[14px] font-semibold">
                    Keep current ends
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setKindEndsChoice("new")}
                  className={`w-full cursor-pointer rounded-xl border px-3 py-2.5 text-left ${
                    kindEndsChoice === "new"
                      ? "border-[#C8A46A] bg-[rgb(200_164_106_/_0.12)]"
                      : "border-border"
                  }`}
                >
                  <span className="block text-[14px] font-semibold">
                    Use this kind&apos;s ends
                  </span>
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={HEAL_PRIMARY}
                  onClick={() =>
                    saveMeta({
                      ends: kindEndsChoice,
                      nextType: kindCustom.trim() && !carrying ? "other" : type,
                      nextKindLabel: kindCustom.trim() || null,
                    })
                  }
                >
                  Save
                </button>
                <button
                  type="button"
                  className={HEAL_OUTLINE}
                  onClick={() => {
                    setKindEndsChoice(null);
                    setEdit(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={HEAL_PRIMARY} onClick={trySaveKind}>
                Save
              </button>
              <button
                type="button"
                className={HEAL_OUTLINE}
                onClick={() => setEdit(null)}
              >
                Cancel
              </button>
            </div>
          )}
        </FieldRow>
        <div className="border-b border-border/70 py-3">
          <HealItemColourRow
            value={item.colorId}
            onChange={(colorId) => {
              onStore(patchHealItem(loadHealStore(), item.id, { colorId }));
            }}
          />
        </div>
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
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={HEAL_PRIMARY} onClick={() => saveMeta()}>
              Save
            </button>
            <button
              type="button"
              className={HEAL_OUTLINE}
              onClick={() => setEdit(null)}
            >
              Cancel
            </button>
          </div>
        </FieldRow>
      </section>

      {!carrying ? (
        <>
          <HealMoodSliderCard
            labels={{
              left: labels.left,
              right: labels.right,
              mids: [
                labels.values[1],
                labels.values[2],
                labels.values[3],
              ],
            }}
            onChangeLabels={(next) => {
              onStore(
                patchHealItem(loadHealStore(), item.id, {
                  checkInLeft: next.left,
                  checkInRight: next.right,
                  checkInMids: next.mids,
                  checkInLabelsEditedByUser: true,
                }),
              );
            }}
          />
          {/* Was: FieldRow "Slider ends" with five inputs (test-fixes / setup-choice-form).
          <FieldRow label="Slider ends" … />
          */}
          <section className="rounded-2xl border border-border bg-card px-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
            <h2 className={`${HEAL_EYEBROW} px-1 pt-4`}>How it&apos;s tracked</h2>
            <NextStepsGoToSection
              item={item}
              editing={edit === "nextSteps"}
              onEdit={() => setEdit("nextSteps")}
              onCancel={() => setEdit(null)}
              onStore={(next) => {
                onStore(next);
                setEdit(null);
              }}
              bare
            />
          </section>
        </>
      ) : (
        /* Was: NextStepsGoToSection as its own card above What you told us. */
        <NextStepsGoToSection
          item={item}
          editing={edit === "nextSteps"}
          onEdit={() => setEdit("nextSteps")}
          onCancel={() => setEdit(null)}
          onStore={(next) => {
            onStore(next);
            setEdit(null);
          }}
        />
      )}

      {carrying ? (
        <LostFeelingsCard
          item={item}
          edit={edit}
          setEdit={setEdit}
          lostDraft={lostDraft}
          setLostDraft={setLostDraft}
          onStore={onStore}
        />
      ) : (
        <FeelingsEditCard
          item={item}
          store={store}
          edit={edit}
          setEdit={setEdit}
          feelingDraft={feelingDraft}
          setFeelingDraft={setFeelingDraft}
          onStore={onStore}
          onAskRename={(quality, oldLabel, newLabel, count) => {
            setRenameMode("same");
            setRenamePrompt({ quality, oldLabel, newLabel, count });
          }}
        />
      )}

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
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={HEAL_PRIMARY}
                  onClick={() =>
                    saveThoughtFields({ whatHappened: happenedDraft })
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
              </div>
            </FieldRow>
            <FieldRow
              label="What you tell yourself about it"
              value={thought}
              emptyLabel="Add what you tell yourself about it"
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
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={HEAL_PRIMARY}
                  onClick={() => saveThoughtFields({ thought: thoughtDraft })}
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
              </div>
            </FieldRow>
          </>
        )}
      </section>

      {onLetItRest ? (
        <button
          type="button"
          onClick={onLetItRest}
          className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-border bg-card px-5 py-4 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-foreground">
              Let it rest
            </span>
            <span className="mt-0.5 block text-[13px] text-muted">
              Look back at how far you&apos;ve come, then move it to Resting.
              Nothing is deleted; reopen it any time.
            </span>
          </span>
          <ChevronRight
            className="size-4 shrink-0 text-muted"
            strokeWidth={1.85}
            aria-hidden
          />
        </button>
      ) : null}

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

      <BottomSheet
        open={renamePrompt != null}
        onClose={() => setRenamePrompt(null)}
        title="Same feeling, or a new one?"
        top={160}
        footer={
          <button
            type="button"
            className={HEAL_PRIMARY}
            onClick={() => commitFeelingRename(renameMode)}
          >
            Save
          </button>
        }
      >
        {renamePrompt ? (
          <div className="flex flex-col gap-3 px-1 pb-2">
            <p className="text-[15px] leading-snug text-foreground">
              You changed &ldquo;{renamePrompt.oldLabel}&rdquo; to &ldquo;
              {renamePrompt.newLabel}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setRenameMode("same")}
              className={`w-full cursor-pointer rounded-xl border px-3 py-3 text-left ${
                renameMode === "same"
                  ? "border-[#C8A46A] bg-[rgb(200_164_106_/_0.12)]"
                  : "border-border bg-card"
              }`}
            >
              <span className="block text-[15px] font-semibold text-foreground">
                Same feeling, new words
              </span>
              <span className="mt-0.5 block text-[13px] text-muted">
                Keeps its {renamePrompt.count} check-in
                {renamePrompt.count === 1 ? "" : "s"} and where you&apos;ve
                found it.
              </span>
            </button>
            <button
              type="button"
              onClick={() => setRenameMode("fresh")}
              className={`w-full cursor-pointer rounded-xl border px-3 py-3 text-left ${
                renameMode === "fresh"
                  ? "border-[#C8A46A] bg-[rgb(200_164_106_/_0.12)]"
                  : "border-border bg-card"
              }`}
            >
              <span className="block text-[15px] font-semibold text-foreground">
                A different feeling
              </span>
              <span className="mt-0.5 block text-[13px] text-muted">
                Clears its {renamePrompt.count} check-in
                {renamePrompt.count === 1 ? "" : "s"}, so it starts fresh.
              </span>
            </button>
          </div>
        ) : null}
      </BottomSheet>
    </div>
  );
}

function FeelingsEditCard({
  item,
  store,
  edit,
  setEdit,
  feelingDraft,
  setFeelingDraft,
  onStore,
  onAskRename,
}: {
  item: HealItem;
  store: HealStoreV1;
  edit: string | null;
  setEdit: (next: null | `feeling:${string}` | "addFeeling") => void;
  feelingDraft: string;
  setFeelingDraft: (v: string) => void;
  onStore: (next: HealStoreV1) => void;
  onAskRename: (
    quality: HealQuality,
    oldLabel: string,
    newLabel: string,
    count: number,
  ) => void;
}) {
  const title =
    item.type === "pattern"
      ? "How you'd like to meet it"
      : "The feelings to find again";

  return (
    <section className="rounded-2xl border border-border bg-card px-4 pb-1 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <h2 className={`${HEAL_EYEBROW} px-1 pt-4`}>{title}</h2>
      <ul>
        {item.qualities.map((q) => {
          const name = qualityLabel(item, q);
          const count = qualityCheckinCount(store, item.id, q.id);
          const editing = edit === `feeling:${q.id}`;
          return (
            <li
              key={q.id}
              className="flex items-start gap-2 border-b border-border/70 py-3"
            >
              <div className="min-w-0 flex-1">
                {editing ? (
                  <div>
                    <input
                      value={feelingDraft}
                      onChange={(e) => setFeelingDraft(e.target.value)}
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none"
                      autoFocus
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className={HEAL_PRIMARY}
                        onClick={() => {
                          const next = feelingDraft.trim();
                          if (!next || next === name) {
                            setEdit(null);
                            return;
                          }
                          if (count > 0) {
                            onAskRename(q, name, next, count);
                            return;
                          }
                          onStore(
                            renameHealQuality(
                              loadHealStore(),
                              item.id,
                              q.id,
                              next,
                              "same",
                            ),
                          );
                          setEdit(null);
                        }}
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
                        onClick={() => {
                          const msg =
                            count > 0
                              ? `Remove ${name}? Its ${count} check-in${count === 1 ? "" : "s"} are removed too.`
                              : `Remove ${name}?`;
                          if (!window.confirm(msg)) return;
                          onStore(
                            removeHealQuality(loadHealStore(), item.id, q.id),
                          );
                          setEdit(null);
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="text-[15px] font-semibold leading-snug text-foreground">
                      {name}
                    </p>
                    {/* Was: per-feeling check-in count (simplify / test-fixes).
                    <p className="mt-0.5 text-[13px] text-muted">
                      {count} check-in{count === 1 ? "" : "s"}
                    </p>
                    */}
                  </>
                )}
              </div>
              {!editing ? (
                <PencilBtn
                  onClick={() => {
                    setFeelingDraft(name);
                    setEdit(`feeling:${q.id}`);
                  }}
                  label={`Edit ${name}`}
                />
              ) : null}
            </li>
          );
        })}
        <li className="py-3">
          {edit === "addFeeling" ? (
            <div>
              <input
                value={feelingDraft}
                onChange={(e) => setFeelingDraft(e.target.value)}
                placeholder="Feeling name"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none"
                autoFocus
              />
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={HEAL_PRIMARY}
                  onClick={() => {
                    onStore(
                      addHealQuality(loadHealStore(), item.id, feelingDraft),
                    );
                    setFeelingDraft("");
                    setEdit(null);
                  }}
                >
                  Save
                </button>
                <button
                  type="button"
                  className={HEAL_OUTLINE}
                  onClick={() => {
                    setFeelingDraft("");
                    setEdit(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="cursor-pointer text-[15px] font-semibold text-accent-strong"
              onClick={() => {
                setFeelingDraft("");
                setEdit("addFeeling");
              }}
            >
              Add a feeling
            </button>
          )}
        </li>
      </ul>
    </section>
  );
}

function LostFeelingsCard({
  item,
  edit,
  setEdit,
  lostDraft,
  setLostDraft,
  onStore,
}: {
  item: HealItem;
  edit: string | null;
  setEdit: (next: null | `lost:${string}` | "addLost") => void;
  lostDraft: string;
  setLostDraft: (v: string) => void;
  onStore: (next: HealStoreV1) => void;
}) {
  const lost = item.lostFeelings ?? [];
  return (
    <section className="rounded-2xl border border-border bg-card px-4 pb-1 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <h2 className={`${HEAL_EYEBROW} px-1 pt-4`}>What you&apos;ve lost</h2>
      <ul>
        {lost.map((row) => {
          const editing = edit === `lost:${row.id}`;
          return (
            <li
              key={row.id}
              className="flex items-start gap-2 border-b border-border/70 py-3"
            >
              <div className="min-w-0 flex-1">
                {editing ? (
                  <div>
                    <input
                      value={lostDraft}
                      onChange={(e) => setLostDraft(e.target.value)}
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none"
                      autoFocus
                    />
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={HEAL_PRIMARY}
                        onClick={() => {
                          onStore(
                            patchHealLostFeeling(
                              loadHealStore(),
                              item.id,
                              row.id,
                              lostDraft,
                            ),
                          );
                          setEdit(null);
                        }}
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
                        onClick={() => {
                          if (!window.confirm(`Remove ${row.text}?`)) return;
                          onStore(
                            removeHealLostFeeling(
                              loadHealStore(),
                              item.id,
                              row.id,
                            ),
                          );
                          setEdit(null);
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[15px] font-semibold leading-snug text-foreground">
                    {row.text}
                  </p>
                )}
              </div>
              {!editing ? (
                <PencilBtn
                  onClick={() => {
                    setLostDraft(row.text);
                    setEdit(`lost:${row.id}`);
                  }}
                  label={`Edit ${row.text}`}
                />
              ) : null}
            </li>
          );
        })}
        <li className="py-3">
          {edit === "addLost" ? (
            <div>
              <input
                value={lostDraft}
                onChange={(e) => setLostDraft(e.target.value)}
                placeholder="Something you've lost"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none"
                autoFocus
              />
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={HEAL_PRIMARY}
                  onClick={() => {
                    onStore(
                      addHealLostFeeling(loadHealStore(), item.id, lostDraft),
                    );
                    setLostDraft("");
                    setEdit(null);
                  }}
                >
                  Save
                </button>
                <button
                  type="button"
                  className={HEAL_OUTLINE}
                  onClick={() => {
                    setLostDraft("");
                    setEdit(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="cursor-pointer text-[15px] font-semibold text-accent-strong"
              onClick={() => {
                setLostDraft("");
                setEdit("addLost");
              }}
            >
              Add something
            </button>
          )}
        </li>
      </ul>
    </section>
  );
}

function destSelectValue(dest: HealNextStepDestination): string {
  const flat = normalizeDestinationToLifeArea(dest);
  if (flat.kind === "life_area" && flat.lifeAreaId) {
    return `area:${flat.lifeAreaId}`;
  }
  return "heal_only";
}

function parseDestSelect(value: string): HealNextStepDestination {
  if (value.startsWith("area:")) {
    return {
      kind: "life_area",
      lifeAreaId: value.slice(5),
      trackerItemId: null,
    };
  }
  return { kind: "heal_only", lifeAreaId: null, trackerItemId: null };
}

function NextStepsGoToSection({
  item,
  editing,
  onEdit,
  onCancel,
  onStore,
  bare = false,
}: {
  item: HealItem;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onStore: (next: HealStoreV1) => void;
  /** Render as a field inside another card (consciously-heal-edit-checkins). */
  bare?: boolean;
}) {
  const dreams = loadPlanDreamsStore().dreams;
  const current = normalizeDestinationToLifeArea(
    item.nextStepsGoTo ??
      (item.linkedLifeAreaIds[0]
        ? {
            kind: "life_area" as const,
            lifeAreaId: item.linkedLifeAreaIds[0],
            trackerItemId: null,
          }
        : {
            kind: "heal_only" as const,
            lifeAreaId: null,
            trackerItemId: null,
          }),
  );
  const [draft, setDraft] = useState(current);

  useEffect(() => {
    setDraft(
      normalizeDestinationToLifeArea(
        item.nextStepsGoTo ??
          (item.linkedLifeAreaIds[0]
            ? {
                kind: "life_area" as const,
                lifeAreaId: item.linkedLifeAreaIds[0],
                trackerItemId: null,
              }
            : {
                kind: "heal_only" as const,
                lifeAreaId: null,
                trackerItemId: null,
              }),
      ),
    );
  }, [item.id, item.nextStepsGoTo, item.linkedLifeAreaIds]);

  const draftLabel =
    draft.kind === "heal_only"
      ? "Don't add"
      : dreams.find((d) => d.id === draft.lifeAreaId)?.title ?? "Life area";

  const body = (
    <FieldRow
      label="Add things to try to tracker"
      value={defaultDestinationLabel(item)}
      editing={editing}
      onEdit={onEdit}
    >
      <div className="relative inline-flex">
        <select
          value={destSelectValue(draft)}
          onChange={(e) => setDraft(parseDestSelect(e.target.value))}
          className="cursor-pointer appearance-none rounded-full border border-border bg-background py-1.5 pl-3 pr-8 text-[13px] font-semibold outline-none"
          style={{
            width: `${Math.min(32, Math.max(draftLabel.length + 5, 11))}ch`,
          }}
        >
          {dreams.map((d) => (
            <option key={d.id} value={`area:${d.id}`}>
              {d.title}
            </option>
          ))}
          <option value="heal_only">Don&apos;t add</option>
        </select>
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2">
          <SelectChevron className="!h-2.5 !w-2.5" />
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className={HEAL_PRIMARY}
          onClick={() => {
            const flat = normalizeDestinationToLifeArea(draft);
            let next = patchHealItem(loadHealStore(), item.id, {
              nextStepsGoTo: flat,
              ...(flat.lifeAreaId &&
              !item.linkedLifeAreaIds.includes(flat.lifeAreaId)
                ? {
                    linkedLifeAreaIds: [
                      ...item.linkedLifeAreaIds,
                      flat.lifeAreaId,
                    ],
                  }
                : {}),
            });
            for (const step of actionsForItem(next, item.id)) {
              if (!step.destination) continue;
              const stepFlat = normalizeDestinationToLifeArea(step.destination);
              if (
                stepFlat.kind === flat.kind &&
                stepFlat.lifeAreaId === flat.lifeAreaId
              ) {
                next = patchHealAction(next, step.id, { destination: null });
              }
            }
            const updated = next.items.find((i) => i.id === item.id) ?? item;
            next = syncNextStepsToTracker(next, {
              ...updated,
              nextStepsGoTo: flat,
            });
            saveHealStore(next);
            onStore(next);
          }}
        >
          Save
        </button>
        <button type="button" className={HEAL_OUTLINE} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </FieldRow>
  );

  if (bare) return body;
  return (
    <section className="rounded-2xl border border-border bg-card px-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      {/* Was: "Next steps go to" + Tracker items (journal-steps). */}
      {body}
    </section>
  );
}
