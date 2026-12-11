/**
 * Home pinned shortcuts (consciously-home-pinned).
 */

import { guestBlocks } from "@/lib/shared-guest";
import {
  BookOpen,
  Heart,
  HelpCircle,
  LayoutGrid,
  MessageSquareQuote,
  PencilLine,
  Plus,
  Sparkles,
  Sunrise,
  X,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { CoverImage } from "@/components/cover-image";
import {
  HeroPinRemoveButton,
  HeroPinSomethingButton,
  HeroPinsDivider,
  HeroPinsHeader,
  HeroQuestionPin,
  HeroQuotePin,
  HeroValuesPin,
} from "@/components/hero-foundation-pin-views";
import { AffirmationsNarrateRow } from "@/components/plan/affirmations-narrate-row";
import { SelectChevron } from "@/components/select-chevron";
import { useLibraryPlayer } from "@/components/library-player-provider";
import { formatLibraryMeditationDuration } from "@/components/library-meditation-card";
import {
  APP_OVERLAY_PANEL_MOTION_CLASS,
  APP_OVERLAY_SCRIM_CLASS,
  overlayDurationClass,
  useOverlayEnterExit,
} from "@/hooks/use-overlay-enter-exit";
import {
  healItemHeroBase,
  healItemHeroGradient,
} from "@/lib/heal-item-colors";
import { healTypeLabel } from "@/lib/heal-copy";
import { healItemHref, lifeAreaHref } from "@/lib/entity-href";
import {
  HOME_PIN_MAX,
  isHealPinned,
  isJournalShortcutPinned,
  isLifeAreaPinned,
  isMeditationPinned,
  isSingletonPinned,
  loadHomePinsStore,
  pinHomeItem,
  pruneHomePins,
  subscribeHomePins,
  unpinHomeById,
  type HomePin,
} from "@/lib/home-pins";
import { lifeAreaColorToken } from "@/lib/ideate-life-area-colors";
import { lifeAreaIconComponent } from "@/lib/life-area-icons";
import {
  boardVisionItems,
  loadIdeateVisionBoardStore,
  visionPickOrder,
} from "@/lib/ideate-vision-board";
import { isDemoIdeateDream } from "@/lib/ideate-demo-seed";
import { subscribeIdeateCloud } from "@/lib/ideate-cloud";
import { loadIdeateQuotesStore } from "@/lib/ideate-quotes";
import { loadIdeateReflectionQuestionsStore } from "@/lib/ideate-reflection-questions";
import { loadIdeateValuesStore } from "@/lib/ideate-values";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
import { doingItemsForLifeArea } from "@/lib/life-area-doing";
import {
  activeHealItems,
  loadHealStore,
  type HealItem,
} from "@/lib/heal-store";
import { draftIsEmpty, loadManifestoStoryStore } from "@/lib/manifesto-story";
import type { LibraryMeditationItem } from "@/lib/medimade-api";
import type { PlanDream } from "@/lib/plan-dreams";
import {
  foundationsHrefForPending,
  writePendingFoundationPin,
} from "@/lib/pending-foundation-pin";
import {
  advanceQuestionOfDay,
  questionOfDay,
} from "@/lib/question-rotation";
import { advanceQuoteOfDay, quoteOfDay } from "@/lib/quote-rotation";
import { useNavigate } from "react-router-dom";
import { Link, useRouter } from "@/lib/spa-nav";
import type { JournalWritingType } from "@/lib/journal-storage";

type PickerStep =
  | "root"
  | "meditation"
  | "life_area"
  | "heal"
  | "journal_shortcut";

function useHomePins(): HomePin[] {
  return useSyncExternalStore(
    subscribeHomePins,
    () => loadHomePinsStore().pins,
    () => loadHomePinsStore().pins,
  );
}

function healSinceMonth(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "long" });
}

function journalHref(type: JournalWritingType): string {
  if (type === "gratitude") return "/journal/entries?new=1&type=gratitude";
  if (type === "morning_pages") return "/journal/entries?new=1&type=morning_pages";
  if (type === "thought") return "/journal/entries?type=thought";
  return "/journal/entries?new=1";
}

function journalMeta(type: JournalWritingType): {
  title: string;
  line: string;
  icon: typeof BookOpen;
} {
  if (type === "gratitude") {
    return {
      title: "Gratitudes",
      line: "Three things you're grateful for today.",
      icon: Heart,
    };
  }
  if (type === "morning_pages") {
    return {
      title: "Morning pages",
      line: "Write without stopping until you reach 750 words.",
      icon: Sunrise,
    };
  }
  if (type === "thought") {
    return {
      title: "Thought",
      line: "One line, saved as it comes. No need to explain.",
      icon: PencilLine,
    };
  }
  return {
    title: "Journal entry",
    line: "Write about anything, as long as you like.",
    icon: BookOpen,
  };
}

export function HomePinsPanel({
  meditations,
  variant = "hero",
}: {
  meditations: LibraryMeditationItem[];
  /** hero = inside Today navy (home-hero-pins). cream kept for comment-out legacy. */
  variant?: "hero" | "cream";
}) {
  const pins = useHomePins();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [ideateTick, setIdeateTick] = useState(0);
  const [fadeIds, setFadeIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    return subscribeIdeateCloud(() => setIdeateTick((n) => n + 1));
  }, []);

  const dreams = useMemo(() => {
    void ideateTick;
    return loadIdeateStore().dreams.filter(
      (d) => !isDemoIdeateDream(d) && !d.completedAt,
    );
  }, [ideateTick]);

  const healItems = useMemo(() => {
    void ideateTick;
    return activeHealItems(loadHealStore());
  }, [ideateTick]);

  const quotes = useMemo(() => {
    void ideateTick;
    return loadIdeateQuotesStore().quotes.filter((q) => q.text.trim());
  }, [ideateTick]);
  const questions = useMemo(() => {
    void ideateTick;
    return loadIdeateReflectionQuestionsStore().questions.filter((q) =>
      q.text.trim(),
    );
  }, [ideateTick]);
  const values = useMemo(() => {
    void ideateTick;
    return loadIdeateValuesStore().values.filter((v) => v.text.trim());
  }, [ideateTick]);

  useEffect(() => {
    pruneHomePins({
      dreamIds: new Set(dreams.map((d) => d.id)),
      healIds: new Set(healItems.map((h) => h.id)),
      hasQuotes: quotes.length > 0,
      hasQuestions: questions.length > 0,
      hasValues: values.length > 0,
    });
  }, [dreams, healItems, quotes, questions, values]);

  useEffect(() => {
    if (pins.length === 0) setEditing(false);
  }, [pins.length]);

  function flash(pinId: string) {
    setFadeIds((prev) => new Set(prev).add(pinId));
    window.setTimeout(() => {
      setFadeIds((prev) => {
        const next = new Set(prev);
        next.delete(pinId);
        return next;
      });
      setIdeateTick((n) => n + 1);
    }, 250);
  }

  const picker = pickerOpen ? (
    <HomePinPicker
      meditations={meditations}
      dreams={dreams}
      healItems={healItems}
      onClose={() => setPickerOpen(false)}
    />
  ) : null;

  if (variant === "hero") {
    if (pins.length === 0) {
      return (
        <div className="flex flex-col gap-3 pt-2.5">
          <HeroPinsDivider opacity={0.16} />
          <HeroPinSomethingButton onClick={() => {
            if (guestBlocks("generic")) return;
            setPickerOpen(true);
          }} />
          {picker}
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-1 pt-2.5">
        <HeroPinsDivider opacity={0.16} />
        <div className="pt-3 pb-1">
          <HeroPinsHeader
            canAdd={pins.length < HOME_PIN_MAX}
            editing={editing}
            onEditToggle={() => {
              if (guestBlocks("generic")) return;
              setEditing((v) => !v);
            }}
            onAdd={() => {
              if (guestBlocks("generic")) return;
              setPickerOpen(true);
            }}
          />
        </div>
        <ul className="flex flex-col gap-0.5">
          {pins.map((pin) => (
            <li key={pin.id} className="min-h-10">
              <HomePinRow
                pin={pin}
                editing={editing}
                hero
                dreams={dreams}
                healItems={healItems}
                meditations={meditations}
                quotes={quotes}
                questions={questions}
                values={values}
                fading={fadeIds.has(pin.id)}
                onRotateQuote={() => {
                  advanceQuoteOfDay(quotes);
                  flash(pin.id);
                }}
                onRotateQuestion={() => {
                  advanceQuestionOfDay(questions);
                  flash(pin.id);
                }}
                onOpenValues={() => router.push("/manifest/foundations#values")}
                onUnpin={() => {
                  unpinHomeById(pin.id);
                  if (pins.length <= 1) setEditing(false);
                }}
              />
            </li>
          ))}
        </ul>
        {picker}
      </div>
    );
  }

  /* Commented path kept for cream (superseded by hero). */
  if (pins.length === 0) {
    return (
      <>
        <button
          type="button"
          data-dash-reveal
          onClick={() => {
            if (guestBlocks("generic")) return;
            setPickerOpen(true);
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 self-start text-[11px] font-semibold uppercase tracking-[1.6px] text-accent-link"
        >
          <Plus className="size-3.5" strokeWidth={2.4} aria-hidden />
          Pin something
        </button>
        {picker}
      </>
    );
  }

  return (
    <>
      <section
        data-dash-reveal
        aria-label="Pinned"
        className="flex min-w-0 flex-col gap-0 overflow-hidden rounded-[22px] border border-border bg-card p-5 shadow-[0_2px_12px_rgba(15,27,45,0.05)]"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-[11px] font-semibold uppercase tracking-[1.6px] text-[#8A6424]">
            Pinned
          </p>
          <div className="flex items-center gap-3">
            {!editing && pins.length < HOME_PIN_MAX ? (
              <button
                type="button"
                onClick={() => {
            if (guestBlocks("generic")) return;
            setPickerOpen(true);
          }}
                className="inline-flex cursor-pointer items-center gap-1 text-[13px] font-semibold text-accent-link"
              >
                <Plus className="size-3.5" strokeWidth={2.2} aria-hidden />
                Pin
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                if (guestBlocks("generic")) return;
                setEditing((v) => !v);
              }}
              className="cursor-pointer text-[13px] font-semibold text-accent-link"
            >
              {editing ? "Done" : "Edit"}
            </button>
          </div>
        </div>
        <ul className="flex flex-col">
          {pins.map((pin, index) => (
            <li
              key={pin.id}
              className={
                index === 0 ? "" : "border-t border-border pt-3 mt-3"
              }
            >
              <HomePinRow
                pin={pin}
                editing={editing}
                dreams={dreams}
                healItems={healItems}
                meditations={meditations}
                quotes={quotes}
                questions={questions}
                values={values}
                onOpenValues={() => router.push("/manifest/foundations#values")}
                onUnpin={() => {
                  unpinHomeById(pin.id);
                  if (pins.length <= 1) setEditing(false);
                }}
              />
            </li>
          ))}
        </ul>
      </section>
      {picker}
    </>
  );
}

function HomePinRow({
  pin,
  editing,
  hero = false,
  dreams,
  healItems,
  meditations,
  quotes = [],
  questions = [],
  values = [],
  fading,
  onRotateQuote,
  onRotateQuestion,
  onOpenValues,
  onUnpin,
}: {
  pin: HomePin;
  editing: boolean;
  hero?: boolean;
  dreams: PlanDream[];
  healItems: HealItem[];
  meditations: LibraryMeditationItem[];
  quotes?: ReturnType<typeof loadIdeateQuotesStore>["quotes"];
  questions?: ReturnType<typeof loadIdeateReflectionQuestionsStore>["questions"];
  values?: ReturnType<typeof loadIdeateValuesStore>["values"];
  fading?: boolean;
  onRotateQuote?: () => void;
  onRotateQuestion?: () => void;
  onOpenValues?: () => void;
  onUnpin: () => void;
}) {
  const { playItem } = useLibraryPlayer();
  const navigate = useNavigate();

  function playPinnedMeditation(key: string) {
    const hit = meditations.find((m) => m.s3Key === key);
    if (hit) {
      playItem(hit);
      return;
    }
    navigate(`/meditate/library/${encodeURIComponent(key)}`);
  }
  const removeBtn = editing ? (
    hero ? (
      <HeroPinRemoveButton onClick={onUnpin} />
    ) : (
      <button
        type="button"
        aria-label="Unpin"
        onClick={onUnpin}
        className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-muted"
      >
        <X className="size-3.5" strokeWidth={2.2} aria-hidden />
      </button>
    )
  ) : null;

  if (pin.kind === "daily_quote") {
    const q = quoteOfDay(quotes)?.today;
    if (!q) return null;
    return (
      <HeroQuotePin
        quote={q}
        rotating
        editing={editing}
        fading={fading}
        onRotate={onRotateQuote}
        onRemove={onUnpin}
      />
    );
  }
  if (pin.kind === "daily_question") {
    const q = questionOfDay(questions);
    if (!q) return null;
    return (
      <HeroQuestionPin
        question={q}
        editing={editing}
        fading={fading}
        onRotate={onRotateQuestion}
        onRemove={onUnpin}
      />
    );
  }
  if (pin.kind === "values") {
    if (values.length === 0) return null;
    return (
      <HeroValuesPin
        values={values}
        editing={editing}
        onOpen={onOpenValues ?? (() => {})}
        onRemove={onUnpin}
      />
    );
  }

  const thumb =
    "relative z-[1] inline-flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/[0.12] text-[#D9B87C]";
  const titleCls = hero
    ? "block truncate text-[14.5px] text-white"
    : "block text-[15px] font-semibold text-foreground";
  const actionPill = hero
    ? "accent-fill-gradient relative z-[1] inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full px-[11px] text-[12.5px] font-semibold text-on-accent"
    : "accent-fill-gradient relative z-[1] inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-on-accent";

  if (pin.kind === "affirmations") {
    if (hero) {
      return (
        <div className="flex min-h-10 items-center gap-2.5">
          <span className={thumb} aria-hidden>
            <MessageSquareQuote className="size-3.5" strokeWidth={1.8} />
          </span>
          <span className={`min-w-0 flex-1 ${titleCls}`}>
            Today&apos;s affirmations
          </span>
          {editing ? (
            removeBtn
          ) : (
            <div className="relative z-[1] shrink-0 [&_button]:h-7 [&_button]:px-[11px] [&_button]:text-[12.5px]">
              <AffirmationsNarrateRow borderless />
            </div>
          )}
        </div>
      );
    }
    return (
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <AffirmationsNarrateRow borderless />
        </div>
        {removeBtn}
      </div>
    );
  }

  if (pin.kind === "story") {
    const story = loadManifestoStoryStore();
    const hasStory = story.versions.length > 0 || !draftIsEmpty(story.draft);
    if (hero) {
      return (
        <div className="relative flex min-h-10 items-center gap-2.5">
          {!editing ? (
            <Link
              href="/manifest/story"
              className="absolute inset-0 z-0"
              aria-label="Your story"
            />
          ) : null}
          <span className={thumb} aria-hidden>
            <BookOpen className="size-3.5" strokeWidth={1.8} />
          </span>
          <span className={`relative z-[1] min-w-0 flex-1 pointer-events-none ${titleCls}`}>
            Your story
          </span>
          {editing ? (
            removeBtn
          ) : hasStory ? (
            <button
              type="button"
              className={actionPill}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                navigate("/manifest/story?listen=1");
              }}
            >
              <PlayTiny />
              Listen
            </button>
          ) : (
            <SelectChevron
              direction="right"
              className="relative z-[1] shrink-0 text-white/55"
            />
          )}
        </div>
      );
    }
    const preview = story.draft.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return (
      <div className="relative flex items-center gap-3">
        {!editing ? (
          <Link
            href="/manifest/story"
            className="absolute inset-0 z-0"
            aria-label="Your story"
          />
        ) : null}
        <span
          className="relative z-[1] inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-link"
          aria-hidden
        >
          <BookOpen className="size-[18px]" strokeWidth={2} />
        </span>
        <span className="relative z-[1] min-w-0 flex-1 pointer-events-none">
          <span className="block text-[15px] font-semibold text-foreground">
            Your story
          </span>
          {preview ? (
            <span className="mt-0.5 block truncate text-[13px] text-muted">
              {preview}
            </span>
          ) : null}
        </span>
        {editing ? (
          removeBtn
        ) : hasStory ? (
          <button
            type="button"
            className="accent-fill-gradient relative z-[1] inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-on-accent"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              navigate("/manifest/story?listen=1");
            }}
          >
            <PlayTiny />
            Listen
          </button>
        ) : (
          <span className="relative z-[1] flex items-center gap-1 text-[13px] text-muted">
            Write it
            <SelectChevron direction="right" />
          </span>
        )}
      </div>
    );
  }

  if (pin.kind === "vision_board") {
    if (hero) {
      return (
        <div className="relative flex min-h-10 items-center gap-2.5">
          {!editing ? (
            <Link
              href="/manifest/vision-board"
              className="absolute inset-0 z-0"
              aria-label="Your vision board"
            />
          ) : null}
          <span className={thumb} aria-hidden>
            <LayoutGrid className="size-3.5" strokeWidth={1.8} />
          </span>
          <span className={`relative z-[1] min-w-0 flex-1 pointer-events-none ${titleCls}`}>
            Your vision board
          </span>
          {editing ? (
            removeBtn
          ) : (
            <SelectChevron
              direction="right"
              className="relative z-[1] shrink-0 text-white/55"
            />
          )}
        </div>
      );
    }
    const items = visionPickOrder(
      boardVisionItems(loadIdeateVisionBoardStore().items),
    ).slice(0, 3);
    return (
      <div className="relative flex items-center gap-3">
        {!editing ? (
          <Link
            href="/manifest/vision-board"
            className="absolute inset-0 z-0"
            aria-label="Your vision board"
          />
        ) : null}
        <span className="relative z-[1] min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-foreground">
            Your vision board
          </span>
          {items.length > 0 ? (
            <span className="mt-1.5 flex gap-1" aria-hidden>
              {items.map((item) => (
                <span
                  key={item.id}
                  className="relative size-9 overflow-hidden rounded-[8px]"
                  style={{ background: item.color || "var(--accent-soft)" }}
                >
                  {item.imageUrl ? (
                    <CoverImage
                      src={item.imageUrl}
                      className="absolute inset-0 h-full w-full"
                    />
                  ) : null}
                </span>
              ))}
            </span>
          ) : null}
        </span>
        {editing ? removeBtn : <SelectChevron direction="right" className="relative z-[1] shrink-0" />}
      </div>
    );
  }

  if (pin.kind === "meditation") {
    const pinnedMed =
      meditations.find((m) => m.s3Key === pin.meditationKey) ?? null;
    const lengthLabel = pinnedMed
      ? formatLibraryMeditationDuration(pinnedMed)
      : pin.durationSeconds != null
        ? formatLibraryMeditationDuration({
            durationSeconds: pin.durationSeconds,
          })
        : "—";
    if (hero) {
      return (
        <div className="relative flex min-h-10 items-center gap-2.5">
          {!editing ? (
            <button
              type="button"
              className="absolute inset-0 z-0 cursor-pointer"
              aria-label={pin.title}
              onClick={() => playPinnedMeditation(pin.meditationKey)}
            />
          ) : null}
          <span className="relative z-[1] size-7 shrink-0 overflow-hidden rounded-lg bg-[linear-gradient(135deg,#E9C890,#7F93AE)]">
            {pin.coverImageUrl ? (
              <img
                src={pin.coverImageUrl}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : null}
          </span>
          <span className={`relative z-[1] min-w-0 flex-1 pointer-events-none ${titleCls}`}>
            {pin.title}
          </span>
          {editing ? (
            removeBtn
          ) : (
            <button
              type="button"
              className={actionPill}
              onClick={(e) => {
                e.stopPropagation();
                playPinnedMeditation(pin.meditationKey);
              }}
            >
              <PlayTiny />
              Play
            </button>
          )}
        </div>
      );
    }
    return (
      <div className="relative flex items-center gap-3">
        {!editing ? (
          <button
            type="button"
            className="absolute inset-0 z-0 cursor-pointer"
            aria-label={pin.title}
            onClick={() => playPinnedMeditation(pin.meditationKey)}
          />
        ) : null}
        <span className="relative z-[1] size-12 shrink-0 overflow-hidden rounded-[10px] bg-[linear-gradient(135deg,#E9C890,#7F93AE)]">
          {pin.coverImageUrl ? (
            <img src={pin.coverImageUrl} alt="" className="h-full w-full object-cover" />
          ) : null}
        </span>
        <span className="relative z-[1] min-w-0 flex-1 pointer-events-none">
          <span className="line-clamp-2 font-display text-[16px] leading-tight text-foreground">
            {pin.title}
          </span>
          <span className="mt-0.5 block truncate text-[12px] text-muted">
            {[
              pin.speakerName?.trim(),
              lengthLabel !== "—" ? lengthLabel : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        {editing ? (
          removeBtn
        ) : (
          <button
            type="button"
            className="accent-fill-gradient relative z-[1] inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-on-accent"
            onClick={(e) => {
              e.stopPropagation();
              playPinnedMeditation(pin.meditationKey);
            }}
          >
            <PlayTiny />
            Play
          </button>
        )}
      </div>
    );
  }

  if (pin.kind === "life_area") {
    const dream = dreams.find((d) => d.id === pin.dreamId);
    if (!dream) return null;
    const token = lifeAreaColorToken(dream.colorId);
    const Icon = lifeAreaIconComponent(dream.iconId);
    const doing =
      doingItemsForLifeArea(loadIdeateStore(), dream.id)[0]?.title.trim() ||
      null;
    if (hero) {
      return (
        <div className="relative flex min-h-10 items-center gap-2.5">
          {!editing ? (
            <Link
              href={lifeAreaHref(dream)}
              className="absolute inset-0 z-0"
              aria-label={dream.title}
            />
          ) : null}
          <span
            className="relative z-[1] inline-flex size-7 shrink-0 items-center justify-center rounded-full text-white"
            style={{ backgroundColor: token.deep }}
            aria-hidden
          >
            <Icon className="size-3.5" strokeWidth={2} />
          </span>
          <span className={`relative z-[1] min-w-0 flex-1 pointer-events-none ${titleCls}`}>
            {dream.title.trim() || "Untitled"}
          </span>
          {editing ? (
            removeBtn
          ) : (
            <SelectChevron
              direction="right"
              className="relative z-[1] shrink-0 text-white/55"
            />
          )}
        </div>
      );
    }
    return (
      <div className="relative flex items-center gap-3">
        {!editing ? (
          <Link
            href={lifeAreaHref(dream)}
            className="absolute inset-0 z-0"
            aria-label={dream.title}
          />
        ) : null}
        <span
          className="relative z-[1] inline-flex size-10 shrink-0 items-center justify-center rounded-full text-white"
          style={{ backgroundColor: token.deep }}
          aria-hidden
        >
          <Icon className="size-4" strokeWidth={2} />
        </span>
        <span className="relative z-[1] min-w-0 flex-1 pointer-events-none">
          <span className="block font-display text-[17px] text-foreground">
            {dream.title.trim() || "Untitled"}
          </span>
          <span className="mt-0.5 block truncate text-[13px] text-muted">
            {doing ? `Doing: ${doing}` : "Choose what you're on"}
          </span>
        </span>
        {editing ? removeBtn : <SelectChevron direction="right" className="relative z-[1] shrink-0" />}
      </div>
    );
  }

  if (pin.kind === "heal") {
    const item = healItems.find((h) => h.id === pin.healItemId);
    if (!item) return null;
    const since = healSinceMonth(item.since || item.createdAt);
    if (hero) {
      return (
        <div className="relative flex min-h-10 items-center gap-2.5">
          {!editing ? (
            <Link
              href={healItemHref(item)}
              className="absolute inset-0 z-0"
              aria-label={item.title}
            />
          ) : null}
          <span
            className="relative z-[1] size-7 shrink-0 overflow-hidden rounded-full"
            style={{
              backgroundColor: healItemHeroBase(item.colorId),
              backgroundImage: healItemHeroGradient(item.colorId),
            }}
            aria-hidden
          />
          <span className={`relative z-[1] min-w-0 flex-1 pointer-events-none ${titleCls}`}>
            {item.title}
          </span>
          {editing ? (
            removeBtn
          ) : (
            <SelectChevron
              direction="right"
              className="relative z-[1] shrink-0 text-white/55"
            />
          )}
        </div>
      );
    }
    return (
      <div className="relative flex items-center gap-3">
        {!editing ? (
          <Link
            href={healItemHref(item)}
            className="absolute inset-0 z-0"
            aria-label={item.title}
          />
        ) : null}
        <span
          className="relative z-[1] size-10 shrink-0 overflow-hidden rounded-[10px]"
          style={{
            backgroundColor: healItemHeroBase(item.colorId),
            backgroundImage: healItemHeroGradient(item.colorId),
          }}
          aria-hidden
        />
        <span className="relative z-[1] min-w-0 flex-1 pointer-events-none">
          <span className="block text-[15px] font-semibold text-foreground">
            {item.title}
          </span>
          <span className="mt-0.5 block truncate text-[13px] text-muted">
            {healTypeLabel(item.type)}
            {since ? ` · Since ${since}` : ""}
          </span>
        </span>
        {editing ? removeBtn : <SelectChevron direction="right" className="relative z-[1] shrink-0" />}
      </div>
    );
  }

  if (pin.kind === "journal_shortcut") {
    const meta = journalMeta(pin.writingType);
    const Icon = meta.icon;
    if (hero) {
      return (
        <div className="relative flex min-h-10 items-center gap-2.5">
          {!editing ? (
            <Link
              href={journalHref(pin.writingType)}
              className="absolute inset-0 z-0"
              aria-label={meta.title}
            />
          ) : null}
          <span className={thumb} aria-hidden>
            <Icon className="size-3.5" strokeWidth={1.8} />
          </span>
          <span className={`relative z-[1] min-w-0 flex-1 pointer-events-none ${titleCls}`}>
            {meta.title}
          </span>
          {editing ? (
            removeBtn
          ) : (
            <Link
              href={journalHref(pin.writingType)}
              className={actionPill}
              onClick={(e) => e.stopPropagation()}
            >
              Start
            </Link>
          )}
        </div>
      );
    }
    return (
      <div className="relative flex items-center gap-3">
        {!editing ? (
          <Link
            href={journalHref(pin.writingType)}
            className="absolute inset-0 z-0"
            aria-label={meta.title}
          />
        ) : null}
        <span className="relative z-[1] inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-link">
          <Icon className="size-[18px]" strokeWidth={2} aria-hidden />
        </span>
        <span className="relative z-[1] min-w-0 flex-1 pointer-events-none text-[15px] font-semibold text-foreground">
          {meta.title}
        </span>
        {editing ? (
          removeBtn
        ) : (
          <Link
            href={journalHref(pin.writingType)}
            className="accent-fill-gradient relative z-[1] inline-flex h-8 shrink-0 items-center rounded-full px-3 text-[13px] font-semibold text-on-accent"
            onClick={(e) => e.stopPropagation()}
          >
            Start
          </Link>
        )}
      </div>
    );
  }

  return null;
}

function PlayTiny() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function HomePinPicker({
  meditations,
  dreams,
  healItems,
  onClose,
}: {
  meditations: LibraryMeditationItem[];
  dreams: PlanDream[];
  healItems: HealItem[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<PickerStep>("root");
  const [query, setQuery] = useState("");
  const { mounted, entered } = useOverlayEnterExit(true, "bottom");
  const motionMs = overlayDurationClass(entered, "bottom");
  const quotes = loadIdeateQuotesStore().quotes.filter((q) => q.text.trim());
  const questions = loadIdeateReflectionQuestionsStore().questions.filter((q) =>
    q.text.trim(),
  );
  const values = loadIdeateValuesStore().values.filter((v) => v.text.trim());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!mounted || typeof document === "undefined") return null;

  function pinAndClose(
    pin: Parameters<typeof pinHomeItem>[0],
  ) {
    pinHomeItem(pin);
    onClose();
  }

  function goPending(
    option: "daily_quote" | "daily_question" | "values",
    part: "words" | "questions" | "values",
  ) {
    writePendingFoundationPin({ target: "home", option, part });
    onClose();
    router.push(foundationsHrefForPending(part));
  }

  const recent = meditations.slice(0, 5);
  const searchHits = query.trim()
    ? meditations.filter((m) =>
        (m.title ?? "").toLowerCase().includes(query.trim().toLowerCase()),
      )
    : null;

  let body: ReactNode = null;
  if (step === "root") {
    body = (
      <ul className="flex flex-col px-2 pb-2">
        {!isSingletonPinned("story") ? (
          <PickerRow
            title="Your story"
            line="Listen from Home"
            onClick={() => pinAndClose({ kind: "story" })}
          />
        ) : null}
        {!isSingletonPinned("affirmations") ? (
          <PickerRow
            title="Today's affirmations"
            line="Narrate or play from Home"
            onClick={() => pinAndClose({ kind: "affirmations" })}
          />
        ) : null}
        <PickerRow
          title="A meditation"
          line="Search or pick a recent one"
          chevron
          onClick={() => setStep("meditation")}
        />
        <PickerRow
          title="A life area"
          line="Pick one of your life areas"
          chevron
          onClick={() => setStep("life_area")}
        />
        <PickerRow
          title="A Heal item"
          line="Pick something you're carrying"
          chevron
          onClick={() => setStep("heal")}
        />
        {!isSingletonPinned("vision_board") ? (
          <PickerRow
            title="Your vision board"
            line="See your pictures every day"
            onClick={() => pinAndClose({ kind: "vision_board" })}
          />
        ) : null}
        {!isSingletonPinned("daily_quote") ? (
          <PickerRow
            title="A quote each day"
            line={
              quotes.length === 0
                ? "Add a quote first ›"
                : "One of your words to keep, a new one each day"
            }
            empty={quotes.length === 0}
            icon={<MessageSquareQuote className="size-4" strokeWidth={1.8} />}
            onClick={() =>
              quotes.length === 0
                ? goPending("daily_quote", "words")
                : pinAndClose({ kind: "daily_quote" })
            }
          />
        ) : null}
        {!isSingletonPinned("daily_question") ? (
          <PickerRow
            title="A question each day"
            line={
              questions.length === 0
                ? "Add a question first ›"
                : "One of your questions, a new one each day"
            }
            empty={questions.length === 0}
            icon={<HelpCircle className="size-4" strokeWidth={1.8} />}
            onClick={() =>
              questions.length === 0
                ? goPending("daily_question", "questions")
                : pinAndClose({ kind: "daily_question" })
            }
          />
        ) : null}
        {!isSingletonPinned("values") ? (
          <PickerRow
            title="Your values"
            line={
              values.length === 0
                ? "Add values first ›"
                : "All your values as a row"
            }
            empty={values.length === 0}
            icon={<Sparkles className="size-4" strokeWidth={1.8} />}
            onClick={() =>
              values.length === 0
                ? goPending("values", "values")
                : pinAndClose({ kind: "values" })
            }
          />
        ) : null}
        <PickerRow
          title="A journal shortcut"
          line="One tap to start Journal, Gratitudes, Morning pages or Thought"
          chevron
          onClick={() => setStep("journal_shortcut")}
        />
      </ul>
    );
  } else if (step === "meditation") {
    const list = searchHits ?? recent;
    body = (
      <div className="flex flex-col gap-3 px-4 pb-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search your meditations"
          className="h-11 w-full rounded-full border border-border bg-card px-4 text-[15px] text-foreground outline-none placeholder:text-muted"
        />
        <p className="text-[11px] font-semibold uppercase tracking-[1.6px] text-[#8A6424]">
          {searchHits ? "Results" : "Recently played"}
        </p>
        <ul className="flex flex-col gap-2">
          {list
            .filter((m) => !isMeditationPinned(m.s3Key))
            .map((m) => (
              <li key={m.s3Key} className="flex items-center gap-3">
                <span className="size-12 shrink-0 overflow-hidden rounded-[10px] bg-[linear-gradient(135deg,#E9C890,#7F93AE)]">
                  {m.coverImageUrl ? (
                    <img src={m.coverImageUrl} alt="" className="h-full w-full object-cover" />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 font-display text-[16px] leading-tight text-foreground">
                    {m.title?.trim() || "Untitled"}
                  </span>
                  <span className="mt-0.5 block truncate text-[12px] text-muted">
                    {[
                      m.speakerName?.trim(),
                      formatLibraryMeditationDuration(m) !== "—"
                        ? formatLibraryMeditationDuration(m)
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <button
                  type="button"
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full border border-border px-3 text-[13px] font-semibold text-foreground"
                  onClick={() =>
                    pinAndClose({
                      kind: "meditation",
                      meditationKey: m.s3Key,
                      title: m.title?.trim() || "Untitled",
                      coverImageUrl: m.coverImageUrl,
                      speakerName: m.speakerName,
                      durationSeconds: m.durationSeconds,
                    })
                  }
                >
                  Pin
                </button>
              </li>
            ))}
        </ul>
      </div>
    );
  } else if (step === "life_area") {
    body = (
      <ul className="flex flex-col gap-2 px-4 pb-3">
        {dreams
          .filter((d) => !isLifeAreaPinned(d.id))
          .map((dream) => {
            const token = lifeAreaColorToken(dream.colorId);
            const Icon = lifeAreaIconComponent(dream.iconId);
            const doing =
              doingItemsForLifeArea(loadIdeateStore(), dream.id)[0]?.title.trim() ||
              null;
            return (
              <li key={dream.id} className="flex items-center gap-3">
                <span
                  className="inline-flex size-10 shrink-0 items-center justify-center rounded-full text-white"
                  style={{ backgroundColor: token.deep }}
                >
                  <Icon className="size-4" strokeWidth={2} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-[17px] text-foreground">
                    {dream.title.trim() || "Untitled"}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-muted">
                    {doing ? `Doing: ${doing}` : "Choose what you're on"}
                  </span>
                </span>
                <button
                  type="button"
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full border border-border px-3 text-[13px] font-semibold text-foreground"
                  onClick={() =>
                    pinAndClose({ kind: "life_area", dreamId: dream.id })
                  }
                >
                  Pin
                </button>
              </li>
            );
          })}
      </ul>
    );
  } else if (step === "heal") {
    body = (
      <ul className="flex flex-col gap-2 px-4 pb-3">
        {healItems
          .filter((h) => !isHealPinned(h.id))
          .map((item) => (
            <li key={item.id} className="flex items-center gap-3">
              <span
                className="size-9 shrink-0 rounded-[8px]"
                style={{
                  backgroundColor: healItemHeroBase(item.colorId),
                  backgroundImage: healItemHeroGradient(item.colorId),
                }}
              />
              <span className="min-w-0 flex-1 text-[15px] font-semibold text-foreground">
                {item.title}
              </span>
              <button
                type="button"
                className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full border border-border px-3 text-[13px] font-semibold text-foreground"
                onClick={() =>
                  pinAndClose({ kind: "heal", healItemId: item.id })
                }
              >
                Pin
              </button>
            </li>
          ))}
      </ul>
    );
  } else if (step === "journal_shortcut") {
    const types: JournalWritingType[] = [
      "journal",
      "gratitude",
      "morning_pages",
      "thought",
    ];
    body = (
      <ul className="flex flex-col px-2 pb-2">
        {types
          .filter((t) => !isJournalShortcutPinned(t))
          .map((type) => {
            const meta = journalMeta(type);
            const Icon = meta.icon;
            return (
              <li key={type}>
                <button
                  type="button"
                  onClick={() =>
                    pinAndClose({ kind: "journal_shortcut", writingType: type })
                  }
                  className="flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-3 text-left hover:bg-accent-soft/40"
                >
                  <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-accent-soft text-foreground">
                    <Icon className="size-5" strokeWidth={1.8} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] font-semibold text-foreground">
                      {meta.title}
                    </span>
                    <span className="mt-0.5 block text-[13px] text-muted">
                      {meta.line}
                    </span>
                  </span>
                  <span className="inline-flex h-8 shrink-0 items-center rounded-full border border-border px-3 text-[13px] font-semibold text-foreground">
                    Pin
                  </span>
                </button>
              </li>
            );
          })}
      </ul>
    );
  }

  const title =
    step === "root"
      ? "Pin something"
      : step === "meditation"
        ? "Pin a meditation"
        : step === "life_area"
          ? "Pin a life area"
          : step === "heal"
            ? "Pin a Heal item"
            : "Pin a journal shortcut";

  return createPortal(
    <div className="fixed inset-0 z-[210] flex items-end justify-center">
      <button
        type="button"
        aria-label="Close"
        className={`absolute inset-0 bg-black/40 ${APP_OVERLAY_SCRIM_CLASS} ${motionMs} ${
          entered ? "opacity-100" : "opacity-0"
        }`}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative w-full max-w-lg rounded-t-[20px] border border-border bg-card pb-[max(16px,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_28px_rgb(15_27_45_/_0.12)] ${APP_OVERLAY_PANEL_MOTION_CLASS} ${motionMs} ${
          entered ? "translate-y-0" : "translate-y-full"
        }`}
      >
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-border" aria-hidden />
        <div className="flex items-center gap-2 px-5 pb-2">
          {step !== "root" ? (
            <button
              type="button"
              aria-label="Back"
              onClick={() => {
                setStep("root");
                setQuery("");
              }}
              className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-card"
            >
              <span className="inline-block rotate-180">
                <SelectChevron direction="right" />
              </span>
            </button>
          ) : null}
          <h2 className="font-display text-[22px] text-foreground">{title}</h2>
        </div>
        {body}
      </div>
    </div>,
    document.body,
  );
}

function PickerRow({
  title,
  line,
  onClick,
  chevron = false,
  empty = false,
  icon,
}: {
  title: string;
  line: string;
  onClick: () => void;
  chevron?: boolean;
  empty?: boolean;
  icon?: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={`flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 text-left hover:bg-accent-soft/40 ${
          empty ? "opacity-50" : ""
        }`}
      >
        <span
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-link"
          aria-hidden
        >
          {icon ?? <Plus className="size-4" strokeWidth={2.2} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-foreground">
            {title}
          </span>
          <span
            className={`mt-0.5 block text-[12.5px] leading-snug ${
              empty ? "font-semibold text-accent-link" : "text-muted"
            }`}
          >
            {line}
          </span>
        </span>
        {chevron && !empty ? (
          <SelectChevron direction="right" className="shrink-0" />
        ) : null}
      </button>
    </li>
  );
}

export { tryPinHomeOrToast } from "@/lib/home-pins";
