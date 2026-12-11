// import { guestBlocks } from "@/lib/shared-guest"; // story gates now open the create_story sheet (consciously-guest-create-flows)
import {
  clearGuestCreateDraftSoon,
  isSharedGuestSession,
  peekGuestCreateDraftFor,
} from "@/lib/shared-guest";
import {
  applyGuestStoryDraftInputs,
  guestStoryFinal,
  type GuestStoryDraftInput,
} from "@/lib/guest-story-draft";
import * as Switch from "@radix-ui/react-switch";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  Mic,
  MoreHorizontal,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { pushAppToast } from "@/lib/app-toast";
import { ManifestForNowLine } from "@/components/plan/manifest-for-now-line";
import { storyForNowLine } from "@/lib/manifest-getting-started";
import { appendSpokenText, useWhisperDictation } from "@/hooks/use-whisper-dictation";
import { useMinWidth } from "@/hooks/use-min-width";
import {
  getMedimadeSessionDisplayName,
  getMedimadeSessionEmail,
} from "@/lib/auth-session";
import { loadIdeateValuesStore } from "@/lib/ideate-values";
import { isDemoIdeateDream } from "@/lib/ideate-demo-seed";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
import { firstNameFromAccount, romanNumeral } from "@/lib/manifesto-print";
import {
  STORY_LISTEN_GOAL_MIN,
  STORY_LISTEN_GOAL_WORDS,
  addStoryVersion,
  addUpdatedStoryVersion,
  composeSectionsForUpdate,
  countWords,
  draftIsEmpty,
  draftPlainText,
  emptyManifestoStoryStore,
  emptyStoryChatIntake,
  listeningFillPercent,
  listeningMinutes,
  beginGuestStoryEditSession,
  endGuestStoryEditSession,
  loadManifestoStoryStore,
  patchVersionSectionText,
  saveManifestoStoryStore,
  saveManifestoStoryStoreLocal,
  storyInputBlocks,
  storyInputChangedSincePrepared,
  storyInputFingerprint,
  storyNarrationDrift,
  storySectionKey,
  versionSections,
  hashStorySectionText,
  isStoryTopicId,
  type ManifestoStoryStoreV1,
  type StoryChatMessageV1,
  type StoryInputBlock,
  type StoryNarrationVoice,
  type StoryTopicId,
  type StoryTopicNoteSource,
  type StoryTopicNoteV1,
  type StoryVersion,
  type StoryVersionSection,
} from "@/lib/manifesto-story";
import {
  STORY_TOPICS,
  looksLikePreparedNarration,
  markTopicNotesProcessed,
  narrationRewritesFor,
  newStoryLines,
  newTopicNoteId,
  noteTextForNarration,
  notesFromTopicAssignments,
  planTopicPrepare,
  saveAcceptedLineRewrites,
  staleStoryTopicIds,
  storyTopicLabel,
  topicWordCount,
  topicsCoveredCount,
} from "@/lib/story-topics";
import {
  fileStoryBlocksIntoTopics,
  prepareStoryTopicSection,
} from "@/lib/story-topics-llm";
import { storyChatQuestionById } from "@/lib/manifesto-story-chat-questions";
import { setAppMobileSubpage } from "@/lib/app-mobile-subpage";
import { listLibraryMeditations } from "@/lib/medimade-api";
import { useLibraryPlayer } from "@/components/library-player-provider";
import { StoryInputByTopicCard } from "@/components/plan/manifesto-story-input-by-topic";
import { StoryTopicPage } from "@/components/plan/manifesto-story-topic-page";
import {
  StoryNarrationByTopicCard,
  StoryPrepareAgainHint,
} from "@/components/plan/manifesto-story-narration-by-topic";
import {
  ManifestoStoryPrepareSheet,
  StoryNarrationVoiceSheet,
  type StoryPrepareRequest,
} from "@/components/plan/manifesto-story-prepare-sheet";
import {
  renamePriorStoryAudioInLibrary,
  storyExistsForStartAgain,
} from "@/lib/manifesto-story-placement";
import { CardActionsMenuSurface } from "@/components/card-actions-menu-surface";
import { SoundsConfirmModal } from "@/components/sounds-confirm-modal";
import { SegmentedPillTabs } from "@/components/segmented-pill-tabs";
import {
  STORY_ANSWER_PLACEHOLDER,
  STORY_OPENER_PLACEHOLDER,
  STORY_OPENER_PROMPT_ID,
  areaRefIdFromPromptId,
  draftHasPromptLabel,
  draftSectionsForCompose,
  insertPromptLabel,
  isTextHiddenByCollapse,
  parseStoryDraft,
  promptsDoneFromDraft,
  removePromptLabel,
  serializeStoryDraft,
  toggleLabelCollapsed,
  wordsOwnedByLabel,
  type RaiseLifeAreaMeta,
  type StoryDraftNode,
} from "@/lib/manifesto-story-draft";
import {
  BottomSheet,
  RaiseCard,
  RaiseSheetBody,
} from "@/components/plan/raise-ceiling-panel";
import {
  composeStoryThirdPerson,
  prepareStoryFromInput,
  lockedSentenceRanges,
  pruneRaiseLocks,
  raiseLockFromAcceptedSpan,
  raiseLocksForPassedSentences,
  nextRaiseLevel,
  RAISE_LEVEL_NAME,
  raiseStoryCeiling,
  raiseSuggestionLabel,
  regenerateFindingLine,
  regenerateStorySuggestion,
  surroundingSentences,
  stripOvertlyNegativeRaiseLocks,
  suggestionAt,
  type RaiseLevel,
  type RaiseSuggestions,
  type StoryFinding,
} from "@/lib/manifesto-story-llm";
import { fetchUserSettings, patchUserSettings } from "@/lib/settings-api";
import {
  markStoryPronounsChosen,
  mergeAccountPronouns,
  readAccountPronounsLocal,
  readStoryPronounsChosen,
  readStorySetupPronouns,
  writeAccountPronounsLocal,
} from "@/lib/settings-local-defaults";
import {
  STORY_PRONOUN_CHOICES,
  type AccountPronouns,
} from "@/lib/story-pronouns";
import {
  STORY_OPENER_PROMPT,
  STORY_PROMPT_TOPICS,
  buildStoryPromptLibrary,
  orderUnusedStoryPrompts,
  promptGroupHasCoverage,
  type StoryPrompt,
  type StoryPromptFilter,
  type StoryPromptTopicKey,
} from "@/lib/manifesto-story-prompts";
import { loadPlanDreamsStore } from "@/lib/plan-dreams";
import { useIdeateCloud } from "@/components/plan/ideate-cloud-provider";
import {
  ManifestoStoryNarrateRail,
  type NarrationCardState,
} from "@/components/plan/manifesto-story-narrate-rail";
import {
  AmbitionAimBar,
  RaiseLevelDial,
  RaiseLineDial,
  SunFace,
} from "@/components/plan/raise-level-dial";
import {
  // ManifestoStoryPrepareCheck, // Story no-ceiling: Before you narrate gated off
  type PrepareCheckDecision,
} from "@/components/plan/manifesto-story-prepare-check";
import { ManifestoStoryChatIntake } from "@/components/plan/manifesto-story-chat-intake";
import { ensureManifestoStoryReminderPoller } from "@/lib/manifesto-story-reminder";
import {
  APP_MOBILE_TAB_BAR_CHANGED,
  APP_MOBILE_TAB_BAR_GAP_PX,
  getAppMobileTabBarState,
} from "@/lib/app-mobile-tab-bar";

/* ------------------------------------------------------------- constants */

const LIGHT = "color-mix(in srgb, var(--gold) 70%, white)";
const SERIF_DISPLAY: CSSProperties = { fontVariationSettings: "'opsz' 144" };
const SERIF_TEXT: CSSProperties = { fontVariationSettings: "'opsz' 24" };
const MIN_WORDS_TO_COMPOSE = 150;
const AUTOSAVE_MS = 1000;
/** Old free-text draft editor on the Input tab (mobile branch kept, off). */
const SHOW_LEGACY_DRAFT_EDITOR = false;

const CARD =
  "rounded-2xl border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]";
/** Match Manifesto print / overview pages — keep cards clear of the shell. */
const PAGE =
  "mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-4 px-4 pb-10 pt-4 sm:px-6";
/** Mobile stacks cards with a 12px gap. */
const PAGE_MOBILE = PAGE.replace("gap-4", "gap-3");
const BTN_PRIMARY =
  "accent-fill-gradient inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full px-[18px] text-sm font-semibold text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-[0.45]";
const BTN_OUTLINE =
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:border-accent/50 disabled:cursor-not-allowed disabled:opacity-[0.45]";
const LABEL_CAPS =
  "font-ui text-[10px] font-semibold uppercase tracking-[2.6px] text-accent-link";

/* --------------------------------------------------------------- helpers */

function useSessionFirstName(): string {
  const read = () =>
    firstNameFromAccount(
      getMedimadeSessionDisplayName(),
      getMedimadeSessionEmail(),
    );
  const [name, setName] = useState(read);
  useEffect(() => {
    const sync = () => setName(read());
    window.addEventListener("medimade-session-changed", sync);
    return () => window.removeEventListener("medimade-session-changed", sync);
  }, []);
  return name;
}

const emptyText = (): StoryDraftNode => ({ kind: "text", text: "" });

/**
 * Guarantee the structure the editor relies on: every label is followed by a
 * text node, a break is always preceded by one, and the draft ends in text.
 */
function normalizeNodes(nodes: readonly StoryDraftNode[]): StoryDraftNode[] {
  const out: StoryDraftNode[] = [];
  for (const n of nodes) {
    const prev = out[out.length - 1];
    if (prev && prev.kind === "label" && n.kind !== "text") {
      out.push(emptyText());
    }
    if (n.kind === "break" && (!prev || prev.kind === "break")) {
      out.push(emptyText());
    }
    out.push(n);
  }
  const last = out[out.length - 1];
  if (!last || last.kind !== "text") out.push(emptyText());
  return out;
}

function nodesFromDraft(draft: string): StoryDraftNode[] {
  return normalizeNodes(parseStoryDraft(draft));
}

/** Story body only — prompt labels never reach the model. */
function bodyDraft(nodes: readonly StoryDraftNode[]): string {
  return serializeStoryDraft(nodes.filter((n) => n.kind !== "label"));
}

function lastTextIndex(nodes: readonly StoryDraftNode[]): number {
  for (let i = nodes.length - 1; i >= 0; i--) {
    if (nodes[i]!.kind === "text") return i;
  }
  return -1;
}

/** Index of the label that owns the text node at `index`, or -1. */
function owningLabelIndex(
  nodes: readonly StoryDraftNode[],
  index: number,
): number {
  for (let i = index - 1; i >= 0; i--) {
    const n = nodes[i]!;
    if (n.kind === "break") return -1;
    if (n.kind === "label") return i;
  }
  return -1;
}

type FindingLineStatus = "open" | "used" | "kept";

type LiveFinding = {
  id: string;
  /** Index of the text node in the draft nodes. */
  node: number;
  start: number;
  end: number;
  quote: string;
  type: StoryFinding["type"];
  suggestion: string;
  suggestions: RaiseSuggestions;
  /** Which rewrite this line is showing. Independent of the big dial. */
  level: RaiseLevel;
  status: FindingLineStatus;
  pastSuggestions: string[];
};

type RawFinding = Pick<
  StoryFinding,
  "id" | "quote" | "type" | "suggestion" | "suggestions"
> & {
  level?: RaiseLevel;
  status?: FindingLineStatus;
  pastSuggestions?: string[];
};

function withAnother(
  f: LiveFinding,
  suggestion: string,
): LiveFinding {
  const past =
    !suggestion || f.pastSuggestions.includes(suggestion)
      ? f.pastSuggestions
      : [...f.pastSuggestions, suggestion];
  return {
    ...f,
    pastSuggestions: past,
    suggestions: { ...f.suggestions, [f.level]: suggestion },
    suggestion: f.level === "ambitious" ? suggestion : f.suggestion,
  };
}

function pastFromSuggestions(suggestions: RaiseSuggestions): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const level of ["ambitious", "audacious", "delusional"] as const) {
    const text = suggestions[level].trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  return out;
}

/** promptId or `"opening"` for the text node’s owning section. */
function sectionKeyForDraftNode(
  nodes: readonly StoryDraftNode[],
  nodeIndex: number,
): string {
  let key = "opening";
  for (let i = 0; i <= nodeIndex; i++) {
    const n = nodes[i];
    if (n?.kind === "label") key = n.promptId;
  }
  return key;
}

function filterFindingsToSectionKeys(
  findings: readonly LiveFinding[],
  nodes: readonly StoryDraftNode[],
  keys: readonly string[] | null,
): LiveFinding[] {
  if (!keys || keys.length === 0) return [...findings];
  const set = new Set(keys);
  return findings.filter((f) =>
    set.has(sectionKeyForDraftNode(nodes, f.node)),
  );
}

/** Find each quote inside the text nodes (the model works on plain text). */
function locateFindings(
  nodes: readonly StoryDraftNode[],
  raw: readonly RawFinding[],
  fallbackLevel: RaiseLevel = "audacious",
): LiveFinding[] {
  const out: LiveFinding[] = [];
  for (const f of raw) {
    if (!f.quote) continue;
    let placed = false;
    for (let ni = 0; ni < nodes.length && !placed; ni++) {
      const n = nodes[ni]!;
      if (n.kind !== "text") continue;
      let from = 0;
      for (;;) {
        const idx = n.text.indexOf(f.quote, from);
        if (idx < 0) break;
        const end = idx + f.quote.length;
        const clash = out.some(
          (o) => o.node === ni && !(end <= o.start || idx >= o.end),
        );
        if (!clash) {
          out.push({
            id: f.id,
            node: ni,
            start: idx,
            end,
            quote: f.quote,
            type: f.type,
            suggestion: f.suggestion,
            suggestions: f.suggestions,
            level:
              f.level === "delusional"
                ? "audacious"
                : (f.level ?? fallbackLevel),
            status: f.status ?? "open",
            pastSuggestions: f.pastSuggestions?.length
              ? f.pastSuggestions
              : pastFromSuggestions(f.suggestions),
          });
          placed = true;
          break;
        }
        from = idx + 1;
      }
    }
  }
  return out.sort((a, b) => a.node - b.node || a.start - b.start);
}

/** Shift findings after an edit; drop any finding the edit touched. */
function adjustFindings(
  findings: readonly LiveFinding[],
  node: number,
  oldText: string,
  newText: string,
): LiveFinding[] {
  const max = Math.min(oldText.length, newText.length);
  let p = 0;
  while (p < max && oldText[p] === newText[p]) p++;
  let s = 0;
  while (
    s < max - p &&
    oldText[oldText.length - 1 - s] === newText[newText.length - 1 - s]
  ) {
    s++;
  }
  const oldTail = oldText.length - s;
  const delta = newText.length - oldText.length;
  const out: LiveFinding[] = [];
  for (const f of findings) {
    if (f.node !== node) {
      out.push(f);
    } else if (f.end <= p) {
      out.push(f);
    } else if (f.start >= oldTail) {
      out.push({ ...f, start: f.start + delta, end: f.end + delta });
    }
  }
  return out;
}

/* ------------------------------------------------------- small widgets */

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <Switch.Root
      checked={checked}
      onCheckedChange={(v) => onChange(Boolean(v))}
      aria-label={label}
      className="relative h-5 w-9 shrink-0 cursor-pointer rounded-full border border-border bg-muted transition-colors data-[state=checked]:border-accent-button data-[state=checked]:bg-accent-button disabled:cursor-not-allowed disabled:opacity-50"
    >
      <Switch.Thumb className="block h-4 w-4 translate-x-[2px] rounded-full bg-card shadow-sm transition-transform will-change-transform data-[state=checked]:translate-x-[16px]" />
    </Switch.Root>
  );
}

function ListeningMeter({
  words,
  compact,
}: {
  words: number;
  compact?: boolean;
}) {
  const mins = listeningMinutes(words);
  const fill = listeningFillPercent(words);
  return (
    <div
      className={
        compact
          ? "w-full min-w-0"
          : "ml-auto min-w-[260px] max-w-full shrink-0 basis-[420px]"
      }
    >
      <div className="flex flex-wrap items-baseline gap-x-[10px] gap-y-1">
        <span
          className={`font-display text-foreground ${compact ? "text-xl" : "text-2xl"}`}
          style={SERIF_DISPLAY}
        >
          {mins} min
        </span>
        <span
          className={`text-foreground/80 ${compact ? "text-xs" : "text-[13px]"}`}
        >
          {/* Was: of listening · {words.toLocaleString()} words (by-topic pack drops the word count) */}
          of listening
        </span>
        <span className="ml-auto text-xs text-muted">
          Goal {STORY_LISTEN_GOAL_MIN} min
        </span>
      </div>
      <div className="relative mt-2 h-[6px] rounded-[3px] bg-border">
        <div
          className="h-full rounded-[3px] bg-accent transition-[width] duration-300"
          style={{ width: `${fill}%` }}
        />
        <span
          aria-hidden
          className="absolute -top-[4px] right-0 h-[14px] w-[2px] bg-accent-link"
        />
      </div>
    </div>
  );
}

const HOLD_BACK =
  "Don’t hold back. Write the biggest version of your life you can imagine.";
const VISION_SUBLINE =
  "Your whole life vision, written as if it’s already true. Aim for ten minutes of listening.";

function PageHeader({
  words,
  wide,
  toolbar,
  mobileTitleRight,
  overflowMenu,
  mobileTabs,
  mobileFooter,
  showSubline = true,
  /** Writing A/D uses the hold-back line; guidelines / B keep the vision subline. */
  holdBackSubline = false,
}: {
  words: number;
  wide: boolean;
  toolbar?: ReactNode;
  mobileTitleRight?: ReactNode;
  /** Low-emphasis ⋯ actions (e.g. Start again). */
  overflowMenu?: ReactNode;
  /** Full-width draft/narration toggle between title and meter. */
  mobileTabs?: ReactNode;
  /** When set (mobile writing), the card is title row + meter + footer. */
  mobileFooter?: ReactNode;
  showSubline?: boolean;
  holdBackSubline?: boolean;
}) {
  const meter = <ListeningMeter words={words} compact={!wide} />;
  const titleActions =
    mobileTitleRight || overflowMenu ? (
      <div className="flex shrink-0 items-center gap-1.5">
        {mobileTitleRight}
        {overflowMenu}
      </div>
    ) : null;
  const subline = holdBackSubline ? (
    <p
      className={`font-display italic leading-[1.45] text-accent-link ${
        wide ? "text-base" : "-mt-1 text-sm"
      }`}
      style={SERIF_TEXT}
    >
      {HOLD_BACK}
    </p>
  ) : (
    <p className={`text-foreground/80 ${wide ? "text-[15px]" : "text-[13px]"}`}>
      {VISION_SUBLINE}
    </p>
  );

  if (!wide) {
    if (mobileFooter || mobileTabs) {
      return (
        <div className={`${CARD} flex flex-col gap-3 px-4 py-3.5`}>
          <div className="flex items-center justify-between gap-3">
            <h2
              className="font-display text-2xl text-foreground"
              style={SERIF_DISPLAY}
            >
              Your story
            </h2>
            {titleActions}
          </div>
          {mobileTabs}
          {showSubline ? subline : null}
          {meter}
          {mobileFooter}
        </div>
      );
    }
    return (
      <div
        className={`${CARD} flex flex-col ${
          showSubline ? "gap-3.5 p-[18px]" : "gap-3 px-4 py-3.5"
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h2
              className="font-display text-2xl text-foreground"
              style={SERIF_DISPLAY}
            >
              Your story
            </h2>
            {showSubline ? subline : null}
          </div>
          {titleActions}
        </div>
        {meter}
      </div>
    );
  }

  return (
    <div
      className={`${CARD} flex flex-col ${
        toolbar ? "gap-[18px] px-8 pb-[18px] pt-[22px]" : "px-8 py-[22px]"
      }`}
    >
      <div className="flex flex-wrap items-end gap-8">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <div className="flex min-w-0 flex-col gap-[6px]">
            <h2
              className="font-display text-[30px] font-normal leading-tight text-foreground"
              style={SERIF_DISPLAY}
            >
              Your story
            </h2>
            {showSubline ? subline : null}
          </div>
          {overflowMenu}
        </div>
        {meter}
      </div>
      {toolbar}
    </div>
  );
}

function StoryOverflowMenu({
  onStartAgain,
  onNarrationVoice,
}: {
  onStartAgain?: () => void;
  onNarrationVoice?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  return (
    <div className="relative shrink-0">
      <button
        ref={btnRef}
        type="button"
        aria-label="More story actions"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground/70 transition-colors hover:border-accent/40 hover:text-foreground"
      >
        <MoreHorizontal className="size-4" strokeWidth={2} aria-hidden />
      </button>
      <CardActionsMenuSurface
        open={open}
        onClose={() => setOpen(false)}
        title="Your story"
        anchorRef={btnRef}
      >
        {onNarrationVoice ? (
          <button
            type="button"
            role="menuitem"
            className="flex w-full min-h-12 cursor-pointer items-center gap-2.5 px-4 py-3 text-left text-[15px] text-foreground hover:bg-background sm:min-h-0 sm:px-3 sm:py-2 sm:text-sm"
            onClick={() => {
              setOpen(false);
              onNarrationVoice();
            }}
          >
            Narration voice
          </button>
        ) : null}
        {onStartAgain ? (
          <button
            type="button"
            role="menuitem"
            className="flex w-full min-h-12 cursor-pointer items-center gap-2.5 px-4 py-3 text-left text-[15px] text-foreground hover:bg-background sm:min-h-0 sm:px-3 sm:py-2 sm:text-sm"
            onClick={() => {
              setOpen(false);
              onStartAgain();
            }}
          >
            Start again
          </button>
        ) : null}
      </CardActionsMenuSurface>
    </div>
  );
}

function TalkButton({
  height,
  recording,
  busy,
  onClick,
  className = "",
}: {
  height: string;
  recording: boolean;
  busy: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-pressed={recording}
      className={`${BTN_OUTLINE} ${height} ${className} ${
        recording ? "border-accent bg-accent-soft" : ""
      }`}
    >
      <Mic
        className={`h-4 w-4 ${recording ? "animate-pulse text-accent-link" : ""}`}
        aria-hidden
      />
      {busy ? "Transcribing…" : recording ? "Stop" : "Talk it out"}
    </button>
  );
}

function Rule() {
  return (
    <span
      aria-hidden
      className="block h-px flex-1"
      style={{ backgroundColor: LIGHT }}
    />
  );
}

/**
 * Floating Raise + mic toolbar. Desktop: 24px from bottom, right-aligned to the
 * writing card. Mobile: bottom-right; lifts above the on-screen keyboard via
 * visualViewport (and Capacitor Keyboard when present).
 */
function FloatingEditorTools({
  wide,
  anchorRef,
  hidden,
  raising,
  raiseDisabled,
  onRaise,
  recording,
  busy,
  onTalk,
  hideTalk = false,
}: {
  wide: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  hidden: boolean;
  raising: boolean;
  raiseDisabled: boolean;
  onRaise: () => void;
  recording: boolean;
  busy: boolean;
  onTalk: () => void;
  /** Guest: dictation is a model call — hidden. */
  hideTalk?: boolean;
}) {
  const [rightPx, setRightPx] = useState(24);
  const [bottomPx, setBottomPx] = useState(wide ? 24 : 16);
  const [tabLift, setTabLift] = useState(0);

  useEffect(() => {
    if (wide) {
      setTabLift(0);
      return;
    }
    const sync = () => {
      const s = getAppMobileTabBarState();
      setTabLift(s.visible ? s.offsetPx + APP_MOBILE_TAB_BAR_GAP_PX : 0);
    };
    sync();
    window.addEventListener(APP_MOBILE_TAB_BAR_CHANGED, sync);
    return () => window.removeEventListener(APP_MOBILE_TAB_BAR_CHANGED, sync);
  }, [wide]);

  useEffect(() => {
    if (!wide) return;
    const measure = () => {
      const el = anchorRef.current;
      if (!el || typeof window === "undefined") return;
      const rect = el.getBoundingClientRect();
      setRightPx(Math.max(14, window.innerWidth - rect.right));
    };
    measure();
    window.addEventListener("resize", measure);
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : null;
    if (anchorRef.current) ro?.observe(anchorRef.current);
    return () => {
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [wide, anchorRef]);

  useEffect(() => {
    if (wide) {
      setBottomPx(24);
      return;
    }
    const base = 16 + tabLift;
    const vv = window.visualViewport;
    const sync = () => {
      if (!vv) {
        setBottomPx(base);
        return;
      }
      const occluded = Math.max(
        0,
        window.innerHeight - (vv.height + vv.offsetTop),
      );
      setBottomPx(occluded > 40 ? occluded + 8 : base);
    };
    sync();
    vv?.addEventListener("resize", sync);
    vv?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);

    return () => {
      vv?.removeEventListener("resize", sync);
      vv?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [wide, tabLift]);

  if (hidden || typeof document === "undefined") return null;

  const h = wide ? "h-[34px]" : "h-8";
  const mic = wide ? "h-[34px] w-[34px]" : "h-8 w-8";

  return createPortal(
    <div
      role="toolbar"
      aria-label="Story editor tools"
      className="pointer-events-auto fixed z-40 flex items-center gap-2 rounded-full border border-border bg-card p-[5px]"
      style={{
        bottom: bottomPx,
        right: wide ? rightPx : 14,
        boxShadow: "0 8px 22px color-mix(in srgb, var(--foreground) 14%, transparent)",
      }}
    >
      <button
        type="button"
        onClick={onRaise}
        disabled={raiseDisabled}
        className={`accent-fill-gradient inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full px-3 text-xs font-semibold text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-[0.45] ${h}`}
      >
        <Sparkles
          className={`h-[13px] w-[13px] ${raising ? "animate-pulse" : ""}`}
          aria-hidden
        />
        {raising ? "Reading…" : "Raise the ceiling"}
      </button>
      {hideTalk ? null : (
      <button
        type="button"
        onClick={onTalk}
        disabled={busy}
        aria-label="Talk it out"
        aria-pressed={recording}
        title={busy ? "Transcribing…" : recording ? "Stop" : "Talk it out"}
        className={`inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border text-foreground transition-colors hover:border-accent/50 disabled:cursor-not-allowed disabled:opacity-[0.45] ${mic} ${
          recording ? "border-accent bg-accent-soft" : "border-border bg-card"
        }`}
      >
        <Mic
          className={`h-[15px] w-[15px] ${recording ? "animate-pulse text-accent-link" : ""}`}
          aria-hidden
        />
      </button>
      )}
    </div>,
    document.body,
  );
}

/* ---------------------------------------------------------- story cards */

function Paper({
  wide,
  title,
  headerRight,
  children,
  className = "",
  variant = "writing",
  bare = false,
  hideHeader = false,
  cardRef,
}: {
  wide: boolean;
  title: string;
  /** Plain string (caps caption) or a node (tools). */
  headerRight?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Writing (A/D) vs third-person version (B) padding. */
  variant?: "writing" | "version";
  /** Header row holds only `headerRight`, left-aligned (no title or rule). */
  bare?: boolean;
  /** Writing card: content starts at the first label / paragraph. */
  hideHeader?: boolean;
  cardRef?: RefObject<HTMLDivElement | null>;
}) {
  const padWide =
    variant === "version"
      ? "min-h-[700px] gap-[18px] px-14 pb-11 pt-10"
      : "min-h-[700px] gap-[18px] px-14 pb-14 pt-10";
  const right =
    typeof headerRight === "string" ? (
      <span className="font-ui text-[10px] font-medium uppercase tracking-[2.6px] text-muted">
        {headerRight}
      </span>
    ) : (
      headerRight
    );
  return (
    <div
      ref={cardRef}
      className={`${CARD} relative flex min-w-0 flex-1 flex-col ${
        wide ? padWide : "gap-4 px-[18px] py-5"
      } ${className}`}
    >
      {hideHeader ? null : bare ? (
        right ? <div className="relative flex items-center">{right}</div> : null
      ) : (
        <div className="relative flex items-center justify-between gap-3">
          <span
            className={`min-w-0 font-display font-normal leading-tight text-accent-link ${
              wide ? "text-xl" : "text-lg"
            }`}
          >
            {title}
          </span>
          {right ? <span className="shrink-0">{right}</span> : null}
        </div>
      )}
      {children}
    </div>
  );
}

/* ------------------------------------------------------- guidelines (C) */

const GUIDE_ITEMS: readonly { title: string; body: string }[] = [
  {
    title: "Write it as already true.",
    body: "Present tense, as if you’re living it now. “I am”, never “I will” or “I hope”.",
  },
  {
    title: "Go further than feels sensible.",
    // body: "Delusional optimism is the point. If it sounds a bit much, you’re close. Then go bigger.",
    body: "Ambitious is a clear step up that still sounds like your life. Audacious is the top of what’s plausible for someone on your path.",
  },
  {
    title: "Make it specific.",
    body: "Names, places, numbers. What you see, hear and feel on an ordinary day.",
  },
  {
    title: "Cover the whole of you.",
    body: "Who you are and how you feel, the people around you, your work, your body, your home.",
  },
  {
    title: "Write long.",
    body: `About ${STORY_LISTEN_GOAL_WORDS.toLocaleString()} words makes ten minutes of listening. Use the mic if typing slows you down.`,
  },
  {
    title: "Say it your way.",
    body: "However it comes out. We’ll turn it into the third person, by name, when you prepare it for narration.",
  },
];

function GuidelinesPaper({
  wide,
  onStart,
  onTalk,
  onBack,
  recording,
  busy,
  pronouns,
  onPronouns,
}: {
  wide: boolean;
  onStart: () => void;
  onTalk: () => void;
  onBack?: () => void;
  recording: boolean;
  busy: boolean;
  pronouns: AccountPronouns | null;
  onPronouns: (next: AccountPronouns) => void;
}) {
  const rule = <div aria-hidden className="h-px w-full bg-border" />;
  const canStart = Boolean(pronouns);
  return (
    <div
      className={`${CARD} flex flex-col text-left ${
        wide
          ? "gap-[22px] px-8 pb-[30px] pt-7"
          : "gap-4 px-[18px] pb-[22px] pt-5"
      }`}
    >
      <div className="flex flex-col gap-2">
        <span className="font-ui text-[11px] font-semibold uppercase tracking-[1.4px] text-accent-link">
          Before you start
        </span>
        <h3
          className={`font-display font-normal leading-[1.2] text-foreground ${
            wide ? "text-[26px]" : "text-[22px]"
          }`}
          style={SERIF_TEXT}
        >
          How to write your story
        </h3>
        <p
          className={`max-w-[640px] leading-[1.55] text-foreground ${
            wide ? "text-[15px]" : "text-sm"
          }`}
        >
          A long, vivid description of your life as you want it, already real.
          You’ll listen to it every night until it feels familiar.
        </p>
      </div>
      {rule}
      <div className="flex flex-col gap-2.5">
        <p className="text-[14px] font-semibold text-foreground">
          How should your story refer to you?
        </p>
        <p className="text-[13px] text-muted">
          Only the narrated story is third person — we use this nowhere else.
        </p>
        <div className="flex flex-wrap gap-2">
          {STORY_PRONOUN_CHOICES.map((choice) => {
            const active = pronouns === choice.id;
            return (
              <button
                key={choice.id}
                type="button"
                onClick={() => onPronouns(choice.id)}
                className={`inline-flex h-10 items-center rounded-full px-4 text-[14px] font-semibold ${
                  active
                    ? "border border-[#AFC2DC] text-on-accent"
                    : "border border-border bg-[#FFFDF8] text-foreground"
                }`}
                style={active ? { backgroundColor: "var(--accent-button)", backgroundImage: "var(--accent-gradient-button)" } : undefined}
              >
                {choice.label}
              </button>
            );
          })}
        </div>
      </div>
      {rule}
      <ol
        className={`grid list-none p-0 ${
          wide
            ? "grid-cols-1 gap-x-12 gap-y-6 md:grid-cols-2"
            : "grid-cols-1 gap-y-4"
        }`}
      >
        {GUIDE_ITEMS.map((item, i) => (
          <li key={item.title} className="flex gap-3.5">
            <span
              className={`shrink-0 font-display font-normal italic leading-none text-accent ${
                wide ? "w-[30px] text-[22px]" : "w-[30px] text-xl"
              }`}
              style={SERIF_TEXT}
            >
              {romanNumeral(i + 1)}
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <h4
                className={`font-display leading-[1.3] text-foreground ${
                  wide ? "text-lg" : "text-[17px]"
                }`}
                style={SERIF_TEXT}
              >
                {item.title}
              </h4>
              <p
                className={`leading-[1.55] text-foreground ${
                  wide ? "text-sm" : "text-[13px]"
                }`}
              >
                {item.body}
              </p>
            </div>
          </li>
        ))}
      </ol>
      {rule}
      <div className="flex flex-wrap items-center gap-3">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className={`${BTN_PRIMARY} h-11 px-8`}
          >
            Back to writing
          </button>
        ) : wide ? (
          <>
            <button
              type="button"
              onClick={onStart}
              disabled={!canStart}
              className={`${BTN_PRIMARY} h-11 px-8 disabled:cursor-not-allowed disabled:opacity-50`}
            >
              Start writing
            </button>
            <TalkButton
              height="h-11"
              recording={recording}
              busy={busy || !canStart}
              onClick={onTalk}
            />
          </>
        ) : null}
      </div>
      {!canStart && !onBack ? (
        <p className="text-[13px] text-muted">
          Choose how your story should refer to you, then start.
        </p>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------------- side cards */

const PROMPTS_PAGE = 6;
const USED_OPEN_KEY = "consciously.story.prompts.usedOpen";
const NAME_TAG =
  "inline whitespace-nowrap rounded px-[5px] font-medium text-accent-link [background:var(--accent-soft)] [box-shadow:inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_55%,white)]";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function PromptNameTag({
  name,
  onClick,
}: {
  name: string;
  onClick?: () => void;
}) {
  if (!onClick) {
    return <span className={NAME_TAG}>{name}</span>;
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`${NAME_TAG} cursor-pointer`}
    >
      {name}
    </button>
  );
}

function PromptText({
  prompt,
  className = "",
  onTagClick,
}: {
  prompt: Pick<StoryPrompt, "template" | "text" | "name">;
  className?: string;
  onTagClick?: () => void;
}) {
  if (!prompt.name || !prompt.template.includes("{name}")) {
    return <span className={className}>{prompt.text}</span>;
  }
  const parts = prompt.template.split("{name}");
  return (
    <span className={className}>
      {parts[0]}
      <PromptNameTag name={prompt.name} onClick={onTagClick} />
      {parts.slice(1).join(prompt.name)}
    </span>
  );
}

function filterChipClass(active: boolean): string {
  return `inline-flex h-7 max-w-full cursor-pointer items-center gap-1 truncate rounded-full border px-3 text-xs transition-colors ${
    active
      ? "border-selected bg-selected font-semibold text-on-selected"
      : "border-border bg-card text-foreground hover:border-accent/50"
  }`;
}

function PromptsCard({
  store,
  doneIds,
  filter,
  onFilter,
  unused,
  used,
  library,
  areas,
  values,
  onPick,
  onOpenUsed,
  onToggleAreas,
  onToggleValues,
  bare = false,
}: {
  store: ManifestoStoryStoreV1;
  doneIds: readonly string[];
  filter: StoryPromptFilter;
  onFilter: (f: StoryPromptFilter) => void;
  unused: StoryPrompt[];
  used: StoryPrompt[];
  library: readonly StoryPrompt[];
  areas: { id: string; title: string }[];
  values: { id: string; text: string }[];
  onPick: (p: StoryPrompt) => void;
  onOpenUsed: (promptId: string) => void;
  onToggleAreas: (v: boolean) => void;
  onToggleValues: (v: boolean) => void;
  /** Contents only (inside the mobile sheet): no card surface or heading. */
  bare?: boolean;
}) {
  const [shown, setShown] = useState(PROMPTS_PAGE);
  const [usedOpen, setUsedOpen] = useState(() => {
    try {
      return localStorage.getItem(USED_OPEN_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const [exit, setExit] = useState<{
    id: string;
    phase: "check" | "collapse";
  } | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const exitPrompt = exit
    ? (library.find((p) => p.id === exit.id) ?? null)
    : null;

  useEffect(() => {
    setShown(PROMPTS_PAGE);
  }, [filter, store.includeLifeAreas, store.includeValues]);

  const setUsedOpenPersist = (open: boolean) => {
    setUsedOpen(open);
    try {
      localStorage.setItem(USED_OPEN_KEY, open ? "1" : "0");
    } catch {
      /* ignore */
    }
  };

  const displayUnused = useMemo(() => {
    const list = unused.slice();
    if (exitPrompt && !list.some((p) => p.id === exitPrompt.id)) {
      list.unshift(exitPrompt);
    }
    return list;
  }, [unused, exitPrompt]);

  const visible = displayUnused.slice(0, shown);
  const totalForCount = unused.length;

  const runPick = (p: StoryPrompt) => {
    if (exit) return;
    if (prefersReducedMotion()) {
      onPick(p);
      setHighlightId(p.id);
      window.setTimeout(() => setHighlightId((id) => (id === p.id ? null : id)), 1200);
      return;
    }
    setExit({ id: p.id, phase: "check" });
    window.setTimeout(() => {
      setExit({ id: p.id, phase: "collapse" });
      window.setTimeout(() => {
        onPick(p);
        setExit(null);
        setHighlightId(p.id);
        window.setTimeout(
          () => setHighlightId((id) => (id === p.id ? null : id)),
          1200,
        );
      }, 250);
    }, 150);
  };

  const toggleTopic = (topic: StoryPromptTopicKey | "all") => {
    if (topic === "all") {
      onFilter({ kind: "all" });
      return;
    }
    if (filter.kind === "topic" && filter.topic === topic) {
      onFilter({ kind: "all" });
      return;
    }
    onFilter({ kind: "topic", topic });
  };

  const toggleArea = (refId: string) => {
    if (filter.kind === "area" && filter.refId === refId) {
      onFilter({ kind: "all" });
      return;
    }
    onFilter({ kind: "area", refId });
  };

  const toggleValue = (refId: string) => {
    if (filter.kind === "value" && filter.refId === refId) {
      onFilter({ kind: "all" });
      return;
    }
    onFilter({ kind: "value", refId });
  };

  return (
    <div
      className={
        bare
          ? "flex flex-col gap-[10px] px-[18px] pb-[18px]"
          : `${CARD} flex flex-col gap-[10px] px-[18px] py-4`
      }
    >
      {bare ? null : <span className={LABEL_CAPS}>Prompts</span>}
      <div className="flex flex-wrap gap-1.5">
        {STORY_PROMPT_TOPICS.map((t) => {
          const active =
            t.id === "all"
              ? filter.kind === "all"
              : filter.kind === "topic" && filter.topic === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => toggleTopic(t.id === "all" ? "all" : t.id)}
              aria-pressed={active}
              className={filterChipClass(active)}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-2 border-t border-border pt-[10px]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-foreground">Include my life areas</p>
            <p className="text-xs text-muted">Tap one to see only its prompts</p>
          </div>
          <ToggleSwitch
            checked={store.includeLifeAreas}
            onChange={onToggleAreas}
            label="Include my life areas"
          />
        </div>
        {store.includeLifeAreas && areas.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {areas.map((a) => {
              const active = filter.kind === "area" && filter.refId === a.id;
              const covered = promptGroupHasCoverage(
                library,
                doneIds,
                "area",
                a.id,
              );
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => toggleArea(a.id)}
                  aria-pressed={active}
                  className={filterChipClass(active)}
                >
                  <span className="truncate">{a.title}</span>
                  {covered ? (
                    <Check className="h-[11px] w-[11px] shrink-0 text-accent-link" aria-hidden />
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-2 border-t border-border pt-[10px]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-foreground">Include my values</p>
            <p className="text-xs text-muted">Tap one to see only its prompts</p>
          </div>
          <ToggleSwitch
            checked={store.includeValues}
            onChange={onToggleValues}
            label="Include my values"
          />
        </div>
        {store.includeValues && values.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {values.map((v) => {
              const active = filter.kind === "value" && filter.refId === v.id;
              const covered = promptGroupHasCoverage(
                library,
                doneIds,
                "value",
                v.id,
              );
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => toggleValue(v.id)}
                  aria-pressed={active}
                  className={filterChipClass(active)}
                >
                  <span className="truncate">{v.text}</span>
                  {covered ? (
                    <Check className="h-[11px] w-[11px] shrink-0 text-accent-link" aria-hidden />
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <ul className="m-0 flex list-none flex-col p-0">
        {visible.map((p) => {
          const leaving = exit?.id === p.id;
          const phase = leaving ? exit!.phase : null;
          return (
            <li
              key={p.id}
              className={`overflow-hidden border-t border-border transition-[max-height,opacity,background-color] ${
                phase === "collapse"
                  ? "max-h-0 opacity-0 duration-[250ms]"
                  : "max-h-28 opacity-100 duration-150"
              } ${phase === "check" || phase === "collapse" ? "bg-accent-soft" : ""}`}
            >
              <button
                type="button"
                onClick={() => runPick(p)}
                disabled={Boolean(exit)}
                className="flex w-full cursor-pointer items-start gap-2 py-[9px] text-left disabled:cursor-default"
              >
                <PromptText
                  prompt={p}
                  className="min-w-0 flex-1 text-sm leading-[1.45] text-foreground"
                  onTagClick={
                    p.refId
                      ? () =>
                          p.bucket === "area"
                            ? toggleArea(p.refId!)
                            : toggleValue(p.refId!)
                      : undefined
                  }
                />
                {phase === "check" || phase === "collapse" ? (
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 scale-110 text-accent-link transition-transform duration-150"
                    aria-hidden
                  />
                ) : (
                  <ArrowRight
                    className="mt-0.5 h-4 w-4 shrink-0 transition-opacity duration-150"
                    style={{ color: LIGHT }}
                    aria-hidden
                  />
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {shown < totalForCount ? (
        <div className="flex items-center justify-between gap-3 border-t border-border pt-[10px]">
          <button
            type="button"
            onClick={() => setShown((n) => n + PROMPTS_PAGE)}
            className="cursor-pointer text-[13px] font-semibold text-accent-link transition-opacity hover:opacity-80"
          >
            More prompts
          </button>
          <span className="text-xs text-muted">
            {Math.min(shown, totalForCount)} of {totalForCount}
          </span>
        </div>
      ) : null}

      {used.length > 0 ? (
        <div className="mt-1.5 flex flex-col gap-0.5 border-t border-border pt-[10px]">
          <button
            type="button"
            onClick={() => setUsedOpenPersist(!usedOpen)}
            className="flex w-full cursor-pointer items-center gap-1.5 pb-1 text-left"
            aria-expanded={usedOpen}
          >
            <ChevronDown
              className={`h-[14px] w-[14px] shrink-0 text-muted transition-transform ${
                usedOpen ? "" : "-rotate-90"
              }`}
              aria-hidden
            />
            <span className="font-ui text-[10px] font-semibold uppercase tracking-[1.4px] text-muted">
              Used · {used.length}
            </span>
          </button>
          {usedOpen
            ? used.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpenUsed(p.id)}
                  className={`flex w-full cursor-pointer items-start gap-2.5 rounded-lg py-[7px] text-left transition-colors duration-[1200ms] ${
                    highlightId === p.id
                      ? "bg-accent-soft px-2 -mx-2"
                      : "bg-transparent"
                  }`}
                >
                  <Check
                    className="mt-0.5 h-[13px] w-[13px] shrink-0 text-accent-link"
                    aria-hidden
                  />
                  <PromptText
                    prompt={p}
                    className="min-w-0 flex-1 text-[13px] leading-[1.45] text-muted"
                    onTagClick={
                      p.refId
                        ? () =>
                            p.bucket === "area"
                              ? toggleArea(p.refId!)
                              : toggleValue(p.refId!)
                        : undefined
                    }
                  />
                </button>
              ))
            : null}
        </div>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------------- the editor */

type FocusRequest = { node: number; pos: number; n: number };

type RaiseInlineActions = {
  onUse: (f: LiveFinding) => void;
  onAnother: (f: LiveFinding) => void;
  onKeep: (f: LiveFinding) => void;
  onLineLevel: (id: string, level: RaiseLevel) => void;
  busyId: string | null;
};

function PromptLabelRow({
  wide,
  text,
  collapsed,
  words,
  fresh,
  onToggle,
  onRemove,
  registerEl,
}: {
  wide: boolean;
  text: string;
  collapsed: boolean;
  words: number;
  fresh: boolean;
  onToggle: () => void;
  onRemove: () => void;
  registerEl: (el: HTMLElement | null) => void;
}) {
  const Chevron = collapsed ? ChevronRight : ChevronDown;
  const count = collapsed ? (
    <span className="shrink-0 whitespace-nowrap text-xs text-muted">
      {words} {words === 1 ? "word" : "words"}
    </span>
  ) : null;
  const remove = (
    <button
      type="button"
      onClick={onRemove}
      aria-label="Remove prompt label"
      className={`inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted transition-opacity hover:text-foreground focus:opacity-100 ${
        wide && !fresh ? "opacity-0 group-hover:opacity-100" : "opacity-100"
      }`}
    >
      <X className="h-[13px] w-[13px]" aria-hidden />
    </button>
  );

  if (!wide) {
    return (
      <div ref={registerEl} className="flex items-start gap-1.5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          className="flex min-w-0 flex-1 cursor-pointer items-start gap-1.5 text-left"
        >
          <Chevron
            className="mt-px h-3.5 w-3.5 shrink-0 text-muted"
            strokeWidth={1.8}
            aria-hidden
          />
          <span className="font-ui text-xs font-semibold leading-[1.4] tracking-[0.2px] text-accent-link">
            {text}
          </span>
        </button>
        <span className="flex shrink-0 items-center gap-1.5">
          {count}
          {remove}
        </span>
      </div>
    );
  }

  return (
    <div
      ref={registerEl}
      className="group flex items-center gap-1.5"
      style={{ margin: "6px 0 -6px" }}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        title={text}
        className="flex min-w-0 shrink cursor-pointer items-center gap-1.5 text-left"
      >
        <Chevron
          className="h-3.5 w-3.5 shrink-0 text-muted"
          strokeWidth={1.8}
          aria-hidden
        />
        <span className="truncate font-ui text-xs font-semibold tracking-[0.2px] text-accent-link">
          {text}
        </span>
      </button>
      <span
        aria-hidden
        className="block h-px min-w-[16px] flex-1 bg-border"
      />
      {count}
      {remove}
    </div>
  );
}

/** Desktop quick actions after each Raise `ins` — ✓ / ✕ on every finding; Another only when active. */
function RaiseInlineQuickActions({
  busy,
  level,
  showAnother,
  onUse,
  onCycleLevel,
  onAnother,
  onKeep,
}: {
  busy: boolean;
  level: RaiseLevel;
  showAnother: boolean;
  onUse: () => void;
  onCycleLevel: () => void;
  onAnother: () => void;
  onKeep: () => void;
}) {
  return (
    <span
      role="group"
      aria-label="Suggestion actions"
      className="ml-1 inline-flex translate-y-px items-center gap-[3px] whitespace-nowrap align-middle font-ui"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={onUse}
        disabled={busy}
        aria-label="Use"
        className={`${BTN_PRIMARY} h-5 w-5 shrink-0 !gap-0 !px-0`}
      >
        <Check className="h-[11px] w-[11px]" aria-hidden strokeWidth={2.4} />
      </button>
      <button
        type="button"
        onClick={onKeep}
        aria-label="Keep mine"
        className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-muted transition-colors hover:text-foreground"
      >
        <X className="h-[11px] w-[11px]" aria-hidden strokeWidth={2.2} />
      </button>
      <button
        type="button"
        onClick={onCycleLevel}
        aria-label={`Level: ${RAISE_LEVEL_NAME[level]}. Change level`}
        className="inline-flex h-5 shrink-0 cursor-pointer items-center gap-0.5 rounded-full border border-border bg-card pl-px pr-1.5"
      >
        <SunFace level={level} size={16} />
        <span className="text-[11px] font-semibold leading-none text-foreground">
          {RAISE_LEVEL_NAME[level]}
        </span>
      </button>
      {showAnother ? (
        <button
          type="button"
          onClick={onAnother}
          disabled={busy}
          className={`${BTN_OUTLINE} h-5 gap-1 !px-2 text-[11px] font-semibold`}
        >
          <Sparkles
            className={`h-2.5 w-2.5 ${busy ? "animate-pulse" : ""}`}
            aria-hidden
          />
          Another
        </button>
      ) : null}
    </span>
  );
}

/** Faint mist underline on a sentence that has already been raised. */
const RAISED_UNDERLINE: CSSProperties = {
  textDecorationLine: "underline",
  textDecorationColor: "color-mix(in srgb, var(--accent-button) 55%, transparent)",
  textDecorationThickness: "2.5px",
  textUnderlineOffset: "0.18em",
};

/** Mirror layer: transparent glyphs, mist underline on locked sentences. */
function RaisedTextMirror({
  text,
  raiseLocks,
}: {
  text: string;
  raiseLocks: readonly string[];
}) {
  const locks = lockedSentenceRanges(text, raiseLocks);
  if (locks.length === 0) {
    return (
      <>
        {text}
        {"\u200b"}
        {"\n"}
      </>
    );
  }
  const pieces: ReactNode[] = [];
  let cursor = 0;
  for (const r of locks) {
    if (r.start > cursor) {
      pieces.push(
        <span key={`p-${cursor}`}>{text.slice(cursor, r.start)}</span>,
      );
    }
    pieces.push(
      <span key={`r-${r.start}`} style={RAISED_UNDERLINE}>
        {text.slice(r.start, r.end)}
      </span>,
    );
    cursor = r.end;
  }
  if (cursor < text.length) {
    pieces.push(<span key={`p-${cursor}`}>{text.slice(cursor)}</span>);
  }
  return (
    <>
      {pieces}
      {"\u200b"}
      {"\n"}
    </>
  );
}

/** Plain draft chunks with optional raised underlines (raise-mode leftovers). */
function textWithRaiseUnderlines(
  text: string,
  from: number,
  to: number,
  raiseLocks: readonly string[],
  keyPrefix: string,
): ReactNode[] {
  const slice = text.slice(from, to);
  if (!slice) return [];
  const locks = lockedSentenceRanges(slice, raiseLocks);
  if (locks.length === 0) {
    return [<span key={`${keyPrefix}-${from}`}>{slice}</span>];
  }
  const pieces: ReactNode[] = [];
  let cursor = 0;
  for (const r of locks) {
    if (r.start > cursor) {
      pieces.push(
        <span key={`${keyPrefix}-p-${from + cursor}`}>
          {slice.slice(cursor, r.start)}
        </span>,
      );
    }
    pieces.push(
      <span
        key={`${keyPrefix}-r-${from + r.start}`}
        style={RAISED_UNDERLINE}
      >
        {slice.slice(r.start, r.end)}
      </span>,
    );
    cursor = r.end;
  }
  if (cursor < slice.length) {
    pieces.push(
      <span key={`${keyPrefix}-p-${from + cursor}`}>{slice.slice(cursor)}</span>,
    );
  }
  return pieces;
}

function StoryEditor({
  wide,
  nodes,
  findings,
  raiseLocks,
  activeId,
  raiseActions,
  focusRequest,
  freshPromptId,
  onChangeText,
  onCaret,
  onPickFinding,
  onRemoveBreak,
  onToggleLabel,
  onRemoveLabel,
  registerSpan,
  registerLabel,
}: {
  wide: boolean;
  nodes: StoryDraftNode[];
  findings: LiveFinding[];
  raiseLocks: readonly string[];
  activeId: string | null;
  raiseActions: RaiseInlineActions;
  focusRequest: FocusRequest | null;
  freshPromptId: string | null;
  onChangeText: (node: number, value: string) => void;
  onCaret: (node: number, pos: number) => void;
  onPickFinding: (id: string | null) => void;
  onRemoveBreak: (node: number) => void;
  onToggleLabel: (node: number) => void;
  onRemoveLabel: (node: number) => void;
  registerSpan: (id: string, el: HTMLElement | null) => void;
  registerLabel: (promptId: string, el: HTMLElement | null) => void;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const areaRefs = useRef<(HTMLTextAreaElement | null)[]>([]);

  const textStyle: CSSProperties = {
    ...SERIF_TEXT,
    fontSize: wide ? 18 : 16,
    lineHeight: wide ? 1.75 : 1.7,
  };

  useEffect(() => {
    if (!focusRequest) return;
    const ta = areaRefs.current[focusRequest.node];
    if (!ta) return;
    ta.focus();
    const p = Math.min(focusRequest.pos, ta.value.length);
    ta.setSelectionRange(p, p);
  }, [focusRequest]);

  const pickAtCaret = (node: number, ta: HTMLTextAreaElement) => {
    onCaret(node, ta.selectionStart);
    if (ta.selectionStart !== ta.selectionEnd) return;
    const pos = ta.selectionStart;
    const hit = findings.find(
      (f) => f.node === node && pos >= f.start && pos <= f.end,
    );
    onPickFinding(hit ? hit.id : null);
  };

  const textCount = nodes.filter((n) => n.kind === "text").length;
  const hasLabel = nodes.some((n) => n.kind === "label");

  return (
    <div ref={wrapRef} className="relative flex flex-col gap-[18px]">
      {nodes.map((n, i) => {
        if (n.kind === "label") {
          return (
            <PromptLabelRow
              key={`label-${n.promptId}-${i}`}
              wide={wide}
              text={n.text}
              collapsed={n.collapsed}
              words={wordsOwnedByLabel(nodes, i)}
              fresh={freshPromptId === n.promptId}
              onToggle={() => onToggleLabel(i)}
              onRemove={() => onRemoveLabel(i)}
              registerEl={(el) => registerLabel(n.promptId, el)}
            />
          );
        }
        if (n.kind === "break") {
          return (
            <div
              key={`break-${i}`}
              className="group flex items-center gap-3"
              role="separator"
            >
              <Rule />
              <span aria-hidden className="text-sm text-accent">
                ✦
              </span>
              <Rule />
              <button
                type="button"
                onClick={() => onRemoveBreak(i)}
                aria-label="Remove section break"
                className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-muted opacity-0 transition-opacity hover:text-foreground focus:opacity-100 group-hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          );
        }

        if (isTextHiddenByCollapse(nodes, i)) return null;

        const text = n.text;
        const prev = nodes[i - 1];
        let placeholder: string | undefined;
        let ariaLabel = i === 0 ? "Your life vision" : "Story section";
        if (prev?.kind === "label") {
          placeholder =
            prev.promptId === STORY_OPENER_PROMPT_ID
              ? STORY_OPENER_PLACEHOLDER
              : STORY_ANSWER_PLACEHOLDER;
          ariaLabel = `Your answer: ${prev.text}`;
        } else if (textCount === 1 && !hasLabel) {
          placeholder = STORY_OPENER_PLACEHOLDER;
        }

        const nodeFindings = findings
          .filter((f) => f.node === i)
          .sort((a, b) => a.start - b.start);

        // Raise mode: tracked-changes preview (del/ins). Draft stays original.
        if (nodeFindings.length > 0) {
          const pieces: ReactNode[] = [];
          let cursor = 0;
          for (const f of nodeFindings) {
            if (f.start > cursor) {
              pieces.push(
                ...textWithRaiseUnderlines(
                  text,
                  cursor,
                  f.start,
                  raiseLocks,
                  `t-${i}`,
                ),
              );
            }
            const active = f.id === activeId;
            const original = text.slice(f.start, f.end);
            pieces.push(
              <span
                key={f.id}
                ref={(el) => registerSpan(f.id, el)}
                className="inline"
              >
                <button
                  type="button"
                  onClick={() => onPickFinding(f.id)}
                  className="cursor-pointer border-0 bg-transparent p-0 font-inherit text-inherit select-none"
                  aria-current={active ? "true" : undefined}
                  aria-label={`Suggestion: ${original.trim() || "phrase"}`}
                >
                  <del className="text-muted no-underline [text-decoration-line:line-through] [text-decoration-color:var(--muted)] [text-decoration-thickness:1px]">
                    {original}
                  </del>
                  {suggestionAt(f, f.level) !== "" ? (
                    <>
                      {" "}
                      <ins
                        className={`rounded-[3px] px-0.5 text-foreground no-underline ${
                          raiseActions.busyId === f.id ? "opacity-50" : ""
                        }`}
                        style={{
                          backgroundColor:
                            "color-mix(in srgb, var(--accent) 18%, transparent)",
                          boxShadow: active
                            ? "inset 0 -2px 0 var(--accent)"
                            : "inset 0 -1.5px 0 color-mix(in srgb, var(--accent) 55%, transparent)",
                        }}
                      >
                        {suggestionAt(f, f.level)}
                      </ins>
                    </>
                  ) : null}
                </button>
                {wide ? (
                  <RaiseInlineQuickActions
                    busy={raiseActions.busyId === f.id}
                    level={f.level}
                    showAnother={active}
                    onUse={() => raiseActions.onUse(f)}
                    onCycleLevel={() =>
                      raiseActions.onLineLevel(f.id, nextRaiseLevel(f.level))
                    }
                    onAnother={() => raiseActions.onAnother(f)}
                    onKeep={() => raiseActions.onKeep(f)}
                  />
                ) : null}
              </span>,
            );
            cursor = f.end;
          }
          if (cursor < text.length) {
            pieces.push(
              ...textWithRaiseUnderlines(
                text,
                cursor,
                text.length,
                raiseLocks,
                `t-${i}`,
              ),
            );
          }

          return (
            <div
              key={`text-${i}`}
              className="whitespace-pre-wrap font-display text-foreground [overflow-wrap:anywhere]"
              style={textStyle}
              aria-label={ariaLabel}
            >
              {pieces}
            </div>
          );
        }

        return (
          <div key={`text-${i}`} className="grid">
            <div
              aria-hidden
              className="pointer-events-none col-start-1 row-start-1 whitespace-pre-wrap font-display text-transparent [overflow-wrap:anywhere]"
              style={textStyle}
            >
              <RaisedTextMirror text={text} raiseLocks={raiseLocks} />
            </div>
            <textarea
              ref={(el) => {
                areaRefs.current[i] = el;
              }}
              value={text}
              onChange={(e) => {
                onChangeText(i, e.target.value);
                onCaret(i, e.target.selectionStart);
              }}
              onClick={(e) => pickAtCaret(i, e.currentTarget)}
              onKeyUp={(e) => onCaret(i, e.currentTarget.selectionStart)}
              onSelect={(e) => onCaret(i, e.currentTarget.selectionStart)}
              placeholder={placeholder}
              aria-label={ariaLabel}
              spellCheck
              className="col-start-1 row-start-1 h-full w-full resize-none overflow-hidden whitespace-pre-wrap border-0 bg-transparent p-0 font-display text-foreground outline-none placeholder:italic placeholder:text-muted [overflow-wrap:anywhere]"
              style={textStyle}
            />
          </div>
        );
      })}
    </div>
  );
}

/* --------------------------------------------- third-person sections (B) */

function GrowTextarea({
  value,
  onChange,
  wide,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  wide: boolean;
  ariaLabel?: string;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value, wide]);
  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={ariaLabel ?? "Your story, in the third person"}
      className="w-full resize-none overflow-hidden whitespace-pre-wrap border-0 bg-transparent p-0 font-display text-foreground outline-none [overflow-wrap:anywhere]"
      style={{
        ...SERIF_TEXT,
        fontSize: wide ? 18 : 16,
        lineHeight: wide ? 1.75 : 1.7,
      }}
    />
  );
}

function formatPreparedAt(iso: string | undefined): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  } catch {
    return "";
  }
}

function NarrationOutOfDateBanner({
  changedCount,
  busyLabel,
  onUpdate,
  wide,
}: {
  changedCount: number;
  /** Null when idle; "Checking…" / "Preparing…" while busy. */
  busyLabel: string | null;
  onUpdate: () => void;
  wide: boolean;
}) {
  const n = changedCount;
  const label = `Update ${n} section${n === 1 ? "" : "s"}`;
  const busy = Boolean(busyLabel);
  return (
    <div
      className={`flex gap-3 rounded-xl border border-accent/25 bg-accent-soft/40 px-3.5 py-3 ${
        wide ? "items-center" : "flex-col"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Clock
          className="mt-0.5 h-4 w-4 shrink-0 text-accent-link"
          aria-hidden
        />
        <div className="min-w-0 flex flex-col gap-0.5">
          <p className="text-sm font-semibold text-foreground">
            Your draft has changed since this was prepared
          </p>
          <p className="text-[13px] text-foreground/80">
            Update just those sections, or keep this version as it is.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onUpdate}
        disabled={busy}
        className={`${BTN_PRIMARY} h-[34px] shrink-0 px-4 text-[13px] ${
          wide ? "" : "w-full"
        }`}
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        ) : (
          <Wand2 className="h-3.5 w-3.5" aria-hidden />
        )}
        {busy ? busyLabel : label}
      </button>
    </div>
  );
}

function NarrationSectionEditor({
  section,
  promptLabel,
  outOfDate,
  highlighted,
  wide,
  composing,
  onChange,
  onUpdateSection,
  sectionRef,
}: {
  section: StoryVersionSection;
  /** Draft prompt question (or short heading fallback) shown above the text. */
  promptLabel: string;
  outOfDate: boolean;
  highlighted: boolean;
  wide: boolean;
  composing: boolean;
  onChange: (text: string) => void;
  onUpdateSection: () => void;
  sectionRef?: (el: HTMLDivElement | null) => void;
}) {
  const label = promptLabel.trim();
  return (
    <div
      ref={sectionRef}
      className={`flex flex-col gap-1.5 rounded-md transition-[background-color] duration-[1200ms] ${
        outOfDate ? "pl-4" : ""
      } ${highlighted ? "bg-accent-soft/50" : "bg-transparent"}`}
      style={
        outOfDate
          ? { boxShadow: "inset 2px 0 0 var(--accent)" }
          : undefined
      }
    >
      {label ? (
        wide ? (
          <div
            className="flex items-center gap-1.5"
            style={{ margin: "0 0 -2px" }}
          >
            <span
              className="min-w-0 truncate font-ui text-xs font-semibold tracking-[0.2px] text-accent-link"
              title={label}
            >
              {label}
            </span>
            <span
              aria-hidden
              className="block h-px min-w-[16px] flex-1 bg-border"
            />
          </div>
        ) : (
          <span className="font-ui text-xs font-semibold leading-[1.4] tracking-[0.2px] text-accent-link">
            {label}
          </span>
        )
      ) : null}
      {outOfDate ? (
        <div className="flex items-center gap-2.5 font-ui">
          <span className="text-[10px] font-semibold uppercase tracking-[1.3px] text-accent-link">
            {wide ? "Changed in your draft" : "Changed"}
          </span>
          <button
            type="button"
            disabled={composing}
            onClick={onUpdateSection}
            className="cursor-pointer text-xs font-semibold text-accent-link underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {wide ? "Update this section" : "Update"}
          </button>
        </div>
      ) : null}
      <GrowTextarea
        wide={wide}
        value={section.text}
        onChange={onChange}
        ariaLabel={
          label
            ? `Narration section: ${label}`
            : section.heading
              ? `Narration section: ${section.heading}`
              : "Narration section"
        }
      />
    </div>
  );
}

function formatInputDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

/** One Input block — a user message, editable on its own, with its date. */
function InputBlockEditor({
  block,
  wide,
  onChange,
  onDelete,
}: {
  block: StoryInputBlock;
  wide: boolean;
  onChange: (text: string) => void;
  onDelete: () => void;
}) {
  const when = formatInputDate(block.createdAt);
  return (
    <div className="flex flex-col gap-1.5 border-b border-border pb-5 last:border-b-0 last:pb-0">
      <div className="flex items-center justify-between gap-3">
        <span className="font-ui text-xs font-semibold tracking-[0.2px] text-accent-link">
          {block.fromDraft ? "Your earlier draft" : when}
        </span>
        <button
          type="button"
          aria-label="Delete this note"
          onClick={() => {
            if (
              block.text.trim() &&
              !window.confirm("Delete this from your input?")
            ) {
              return;
            }
            onDelete();
          }}
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-background hover:text-danger"
        >
          <Trash2 className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <div
        onBlur={(e) => {
          // An emptied block is just removed.
          if (e.target instanceof HTMLTextAreaElement && !e.target.value.trim()) {
            onDelete();
          }
        }}
      >
        <GrowTextarea
          wide={wide}
          value={block.text}
          onChange={onChange}
          ariaLabel={`Your input${when ? `, ${when}` : ""}`}
        />
      </div>
    </div>
  );
}

/** Narration is behind Input: prepared from an older version of what you said. */
function NarrationInputChangedBanner({
  editedByHand,
  busyLabel,
  onPrepare,
  wide,
}: {
  editedByHand: boolean;
  busyLabel: string | null;
  onPrepare: () => void;
  wide: boolean;
}) {
  const busy = Boolean(busyLabel);
  return (
    <div
      className={`flex gap-3 rounded-xl border border-accent/25 bg-accent-soft/40 px-3.5 py-3 ${
        wide ? "items-center" : "flex-col"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Clock
          className="mt-0.5 h-4 w-4 shrink-0 text-accent-link"
          aria-hidden
        />
        <div className="min-w-0 flex flex-col gap-0.5">
          <p className="text-sm font-semibold text-foreground">
            Your input has changed since this was prepared
          </p>
          <p className="text-[13px] text-foreground/80">
            {editedByHand
              ? "You’ve edited this narration by hand — preparing again will replace those edits."
              : "Prepare again to bring it up to date, or keep this version as it is."}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onPrepare}
        disabled={busy}
        className={`${BTN_PRIMARY} h-[34px] shrink-0 px-4 text-[13px] ${
          wide ? "" : "w-full"
        }`}
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        ) : (
          <Wand2 className="h-3.5 w-3.5" aria-hidden />
        )}
        {busy ? busyLabel : "Prepare again"}
      </button>
    </div>
  );
}

type StoryViewTab = "draft" | "narration";

const STORY_TAB_TRACK =
  "border-0 bg-border p-[3px] rounded-full";
const STORY_TAB_SELECTED =
  "bg-card text-foreground shadow-[0_1px_3px_rgba(15,27,45,0.14)] py-[7px] px-3.5 text-[12px] font-semibold sm:text-[13px]";
const STORY_TAB_IDLE =
  "text-foreground/80 py-[7px] px-3.5 text-[12px] font-semibold sm:text-[13px] hover:text-foreground";

/* ------------------------------------------------------------ main view */

export function ManifestoStoryView() {
  const wide = useMinWidth(768);
  const navigate = useNavigate();
  const firstName = useSessionFirstName();
  const dict = useWhisperDictation();
  const { ready: cloudReady, revision } = useIdeateCloud();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    ensureManifestoStoryReminderPoller();
  }, []);

  const [store, setStore] = useState<ManifestoStoryStoreV1>(() =>
    loadManifestoStoryStore(),
  );
  const storeRef = useRef(store);
  storeRef.current = store;
  const dirtyRef = useRef(false);

  const reloadStore = useCallback(() => {
    if (dirtyRef.current) return;
    const next = loadManifestoStoryStore();
    storeRef.current = next;
    setStore(next);
  }, []);

  useEffect(() => {
    window.addEventListener("focus", reloadStore);
    return () => window.removeEventListener("focus", reloadStore);
  }, [reloadStore]);

  // Re-read after cloud pull / other ideate writers (HMR loses in-memory only).
  useEffect(() => {
    if (!cloudReady) return;
    reloadStore();
  }, [cloudReady, revision, reloadStore]);

  const [areas] = useState(() =>
    loadPlanDreamsStore().dreams.map((d) => ({ id: d.id, title: d.title })),
  );
  const [values] = useState(() =>
    loadIdeateValuesStore().values.map((v) => ({ id: v.id, text: v.text })),
  );

  /** Fresh dream/vision meta for Raise (life-area prompts). */
  const raiseLifeAreas = (): RaiseLifeAreaMeta[] =>
    loadPlanDreamsStore().dreams.map((d) => ({
      id: d.id,
      title: d.title,
      dream: (d.dreamText || d.firstThought || "").trim(),
      vision: (d.visionText || "").trim(),
    }));

  const raiseValuesContext = () => {
    const list = loadIdeateValuesStore().values;
    const values = list.map((v) => v.text.trim()).filter(Boolean);
    const valuesById: Record<string, string> = {};
    for (const v of list) {
      if (v.text.trim()) valuesById[v.id] = v.text.trim();
    }
    return { values, valuesById };
  };

  const [started, setStarted] = useState(false);
  const [storyPronouns, setStoryPronouns] = useState<AccountPronouns | null>(
    () => readStorySetupPronouns() ?? "by_name",
  );
  const [showGuides, setShowGuides] = useState(false);
  const [promptsSheet, setPromptsSheet] = useState(false);
  const [filter, setFilter] = useState<StoryPromptFilter>({ kind: "all" });
  const [recentUsed, setRecentUsed] = useState<string[]>([]);
  const [mobileSkip, setMobileSkip] = useState(0);
  const [mobileFade, setMobileFade] = useState(false);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [freshPromptId, setFreshPromptId] = useState<string | null>(null);
  const caretRef = useRef<{ node: number; pos: number } | null>(null);
  const labelEls = useRef(new Map<string, HTMLElement>());

  const [raise, setRaise] = useState<{
    ambition: number;
    findings: LiveFinding[];
  } | null>(null);
  const [raiseLevel, setRaiseLevel] = useState<RaiseLevel>("ambitious");
  useEffect(() => {
    let cancelled = false;
    void fetchUserSettings()
      .then(({ settings }) => {
        if (!cancelled) setRaiseLevel(settings.account.raiseLevel);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const changeRaiseLevel = (level: RaiseLevel) => {
    setRaiseLevel(level);
    setRaise((r) =>
      r
        ? {
            ...r,
            findings: r.findings.map((f) =>
              f.status === "open" ? { ...f, level } : f,
            ),
          }
        : r,
    );
    setPrepareGate((g) =>
      g
        ? {
            ...g,
            findings: g.findings.map((f) =>
              prepareDecisions[f.id] ? f : { ...f, level },
            ),
          }
        : g,
    );
    void patchUserSettings({ account: { raiseLevel: level } }).catch(() => {});
  };
  const setFindingLevel = (id: string, level: RaiseLevel) => {
    setRaise((r) =>
      r
        ? {
            ...r,
            findings: r.findings.map((f) =>
              f.id === id && f.status === "open" ? { ...f, level } : f,
            ),
          }
        : r,
    );
    setPrepareGate((g) =>
      g
        ? {
            ...g,
            findings: g.findings.map((f) =>
              f.id === id && !prepareDecisions[f.id] ? { ...f, level } : f,
            ),
          }
        : g,
    );
  };
  const [raising, setRaising] = useState(false);
  const [raiseError, setRaiseError] = useState<string | null>(null);
  const [raiseSheet, setRaiseSheet] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [anotherBusyId, setAnotherBusyId] = useState<string | null>(null);
  const spanRefs = useRef(new Map<string, HTMLElement>());
  const writingCardRef = useRef<HTMLDivElement | null>(null);

  const [composePhase, setComposePhase] = useState<
    "idle" | "checking" | "preparing"
  >("idle");
  const composing = composePhase !== "idle";
  const composeBusyLabel =
    composePhase === "checking"
      ? "Checking…"
      : composePhase === "preparing"
        ? "Preparing…"
        : null;
  const [prepareGate, setPrepareGate] = useState<{
    ambition: number;
    findings: LiveFinding[];
    onlyKeys: string[] | null;
  } | null>(null);
  const [prepareDecisions, setPrepareDecisions] = useState<
    Record<string, PrepareCheckDecision>
  >({});
  const [prepareAnotherBusyId, setPrepareAnotherBusyId] = useState<
    string | null
  >(null);
  const [narrationCardState, setNarrationCardState] =
    useState<NarrationCardState>(1);
  const [composeError, setComposeError] = useState<string | null>(null);
  const [highlightKeys, setHighlightKeys] = useState<string[]>([]);
  const [startAgainOpen, setStartAgainOpen] = useState(false);
  const [startAgainBusy, setStartAgainBusy] = useState(false);
  const startAgainBusyRef = useRef(false);
  const sectionEls = useRef(new Map<string, HTMLElement>());

  /* ----- by topic (consciously-story-by-topic) */
  const [openTopic, setOpenTopic] = useState<StoryTopicId | null>(null);
  /** Story chat opened from Add / Add more / Add to your story. */
  const [addChat, setAddChat] = useState<{ topicId: StoryTopicId | null } | null>(
    null,
  );
  const [prepareOpen, setPrepareOpen] = useState(false);
  const [prepareLines, setPrepareLines] = useState<ReturnType<typeof newStoryLines>>(
    [],
  );
  const [prepareError, setPrepareError] = useState<string | null>(null);
  const [voiceSheetOpen, setVoiceSheetOpen] = useState(false);
  const filingRef = useRef(new Set<Promise<void>>());
  const narrateRailRef = useRef<HTMLDivElement | null>(null);
  const { playItem, playingS3Key, seekTo } = useLibraryPlayer();
  const pendingSeekRef = useRef<{
    s3Key: string;
    version: StoryVersion;
    promptId: string | null;
    item: Awaited<ReturnType<typeof listLibraryMeditations>>[number];
  } | null>(null);

  /* ----- store + autosave */

  const update = useCallback(
    (fn: (s: ManifestoStoryStoreV1) => ManifestoStoryStoreV1) => {
      const prev = storeRef.current;
      let next = fn(prev);
      if (next.draft !== prev.draft) {
        // Done prompts are derived from the labels in the draft.
        next = { ...next, promptsDone: promptsDoneFromDraft(next.draft) };
      }
      next = { ...next, updatedAt: new Date().toISOString() };
      storeRef.current = next;
      dirtyRef.current = true;
      setStore(next);
      // Survive HMR / reload immediately; cloud PUT stays debounced below.
      saveManifestoStoryStoreLocal(next);
    },
    [],
  );

  useEffect(() => {
    if (!dirtyRef.current) return;
    const t = window.setTimeout(() => {
      if (!dirtyRef.current) return;
      dirtyRef.current = false;
      // Touches cloud schedule (signed-in) / rewrites LS with final stamp.
      saveManifestoStoryStore(storeRef.current);
    }, AUTOSAVE_MS);
    return () => window.clearTimeout(t);
  }, [store]);

  useEffect(
    () => () => {
      if (dirtyRef.current) {
        dirtyRef.current = false;
        saveManifestoStoryStore(storeRef.current);
      }
    },
    [],
  );

  // Shared guest: edits stay on screen only. Remember the story as opened and
  // put it back when this screen closes (consciously-guest-create-flows).
  // Declared after the autosave cleanup above so it runs last on unmount.
  const guestEditInitRef = useRef(false);
  if (!guestEditInitRef.current) {
    guestEditInitRef.current = true;
    beginGuestStoryEditSession();
  }
  useEffect(() => () => endGuestStoryEditSession(), []);

  // After sign-up from "Make your own story": the guest's answers / text arrive
  // as Input in the new account's story (nothing is prepared automatically).
  const guestStoryAppliedRef = useRef(false);
  const guestStoryStopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => guestStoryStopRef.current?.(), []);
  useEffect(() => {
    if (!cloudReady || guestStoryAppliedRef.current) return;
    if (isSharedGuestSession()) return;
    const draft = peekGuestCreateDraftFor(["story"]);
    if (!draft) return;
    guestStoryAppliedRef.current = true;
    const inputs = Array.isArray(draft.payload.inputs)
      ? (draft.payload.inputs as GuestStoryDraftInput[])
      : [];
    if (inputs.length > 0) {
      update((s) => applyGuestStoryDraftInputs(s, inputs));
      dirtyRef.current = true;
      // Input is read by topic: file the carried-over words too.
      void fileBlocksIntoTopicNotes({
        blocks: inputs.map((i) => ({
          id: i.id,
          text: i.text,
          createdAt: i.createdAt || new Date().toISOString(),
          fromMessageId: i.id,
        })),
        hintTopicId: null,
        source: "typed",
      }).then((notes) => {
        if (notes.length > 0) {
          update((s) => ({ ...s, topicNotes: [...s.topicNotes, ...notes] }));
        }
      });
    }
    guestStoryStopRef.current = clearGuestCreateDraftSoon(["story"]);
  }, [cloudReady, update]);

  // A brand-new, truly empty draft opens with the "Start here" label.
  useEffect(() => {
    const s = storeRef.current;
    if (s.draft === "" && !s.activeVersionId && s.versions.length === 0) {
      update((x) => ({
        ...x,
        draft: serializeStoryDraft([
          {
            kind: "label",
            promptId: STORY_OPENER_PROMPT.id,
            text: STORY_OPENER_PROMPT.text,
            collapsed: false,
          },
          emptyText(),
        ]),
      }));
    }
  }, [update]);

  /* ----- derived */

  const activeVersion =
    store.versions.find((v) => v.id === store.activeVersionId) ??
    store.versions[0] ??
    null;
  const hasVersions = store.versions.length > 0;
  const urlTab = searchParams.get("tab");
  // "draft" is the Input tab (id kept so existing ?tab links keep working).
  const storyTab: StoryViewTab = urlTab === "narration" ? "narration" : "draft";
  const setStoryTab = useCallback(
    (tab: StoryViewTab) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("view");
          if (tab === "narration") next.set("tab", "narration");
          else next.delete("tab");
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
  const nodes = useMemo(() => nodesFromDraft(store.draft), [store.draft]);
  const doneIds = useMemo(() => promptsDoneFromDraft(store.draft), [store.draft]);
  const draftWords = countWords(draftPlainText(store.draft));
  const drift = useMemo(
    () => storyNarrationDrift(store.draft, activeVersion),
    [store.draft, activeVersion],
  );
  const inputBlocks = storyInputBlocks(store);
  // Input is the topic notes (user's own words, by topic). Was:
  // const inputWords = countWords(inputBlocks.map((b) => b.text).join(" "));
  // const hasInput = inputBlocks.some((b) => b.text.trim().length > 0);
  const inputWords = topicWordCount(store.topicNotes);
  const hasInput = store.topicNotes.some((n) => n.text.trim().length > 0);
  const topicsCovered = topicsCoveredCount(store.topicNotes);
  const staleTopicIds = useMemo(
    () => staleStoryTopicIds(store, activeVersion),
    [store, activeVersion],
  );
  /** Input changed since the active narration was prepared. */
  // Was: const inputStale = storyInputChangedSincePrepared(store, activeVersion);
  const inputStale = staleTopicIds.length > 0;
  const narrationEditedByHand = activeVersion
    ? versionSections(activeVersion).some((sec) => sec.editedByUser)
    : false;
  const meterWords =
    storyTab === "narration" && activeVersion
      ? activeVersion.wordCount
      : inputWords;
  const empty = draftIsEmpty(store.draft);
  /** Empty (or Keep adding) → chat intake; existing draft/versions → editor. */
  const showChatIntake =
    !hasVersions &&
    !started &&
    (empty || Boolean(store.chatIntake?.keepAdding));
  const canStartAgain = storyExistsForStartAgain(store);

  const confirmStartAgain = useCallback(async () => {
    if (startAgainBusyRef.current) return;
    startAgainBusyRef.current = true;
    setStartAgainBusy(true);
    const prev = storeRef.current;
    try {
      await renamePriorStoryAudioInLibrary(prev, firstName);
    } catch {
      /* clear still proceeds */
    }
    const next = emptyManifestoStoryStore();
    dirtyRef.current = false;
    storeRef.current = next;
    saveManifestoStoryStore(next);
    setStore(next);
    setStarted(false);
    setRaise(null);
    setRaiseError(null);
    setPrepareGate(null);
    setPrepareDecisions({});
    setComposeError(null);
    setHighlightKeys([]);
    setFocusRequest(null);
    setComposePhase("idle");
    setNarrationCardState(1);
    setStoryTab("draft");
    setStartAgainOpen(false);
    startAgainBusyRef.current = false;
    setStartAgainBusy(false);
    pushAppToast("Story cleared. Your old audio is in your Library.", {
      action: {
        label: "View",
        onClick: () => navigate("/meditate/library/creations"),
      },
    });
  }, [firstName, navigate, setStoryTab]);

  const promptLibrary = useMemo(
    () =>
      buildStoryPromptLibrary({
        includeLifeAreas: store.includeLifeAreas,
        includeValues: store.includeValues,
        areas,
        values,
      }),
    [store.includeLifeAreas, store.includeValues, areas, values],
  );

  const unusedPrompts = useMemo(
    () =>
      orderUnusedStoryPrompts({
        library: promptLibrary,
        usedIds: doneIds,
        filter,
        areas,
        values,
        includeLifeAreas: store.includeLifeAreas,
        includeValues: store.includeValues,
      }),
    [
      promptLibrary,
      doneIds,
      filter,
      areas,
      values,
      store.includeLifeAreas,
      store.includeValues,
    ],
  );

  const usedPrompts = useMemo(() => {
    const byId = new Map(promptLibrary.map((p) => [p.id, p]));
    const labelText = new Map<string, string>();
    for (const n of nodes) {
      if (n.kind === "label") labelText.set(n.promptId, n.text);
    }
    const knownUsed = doneIds.filter((id) => byId.has(id));
    const orphans = doneIds.filter((id) => !byId.has(id));
    const order: string[] = [];
    for (const id of recentUsed) {
      if (knownUsed.includes(id) && !order.includes(id)) order.push(id);
    }
    for (const id of [...knownUsed].reverse()) {
      if (!order.includes(id)) order.push(id);
    }
    for (const id of [...orphans].reverse()) {
      if (!order.includes(id)) order.push(id);
    }
    return order.map((id) => {
      const p = byId.get(id);
      if (p) return p;
      const text = labelText.get(id) ?? id;
      return {
        id,
        bucket: "topic" as const,
        template: text,
        text,
      };
    });
  }, [promptLibrary, doneIds, recentUsed, nodes]);

  /** Prompt questions for For narration section headers (draft labels win). */
  const narrationPromptLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of promptLibrary) {
      const t = p.text.trim();
      if (t) map.set(p.id, t);
    }
    for (const n of nodes) {
      if (n.kind !== "label") continue;
      const t = n.text.trim();
      if (t) map.set(n.promptId, t);
    }
    return map;
  }, [nodes, promptLibrary]);

  /** Mobile card: first unused in balanced order, advanced by Skip. */
  const mobilePrompt =
    unusedPrompts.length > 0
      ? unusedPrompts[mobileSkip % unusedPrompts.length]!
      : null;

  /* ----- draft helpers */

  const currentNodes = useCallback(
    () => nodesFromDraft(storeRef.current.draft),
    [],
  );

  const commitNodes = useCallback(
    (next: readonly StoryDraftNode[]): StoryDraftNode[] => {
      const norm = normalizeNodes(next);
      const draft = serializeStoryDraft(norm);
      update((s) => ({ ...s, draft }));
      return norm;
    },
    [update],
  );

  const relocateFindings = useCallback((next: StoryDraftNode[]) => {
    setRaise((r) =>
      r ? { ...r, findings: locateFindings(next, r.findings) } : r,
    );
  }, []);

  /* ----- draft editing */

  const setNodeText = useCallback(
    (index: number, value: string) => {
      const cur = currentNodes();
      const n = cur[index];
      if (!n || n.kind !== "text") return;
      const old = n.text;
      const next = cur.slice();
      next[index] = { kind: "text", text: value };
      const draft = serializeStoryDraft(next);
      update((s) => ({ ...s, draft }));
      setRaise((r) => {
        if (!r) return r;
        const findings = adjustFindings(r.findings, index, old, value);
        if (findings.length === 0) {
          setActiveId(null);
          return null;
        }
        setActiveId((id) =>
          id && findings.some((f) => f.id === id)
            ? id
            : (findings[0]?.id ?? null),
        );
        return { ...r, findings };
      });
    },
    [currentNodes, update],
  );

  const onCaret = useCallback((node: number, pos: number) => {
    caretRef.current = { node, pos };
  }, []);

  const addSectionBreak = () => {
    const cur = currentNodes();
    const caret = caretRef.current;
    let idx =
      caret && cur[caret.node]?.kind === "text" ? caret.node : lastTextIndex(cur);
    if (idx < 0) return;
    const n = cur[idx];
    if (!n || n.kind !== "text") return;
    const pos =
      caret && caret.node === idx
        ? Math.min(caret.pos, n.text.length)
        : n.text.length;
    const head = n.text.slice(0, pos).replace(/\s+$/, "");
    const tail = n.text.slice(pos).replace(/^\s+/, "");
    const next: StoryDraftNode[] = [
      ...cur.slice(0, idx),
      { kind: "text", text: head },
      { kind: "break" },
      { kind: "text", text: tail },
      ...cur.slice(idx + 1),
    ];
    const norm = commitNodes(next);
    relocateFindings(norm);
    idx += 2;
    caretRef.current = { node: idx, pos: 0 };
    setFocusRequest({ node: idx, pos: 0, n: Date.now() });
  };

  const removeBreak = (index: number) => {
    const cur = currentNodes();
    if (cur[index]?.kind !== "break") return;
    const before = cur[index - 1];
    const after = cur[index + 1];
    let next: StoryDraftNode[];
    if (before?.kind === "text" && after?.kind === "text") {
      const merged =
        before.text && after.text
          ? `${before.text}\n\n${after.text}`
          : before.text || after.text;
      next = [
        ...cur.slice(0, index - 1),
        { kind: "text", text: merged },
        ...cur.slice(index + 2),
      ];
    } else {
      next = [...cur.slice(0, index), ...cur.slice(index + 1)];
    }
    const norm = commitNodes(next);
    relocateFindings(norm);
    caretRef.current = null;
  };

  /* ----- prompt labels */

  const toggleLabel = (index: number) => {
    setFreshPromptId(null);
    commitNodes(toggleLabelCollapsed(currentNodes(), index));
  };

  const removeLabel = (index: number) => {
    setFreshPromptId(null);
    const norm = commitNodes(removePromptLabel(currentNodes(), index));
    relocateFindings(norm);
    caretRef.current = null;
  };

  const scrollToLabel = (promptId: string) => {
    window.setTimeout(
      () =>
        labelEls.current
          .get(promptId)
          ?.scrollIntoView({ block: "center", behavior: "smooth" }),
      0,
    );
  };

  const insertPrompt = (p: StoryPrompt) => {
    if (promptsSheet) setPromptsSheet(false);
    const cur = currentNodes();
    if (draftHasPromptLabel(storeRef.current.draft, p.id)) {
      // Already in the draft: expand it and scroll to it.
      const { nodes: expanded } = insertPromptLabel(cur, {
        promptId: p.id,
        text: p.text,
        cursorNodeIndex: null,
        cursorOffset: 0,
      });
      commitNodes(expanded);
      scrollToLabel(p.id);
      return;
    }
    const caret = caretRef.current;
    const inText = caret && cur[caret.node]?.kind === "text";
    const res = insertPromptLabel(cur, {
      promptId: p.id,
      text: p.text,
      cursorNodeIndex: inText ? caret!.node : null,
      cursorOffset: inText ? caret!.pos : 0,
    });
    const norm = commitNodes(res.nodes);
    relocateFindings(norm);
    setRecentUsed((ids) => [p.id, ...ids.filter((id) => id !== p.id)].slice(0, 200));
    setMobileSkip(0);
    const li = norm.findIndex(
      (n) => n.kind === "label" && n.promptId === p.id,
    );
    const focus = li >= 0 ? li + 1 : norm.length - 1;
    caretRef.current = { node: focus, pos: 0 };
    setFreshPromptId(p.id);
    setFocusRequest({ node: focus, pos: 0, n: Date.now() });
  };

  const openUsedPrompt = (promptId: string) => {
    const cur = currentNodes();
    const idx = cur.findIndex(
      (n) => n.kind === "label" && n.promptId === promptId,
    );
    if (idx < 0) return;
    const n = cur[idx]!;
    if (n.kind === "label" && n.collapsed) {
      commitNodes(toggleLabelCollapsed(cur, idx));
    }
    scrollToLabel(promptId);
  };

  const setFilterSafe = (next: StoryPromptFilter) => {
    setFilter(next);
    setMobileSkip(0);
  };

  /* ----- dictation */

  const insertSpoken = (spoken: string) => {
    const cur = currentNodes();
    const caret = caretRef.current;
    const n = caret ? cur[caret.node] : undefined;
    if (caret && n && n.kind === "text") {
      const t = n.text;
      const pos = Math.min(caret.pos, t.length);
      const before = appendSpokenText(t.slice(0, pos), spoken);
      const after = t.slice(pos);
      const merged =
        after && !/^\s/.test(after) ? `${before} ${after}` : `${before}${after}`;
      caretRef.current = { node: caret.node, pos: before.length };
      setNodeText(caret.node, merged);
      return;
    }
    const last = lastTextIndex(cur);
    const lastNode = cur[last];
    if (last >= 0 && lastNode && lastNode.kind === "text") {
      setNodeText(last, appendSpokenText(lastNode.text, spoken));
    }
  };

  const persistStoryPronounsIfNeeded = (value: AccountPronouns | null) => {
    if (!value || readStoryPronounsChosen()) return;
    writeAccountPronounsLocal(value);
    markStoryPronounsChosen();
    void patchUserSettings({ account: { pronouns: value } }).catch(() => {});
  };

  const toggleDictation = async (fromGuidelines = false) => {
    if (dict.busy) return;
    if (dict.recording) {
      const spoken = await dict.stopAndTranscribe();
      if (spoken) insertSpoken(spoken);
      return;
    }
    if (fromGuidelines && !storyPronouns) return;
    if (fromGuidelines) {
      persistStoryPronounsIfNeeded(storyPronouns);
      setStarted(true);
    }
    await dict.start();
  };

  const chooseStoryPronouns = (next: AccountPronouns) => {
    setStoryPronouns(next);
    writeAccountPronounsLocal(next);
    markStoryPronounsChosen();
    void patchUserSettings({ account: { pronouns: next } }).catch(() => {});
  };

  const startWriting = () => {
    if (!storyPronouns && !started) return;
    // Persist the default ("by name") if they start without tapping a chip.
    persistStoryPronounsIfNeeded(storyPronouns);
    setStarted(true);
    setShowGuides(false);
    let cur = currentNodes();
    const li = cur.findIndex(
      (n) => n.kind === "label" && n.promptId === STORY_OPENER_PROMPT_ID,
    );
    let target = -1;
    if (li >= 0 && cur[li + 1]?.kind === "text") {
      target = li + 1;
      const label = cur[li];
      if (label && label.kind === "label" && label.collapsed) {
        cur = commitNodes(toggleLabelCollapsed(cur, li));
      }
    } else {
      target = cur.findIndex((n) => n.kind === "text");
    }
    const t = cur[target];
    if (!t || t.kind !== "text") return;
    caretRef.current = { node: target, pos: t.text.length };
    setFocusRequest({ node: target, pos: t.text.length, n: Date.now() });
  };

  /* ----- raise the ceiling */

  const rememberRaiseLock = (
    nodeText: string,
    start: number,
    end: number,
    accepted: boolean,
  ) => {
    const lock = raiseLockFromAcceptedSpan(nodeText, start, end);
    if (!lock) return;
    update((s) => {
      const raiseLocks = pruneRaiseLocks(s.draft, [...s.raiseLocks, lock]);
      const raiseAccepted = accepted
        ? pruneRaiseLocks(s.draft, [...s.raiseAccepted, lock])
        : pruneRaiseLocks(s.draft, s.raiseAccepted);
      return { ...s, raiseLocks, raiseAccepted };
    });
  };

  const performRaiseCheck = async (): Promise<{
    ambition: number;
    findings: LiveFinding[];
  } | null> => {
    const cur = currentNodes();
    // Keep prompt labels so Raise can honour morning vs night, etc.
    const draft = serializeStoryDraft(cur);
    const body = bodyDraft(cur);
    // Drop locks on overtly negative sentences (including an earlier Keep).
    const locks = stripOvertlyNegativeRaiseLocks(
      draft,
      storeRef.current.raiseLocks,
    );
    const accepted = stripOvertlyNegativeRaiseLocks(
      draft,
      storeRef.current.raiseAccepted,
    );
    if (
      locks.length !== storeRef.current.raiseLocks.length ||
      accepted.length !== storeRef.current.raiseAccepted.length
    ) {
      update((s) => ({ ...s, raiseLocks: locks, raiseAccepted: accepted }));
    }
    const { values, valuesById } = raiseValuesContext();
    const res = await raiseStoryCeiling(draft, locks, {
      lifeAreas: raiseLifeAreas(),
      values,
      valuesById,
    });
    const live = locateFindings(currentNodes(), res.findings, raiseLevel);
    // History only — unchecked sentences stay open until the user Use/Keep.
    const passedLocks = raiseLocksForPassedSentences(body, res.findings);
    update((s) => ({
      ...s,
      raiseLocks: pruneRaiseLocks(s.draft, s.raiseLocks),
      raiseAccepted: pruneRaiseLocks(s.draft, s.raiseAccepted),
      raiseHistory: [
        ...s.raiseHistory,
        {
          at: new Date().toISOString(),
          ambition: res.ambition,
          findings: res.findings.map((f) => ({
            quote: f.quote,
            suggestion: f.suggestion,
            type: f.type,
          })),
          passed: passedLocks,
        },
      ].slice(-12),
    }));
    return { ambition: res.ambition, findings: live };
  };

  const runRaise = async () => {
    if (raising || empty) return;
    // Was: if (guestBlocks("story")) return;
    if (guestStoryFinal(storeRef.current)) return;
    setRaising(true);
    setRaiseError(null);
    setPromptsSheet(false);
    try {
      const res = await performRaiseCheck();
      if (!res) return;
      setRaise({ ambition: res.ambition, findings: res.findings });
      setActiveId(res.findings[0]?.id ?? null);
      if (!wide) setRaiseSheet(true);
    } catch {
      setRaiseError("Couldn’t check your story. Try again.");
    } finally {
      setRaising(false);
    }
  };

  const clearRaise = () => {
    const open = raise?.findings ?? [];
    if (open.length > 0) {
      const cur = currentNodes();
      const dismissLocks: string[] = [];
      for (const f of open) {
        // Negatives must re-flag next Raise / prepare — never lock on dismiss.
        if (f.type === "negative") continue;
        const n = cur[f.node];
        if (!n || n.kind !== "text") continue;
        const lock = raiseLockFromAcceptedSpan(n.text, f.start, f.end);
        if (lock) dismissLocks.push(lock);
      }
      if (dismissLocks.length) {
        update((s) => ({
          ...s,
          raiseLocks: pruneRaiseLocks(s.draft, [
            ...s.raiseLocks,
            ...dismissLocks,
          ]),
        }));
      }
    }
    setRaise(null);
    setActiveId(null);
    setRaiseSheet(false);
  };

  const applyReplacement = (f: LiveFinding, replacement: string) => {
    const cur = currentNodes();
    const n = cur[f.node];
    if (!n || n.kind !== "text") return null;
    const old = n.text;
    const updated = old.slice(0, f.start) + replacement + old.slice(f.end);
    const next = cur.slice();
    next[f.node] = { kind: "text", text: updated };
    const draft = serializeStoryDraft(next);
    update((s) => ({ ...s, draft }));
    return { old, updated };
  };

  const nextFindingId = (id: string): string | null => {
    const list = raise?.findings ?? [];
    const i = list.findIndex((x) => x.id === id);
    if (i < 0) return null;
    return list[i + 1]?.id ?? list[i - 1]?.id ?? null;
  };

  const useFinding = (f: LiveFinding) => {
    const replacement = suggestionAt(f, f.level);
    const res = applyReplacement(f, replacement);
    if (!res) return;
    const lockEnd = f.start + replacement.length;
    rememberRaiseLock(res.updated, f.start, lockEnd, true);
    const nextId = nextFindingId(f.id);
    setRaise((r) => {
      if (!r) return r;
      const findings = adjustFindings(
        r.findings,
        f.node,
        res.old,
        res.updated,
      );
      if (findings.length === 0) return null;
      return { ...r, findings };
    });
    setActiveId(nextId);
  };

  const useAll = () => {
    if (!raise) return;
    const next = currentNodes();
    const ordered = raise.findings
      .slice()
      .sort((a, b) => b.node - a.node || b.start - a.start);
    const newLocks: string[] = [];
    for (const f of ordered) {
      const n = next[f.node];
      if (!n || n.kind !== "text") continue;
      const replacement = suggestionAt(f, f.level);
      const updated =
        n.text.slice(0, f.start) + replacement + n.text.slice(f.end);
      next[f.node] = { kind: "text", text: updated };
      const lock = raiseLockFromAcceptedSpan(
        updated,
        f.start,
        f.start + replacement.length,
      );
      if (lock) newLocks.push(lock);
    }
    const norm = normalizeNodes(next);
    const draft = serializeStoryDraft(norm);
    update((s) => ({
      ...s,
      draft,
      raiseLocks: pruneRaiseLocks(draft, [...s.raiseLocks, ...newLocks]),
      raiseAccepted: pruneRaiseLocks(draft, [...s.raiseAccepted, ...newLocks]),
    }));
    setRaise(null);
    setActiveId(null);
    setRaiseSheet(false);
  };

  const keepMine = (id: string) => {
    const f = raise?.findings.find((x) => x.id === id);
    // Keep on non-negative = don't re-flag; Keep on negative must still re-flag.
    if (f && f.type !== "negative") {
      const n = currentNodes()[f.node];
      if (n?.kind === "text") {
        rememberRaiseLock(n.text, f.start, f.end, false);
      }
    }
    const nextId = nextFindingId(id);
    setRaise((r) => {
      if (!r) return r;
      const findings = r.findings.filter((x) => x.id !== id);
      if (findings.length === 0) return null;
      return { ...r, findings };
    });
    setActiveId(nextId);
  };

  const requestLineAnother = async (f: LiveFinding): Promise<string | null> => {
    const cur = currentNodes();
    const node = cur[f.node];
    const text = node?.kind === "text" ? node.text : f.quote;
    const li = owningLabelIndex(cur, f.node);
    const label = li >= 0 ? cur[li] : undefined;
    const prompt = label?.kind === "label" ? label.text : undefined;
    const small = await regenerateFindingLine({
      quote: f.quote,
      level: f.level,
      prompt,
      surrounding: surroundingSentences(text, f.start, f.end),
      pastSuggestions: f.pastSuggestions,
      person: "first",
    });
    if (small != null) return small;
    const lifeAreas = raiseLifeAreas();
    const { values, valuesById } = raiseValuesContext();
    const refId =
      label?.kind === "label" ? areaRefIdFromPromptId(label.promptId) : null;
    return regenerateStorySuggestion({
      draft: serializeStoryDraft(cur),
      quote: f.quote,
      type: f.type,
      level: f.level,
      promptText: prompt,
      lifeAreas,
      lifeArea: refId ? (lifeAreas.find((a) => a.id === refId) ?? null) : null,
      values,
      valuesById,
    });
  };

  const anotherSuggestion = async (f: LiveFinding) => {
    if (anotherBusyId) return;
    setAnotherBusyId(f.id);
    try {
      const suggestion = await requestLineAnother(f);
      if (suggestion == null) return;
      setRaise((r) =>
        r
          ? {
              ...r,
              findings: r.findings.map((x) =>
                x.id === f.id ? withAnother({ ...x, level: f.level }, suggestion) : x,
              ),
            }
          : r,
      );
    } finally {
      setAnotherBusyId(null);
    }
  };

  /** Make sure a finding's text isn't hidden under a collapsed label. */
  const ensureNodeVisible = (nodeIndex: number) => {
    const cur = currentNodes();
    const li = owningLabelIndex(cur, nodeIndex);
    const label = li >= 0 ? cur[li] : undefined;
    if (label && label.kind === "label" && label.collapsed) {
      commitNodes(toggleLabelCollapsed(cur, li));
    }
  };

  const selectFromList = (id: string) => {
    setActiveId(id);
    const f = raise?.findings.find((x) => x.id === id);
    if (f) ensureNodeVisible(f.node);
    if (!wide) return;
    window.setTimeout(
      () =>
        spanRefs.current
          .get(id)
          ?.scrollIntoView({ block: "center", behavior: "smooth" }),
      50,
    );
  };

  const pickFinding = (id: string | null) => {
    setActiveId(id);
    if (!wide && id) setRaiseSheet(true);
  };

  /** Mobile sheet / inline pill — Use & Keep already advance activeId. */
  const sheetUse = (f: LiveFinding) => {
    useFinding(f);
  };
  const sheetKeep = (f: LiveFinding) => {
    keepMine(f.id);
  };

  /* ----- prepare / update narration */

  const wordsOk = draftWords >= MIN_WORDS_TO_COMPOSE;
  const wordsToCompose = Math.max(0, MIN_WORDS_TO_COMPOSE - draftWords);
  // Input-based now: 1 when Input changed since this narration was prepared.
  const changedCount = inputStale ? 1 : 0;

  const afterPrepareSuccess = (updatedKeys: string[]) => {
    setStoryTab("narration");
    setHighlightKeys(updatedKeys);
    window.setTimeout(() => {
      const first = updatedKeys[0];
      if (first) {
        sectionEls.current
          .get(first)
          ?.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }, 80);
    // Keep accent tint briefly, then clear so it can fade out.
    window.setTimeout(() => setHighlightKeys([]), 1200);
  };

  const confirmOverwriteEdited = (keys: readonly string[]): boolean => {
    if (!activeVersion) return true;
    const byKey = new Map(
      versionSections(activeVersion).map(
        (s) => [storySectionKey(s), s] as const,
      ),
    );
    const edited = keys.filter((k) => byKey.get(k)?.editedByUser).length;
    if (edited === 0) return true;
    return window.confirm(
      `You've edited ${edited} section${edited === 1 ? "" : "s"} in the narration text. Updating will replace those edits.`,
    );
  };

  const resolveStoryPronouns = async (): Promise<AccountPronouns> => {
    const local = readAccountPronounsLocal();
    try {
      const { settings } = await fetchUserSettings();
      return mergeAccountPronouns(settings, local).account.pronouns;
    } catch {
      return local ?? "they_them";
    }
  };

  const executePrepareOrUpdate = async (onlyKeys: string[] | null) => {
    const draftSerialized = serializeStoryDraft(currentNodes());
    const draftBody = bodyDraft(currentNodes());
    const isUpdate = Boolean(activeVersion) && hasVersions && onlyKeys != null;
    const keys = onlyKeys ?? [];
    const pronouns = await resolveStoryPronouns();

    if (!isUpdate) {
      const composed = await composeStoryThirdPerson({
        draft: draftBody,
        firstName,
        pronouns,
        sections: draftSectionsForCompose(draftSerialized),
      });
      update((s) =>
        addStoryVersion(s, composed.text, composed.sections, {
          draft: draftSerialized,
        }),
      );
      afterPrepareSuccess(
        composed.sections.map((s) => s.promptId ?? "opening"),
      );
    } else {
      const baseId = activeVersion!.id;
      const sectionsIn = composeSectionsForUpdate(drift.draftSections, keys);
      const rewriteTargets = sectionsIn.filter((s) => s.role === "rewrite");
      if (rewriteTargets.length === 0) {
        update((s) =>
          addUpdatedStoryVersion(s, {
            draft: draftSerialized,
            updatedSections: [],
            baseVersionId: baseId,
          }),
        );
        afterPrepareSuccess(keys);
      } else {
        const composed = await composeStoryThirdPerson({
          draft: draftBody,
          firstName,
          pronouns,
          sections: sectionsIn,
          rewriteOnly: true,
        });
        const updatedSections = composed.sections.map((s) => ({
          promptId: s.promptId,
          heading: s.heading,
          text: s.text,
        }));
        update((s) =>
          addUpdatedStoryVersion(s, {
            draft: draftSerialized,
            updatedSections,
            baseVersionId: baseId,
          }),
        );
        afterPrepareSuccess(
          updatedSections.map((s) => s.promptId ?? "opening"),
        );
      }
    }
    setRaise(null);
    setActiveId(null);
    setRaiseSheet(false);
  };

  const finishPrepareGate = async (mode: "leave" | "apply") => {
    if (!prepareGate) return;
    const gate = prepareGate;
    const decisions = prepareDecisions;
    setPrepareGate(null);
    setPrepareDecisions({});
    setComposePhase("preparing");
    setComposeError(null);
    const resolve = (id: string): "used" | "kept" => {
      const d = decisions[id];
      if (d === "used" || d === "kept") return d;
      // Apply suggestions → use undecided; Leave it as is → keep undecided.
      return mode === "apply" ? "used" : "kept";
    };
    try {
      const cur = currentNodes();
      for (const f of gate.findings) {
        if (resolve(f.id) !== "kept") continue;
        // Kept negatives stay unlocked so Raise / prepare re-flag them.
        if (f.type === "negative") continue;
        const n = cur[f.node];
        if (n?.kind === "text") {
          rememberRaiseLock(n.text, f.start, f.end, false);
        }
      }
      const next = currentNodes().map((n) =>
        n.kind === "text" ? { ...n } : n,
      );
      const ordered = gate.findings
        .filter((f) => resolve(f.id) === "used")
        .sort((a, b) => b.node - a.node || b.start - a.start);
      const newLocks: string[] = [];
      for (const f of ordered) {
        const n = next[f.node];
        if (!n || n.kind !== "text") continue;
        let start = f.start;
        let end = f.end;
        if (n.text.slice(start, end) !== f.quote) {
          const idx = n.text.indexOf(f.quote);
          if (idx < 0) continue;
          start = idx;
          end = idx + f.quote.length;
        }
        const replacement = suggestionAt(f, f.level);
        const updated =
          n.text.slice(0, start) + replacement + n.text.slice(end);
        next[f.node] = { kind: "text", text: updated };
        const lock = raiseLockFromAcceptedSpan(
          updated,
          start,
          start + replacement.length,
        );
        if (lock) newLocks.push(lock);
      }
      if (ordered.length > 0) {
        const norm = normalizeNodes(next);
        const draft = serializeStoryDraft(norm);
        update((s) => ({
          ...s,
          draft,
          raiseLocks: pruneRaiseLocks(draft, [...s.raiseLocks, ...newLocks]),
          raiseAccepted: pruneRaiseLocks(draft, [
            ...s.raiseAccepted,
            ...newLocks,
          ]),
        }));
      }
      await executePrepareOrUpdate(gate.onlyKeys);
    } catch {
      setComposeError("Couldn’t prepare your story just now. Try again.");
    } finally {
      setComposePhase("idle");
    }
  };

  const runPrepareOrUpdate = async (onlyKeys?: readonly string[]) => {
    if (composing || prepareGate) return;
    if (guestStoryFinal(storeRef.current)) return;
    const isUpdate = Boolean(activeVersion) && hasVersions;
    // No drift → still allow a full re-check (e.g. kept negatives must re-flag).
    const allKeys = drift.draftSections.map((s) => s.promptId ?? "opening");
    const keys =
      onlyKeys && onlyKeys.length > 0
        ? [...onlyKeys]
        : isUpdate
          ? drift.changedKeys.length > 0
            ? [...drift.changedKeys]
            : allKeys
          : [];

    if (isUpdate) {
      if (keys.length === 0) return;
      if (!confirmOverwriteEdited(keys)) return;
    } else if (!wordsOk) {
      return;
    }

    // Story no-ceiling: skip "Before you narrate" / raise-check gate.
    // Went straight to third-person compose. Old gate:
    // setComposePhase("checking");
    // const check = await performRaiseCheck();
    // … setPrepareGate({ ambition, findings, onlyKeys }) …
    setComposePhase("preparing");
    setComposeError(null);
    try {
      await executePrepareOrUpdate(isUpdate ? keys : null);
    } catch {
      setComposeError("Couldn’t prepare your story just now. Try again.");
    } finally {
      setComposePhase("idle");
    }
  };

  /* ----- Input (user messages) → Narration */

  const newInputMsgId = () =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? `m_${crypto.randomUUID()}`
      : `m_${Date.now().toString(16)}`;

  /** Legacy draft shown as one block → real user messages (source of truth). */
  const legacyAsMessages = (s: ManifestoStoryStoreV1): StoryChatMessageV1[] =>
    storyInputBlocks(s)
      .filter((b) => b.fromDraft)
      .map((b) => ({
        id: newInputMsgId(),
        role: "user" as const,
        text: b.text,
        createdAt: b.createdAt,
      }));

  const editInputBlock = (block: StoryInputBlock, text: string) => {
    update((s) => {
      const now = new Date().toISOString();
      const intake = s.chatIntake ?? emptyStoryChatIntake();
      if (block.fromDraft) {
        return {
          ...s,
          chatIntake: {
            ...intake,
            messages: [
              ...intake.messages,
              {
                id: newInputMsgId(),
                role: "user" as const,
                text,
                createdAt: block.createdAt,
              },
            ],
            updatedAt: now,
          },
        };
      }
      return {
        ...s,
        chatIntake: {
          ...intake,
          messages: intake.messages.map((m) =>
            m.id === block.id && m.role === "user" ? { ...m, text } : m,
          ),
          updatedAt: now,
        },
      };
    });
  };

  const deleteInputBlock = (block: StoryInputBlock) => {
    update((s) => {
      const now = new Date().toISOString();
      const intake = s.chatIntake ?? emptyStoryChatIntake();
      const messages = block.fromDraft
        ? intake.messages
        : intake.messages.filter((m) => m.id !== block.id);
      const anyUser = messages.some((m) => m.role === "user");
      return {
        ...s,
        // No user messages left → drop the draft too so it can't resurface as Input.
        draft: anyUser ? s.draft : "",
        chatIntake: { ...intake, messages, updatedAt: now },
      };
    });
  };

  const addInputBlock = () => {
    update((s) => {
      const now = new Date().toISOString();
      const intake = s.chatIntake ?? emptyStoryChatIntake();
      return {
        ...s,
        chatIntake: {
          ...intake,
          messages: [
            ...intake.messages,
            ...legacyAsMessages(s),
            {
              id: newInputMsgId(),
              role: "user" as const,
              text: "",
              createdAt: now,
            },
          ],
          updatedAt: now,
        },
      };
    });
  };

  /* ----- by topic: filing, migration, prepare (consciously-story-by-topic) */

  /** Core topic of the question being asked (deeper prompts → their core). */
  const coreTopicOf = (questionId: string | null | undefined): StoryTopicId | null => {
    if (!questionId) return null;
    if (isStoryTopicId(questionId)) return questionId;
    const parent = storyChatQuestionById(questionId)?.parentId;
    return isStoryTopicId(parent) ? parent : null;
  };

  /** File blocks of the user's words into topic notes; words never change. */
  const fileBlocksIntoTopicNotes = async (opts: {
    blocks: Array<{ id: string; text: string; createdAt: string; fromMessageId?: string }>;
    hintTopicId: StoryTopicId | null;
    source: StoryTopicNoteSource;
  }): Promise<StoryTopicNoteV1[]> => {
    const blocks = opts.blocks.filter((b) => b.text.trim());
    if (blocks.length === 0) return [];
    const fallbackTopic: StoryTopicId = opts.hintTopicId ?? "become";
    let assigned: Awaited<ReturnType<typeof fileStoryBlocksIntoTopics>> = {};
    try {
      assigned = await fileStoryBlocksIntoTopics({
        blocks: blocks.map((b) => ({ id: b.id, text: b.text })),
        hintTopicId: opts.hintTopicId,
      });
    } catch {
      /* filed under the hint topic below */
    }
    const out: StoryTopicNoteV1[] = [];
    for (const b of blocks) {
      const a = assigned[b.id];
      if (a && a.sentences.length > 0) {
        out.push(
          ...notesFromTopicAssignments({
            sentences: a.sentences,
            topics: a.topics,
            fallbackTopic,
            source: opts.source,
            createdAt: b.createdAt,
            ...(b.fromMessageId ? { fromMessageId: b.fromMessageId } : {}),
          }),
        );
      } else {
        out.push({
          id: newTopicNoteId(),
          topicId: fallbackTopic,
          text: b.text.trim(),
          source: opts.source,
          createdAt: b.createdAt,
          updatedAt: b.createdAt,
          ...(b.fromMessageId ? { fromMessageId: b.fromMessageId } : {}),
        });
      }
    }
    return out;
  };

  const trackFiling = (p: Promise<void>) => {
    filingRef.current.add(p);
    void p.finally(() => filingRef.current.delete(p));
  };

  /** Each chat answer is filed under the right topic(s) as it's sent. */
  const onChatUserMessage = (msg: StoryChatMessageV1, askingId: string | null) => {
    const hint = addChat?.topicId ?? coreTopicOf(askingId);
    trackFiling(
      fileBlocksIntoTopicNotes({
        blocks: [{ id: msg.id, text: msg.text, createdAt: msg.createdAt, fromMessageId: msg.id }],
        hintTopicId: hint,
        source: "chat",
      }).then((notes) => {
        if (notes.length === 0) return;
        update((s) => ({ ...s, topicNotes: [...s.topicNotes, ...notes] }));
      }),
    );
  };

  // Older Input (chat answers, else a free-text draft) is filed into topics once.
  const migratingRef = useRef(false);
  useEffect(() => {
    if (!cloudReady || migratingRef.current) return;
    const s = storeRef.current;
    if (s.topicNotesMigrated || isSharedGuestSession()) return;
    migratingRef.current = true;
    const filed = new Set(s.topicNotes.map((n) => n.fromMessageId).filter(Boolean));
    const userMsgs = (s.chatIntake?.messages ?? []).filter((m) => m.role === "user");
    let blocks: Array<{ id: string; text: string; createdAt: string; fromMessageId?: string }> = [];
    let source: StoryTopicNoteSource = "chat";
    let preparedDraft: string | null = null;
    if (userMsgs.length > 0) {
      blocks = userMsgs
        .filter((m) => m.text.trim() && !filed.has(m.id))
        .map((m) => ({ id: m.id, text: m.text, createdAt: m.createdAt, fromMessageId: m.id }));
    } else {
      const draftText = draftPlainText(s.draft).trim();
      source = "typed";
      // Input only ever holds the user's first-person words.
      if (draftText && looksLikePreparedNarration(draftText, firstName)) {
        preparedDraft = draftText;
      } else if (draftText) {
        blocks = [{ id: "draft", text: draftText, createdAt: s.updatedAt }];
      }
    }
    const legacyBlocks = storyInputBlocks(s);
    const fingerprints = new Set([
      storyInputFingerprint(
        legacyBlocks.map((b) => ({ id: b.id, text: b.text.trim() })).filter((b) => b.text),
      ),
      storyInputFingerprint(legacyBlocks.map((b) => ({ id: b.id, text: b.text }))),
    ]);
    void (async () => {
      const notes = await fileBlocksIntoTopicNotes({ blocks, hintTopicId: null, source });
      update((cur) => {
        if (cur.topicNotesMigrated) return cur;
        let next: ManifestoStoryStoreV1 = {
          ...cur,
          topicNotes: [...cur.topicNotes, ...notes],
          topicNotesMigrated: true,
        };
        const active =
          cur.versions.find((v) => v.id === cur.activeVersionId) ?? cur.versions[0] ?? null;
        // Input the current narration was prepared from counts as processed.
        if (active?.inputHash && fingerprints.has(active.inputHash) && !preparedDraft) {
          next = markTopicNotesProcessed(next, new Map(notes.map((n) => [n.id, n.text])));
        }
        if (preparedDraft && cur.versions.length === 0) {
          next = addStoryVersion(next, preparedDraft);
        }
        return next;
      });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per load
  }, [cloudReady, revision, firstName, update]);

  const openAddChat = (topicId: StoryTopicId | null) => {
    if (guestStoryFinal(storeRef.current)) return;
    setAddChat({ topicId });
  };

  const saveTopicNote = (id: string, text: string) => {
    if (guestStoryFinal(storeRef.current)) return;
    const now = new Date().toISOString();
    update((s) => ({
      ...s,
      topicNotes: s.topicNotes.map((n) => {
        if (n.id !== id) return n;
        // Edited = new again: checked once more on the next prepare.
        const { processedHash: _p, lineRewrites: _l, ...rest } = n;
        return { ...rest, text, updatedAt: now };
      }),
    }));
  };

  const deleteTopicNote = (id: string) => {
    if (guestStoryFinal(storeRef.current)) return;
    update((s) => ({ ...s, topicNotes: s.topicNotes.filter((n) => n.id !== id) }));
  };

  const changeNarrationVoice = (voice: StoryNarrationVoice) => {
    if (guestStoryFinal(storeRef.current)) return;
    update((s) => ({ ...s, narrationVoice: voice }));
  };

  /** "Prepare for narration" / "Prepare again" → the two-step sheet. */
  const openPrepareSheet = async () => {
    if (composing) return;
    if (guestStoryFinal(storeRef.current)) return;
    if (filingRef.current.size > 0) {
      await Promise.all([...filingRef.current]).catch(() => undefined);
    }
    const s = storeRef.current;
    if (!s.topicNotes.some((n) => n.text.trim())) {
      setComposeError("Add something to your story first.");
      return;
    }
    setComposeError(null);
    setPrepareError(null);
    setPrepareLines(newStoryLines(s));
    setPrepareOpen(true);
  };

  /** Prepare from topic notes: only new lines are checked; unchanged topics are reused. */
  const runTopicPrepare = async ({ voice, rewrites }: StoryPrepareRequest) => {
    if (composing) return;
    if (guestStoryFinal(storeRef.current)) return;
    const s0 = storeRef.current;
    const base =
      s0.versions.find((v) => v.id === s0.activeVersionId) ?? s0.versions[0] ?? null;
    const plan = planTopicPrepare(s0, base, voice);
    if (plan.length === 0) {
      setPrepareError("Add something to your story first.");
      return;
    }
    const covered = new Map(plan.flatMap((r) => r.notes.map((n) => [n.id, n.text] as const)));
    const baseSections = base ? versionSections(base) : [];
    const nothingChanged =
      Boolean(base) &&
      plan.every((r) => r.mode === "reuse") &&
      baseSections.length === plan.length;
    if (nothingChanged) {
      update((s) => ({
        ...saveAcceptedLineRewrites(markTopicNotesProcessed(s, covered), rewrites),
        narrationVoice: voice,
      }));
      setPrepareOpen(false);
      setStoryTab("narration");
      return;
    }
    setComposePhase("preparing");
    setPrepareError(null);
    try {
      const pronouns = await resolveStoryPronouns();
      const narr = narrationRewritesFor(s0.topicNotes, rewrites);
      const textOf = (n: StoryTopicNoteV1) => noteTextForNarration(n, narr);
      let sections: StoryVersionSection[] = await Promise.all(
        plan.map(async (row): Promise<StoryVersionSection> => {
          const noteIds = row.notes.map((n) => n.id);
          const heading = storyTopicLabel(row.topicId);
          if (row.mode === "reuse" && row.base) {
            // Audio offsets belong to the old recording.
            const { startMs: _startMs, ...kept } = row.base;
            return { ...kept, noteIds };
          }
          if (row.mode === "append" && row.base) {
            const inSection = new Set(row.base.noteIds ?? []);
            const added = row.notes.filter((n) => !inSection.has(n.id));
            const extra = await prepareStoryTopicSection({
              topicId: row.topicId,
              mode: "append",
              notes: row.notes.map(textOf),
              newNotes: added.map(textOf),
              existingText: row.base.text,
              voice,
              firstName,
              pronouns,
            });
            return {
              promptId: row.topicId,
              heading,
              text: `${row.base.text.trim()} ${extra.trim()}`,
              noteIds,
              ...(row.base.lifeAreaId !== undefined ? { lifeAreaId: row.base.lifeAreaId } : {}),
            };
          }
          const text = await prepareStoryTopicSection({
            topicId: row.topicId,
            mode: "rebuild",
            notes: row.notes.map(textOf),
            voice,
            firstName,
            pronouns,
          });
          return { promptId: row.topicId, heading, text, noteIds };
        }),
      );
      try {
        const { tagStorySectionsWithLifeAreas } = await import("@/lib/story-slideshow");
        const lifeAreas = loadIdeateStore()
          .dreams.filter((d) => !isDemoIdeateDream(d))
          .map((d) => ({ id: d.id, title: d.title, visionText: d.visionText }));
        sections = await tagStorySectionsWithLifeAreas(sections, lifeAreas);
      } catch {
        /* tagging is best-effort — slideshow tags on play */
      }
      const text = sections.map((sec) => sec.text).join("\n\n").trim();
      update((s) => {
        let next = addStoryVersion(s, text, sections, { narrationVoice: voice });
        next = markTopicNotesProcessed(next, covered);
        next = saveAcceptedLineRewrites(next, rewrites);
        return { ...next, narrationVoice: voice };
      });
      setPrepareOpen(false);
      setStarted(true);
      setAddChat(null);
      setOpenTopic(null);
      afterPrepareSuccess(plan.filter((r) => r.mode !== "reuse").map((r) => r.topicId));
    } catch (e) {
      setPrepareError(
        e instanceof Error && e.message
          ? e.message
          : "Couldn’t prepare your story just now. Try again.",
      );
    } finally {
      setComposePhase("idle");
    }
  };

  /* ----- play from a section */

  const recordingVersion: StoryVersion | null =
    activeVersion?.narratedAt && activeVersion.audioId
      ? activeVersion
      : (store.versions.find((v) => v.narratedAt && v.audioId) ?? null);
  const [recordingItem, setRecordingItem] = useState<
    Awaited<ReturnType<typeof listLibraryMeditations>>[number] | null
  >(null);
  useEffect(() => {
    const key = recordingVersion?.audioId?.trim();
    if (!key) {
      setRecordingItem(null);
      return;
    }
    let cancelled = false;
    void listLibraryMeditations()
      .then((items) => {
        if (!cancelled) {
          setRecordingItem(items.find((m) => m.s3Key === key || m.sk === key) ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) setRecordingItem(null);
      });
    return () => {
      cancelled = true;
    };
  }, [recordingVersion?.audioId]);

  const seekToPendingSection = useCallback(async () => {
    const p = pendingSeekRef.current;
    if (!p) return;
    pendingSeekRef.current = null;
    let sections = versionSections(p.version);
    const idx = sections.findIndex((sec) => (sec.promptId ?? null) === p.promptId);
    if (idx <= 0) return;
    if (typeof sections[idx]!.startMs !== "number") {
      try {
        const [{ assignSectionStartTimes }, detail] = await Promise.all([
          import("@/lib/story-slideshow"),
          import("@/lib/library-meditation-detail"),
        ]);
        const chunks = detail.scriptChunksFromLibraryItem(p.item);
        if (detail.scriptChunksHaveTimings(chunks)) {
          sections = assignSectionStartTimes(sections, chunks);
        }
      } catch {
        /* estimate below */
      }
    }
    let startSec: number;
    const startMs = sections[idx]!.startMs;
    if (typeof startMs === "number" && startMs > 0) {
      startSec = startMs / 1000;
    } else {
      const words = sections.map((sec) => countWords(sec.text));
      const total = words.reduce((a, b) => a + b, 0) || 1;
      const before = words.slice(0, idx).reduce((a, b) => a + b, 0);
      startSec = (before / total) * (p.item.durationSeconds ?? 0);
    }
    if (startSec > 0) window.setTimeout(() => seekTo(startSec + 0.05), 150);
  }, [seekTo]);

  useEffect(() => {
    const p = pendingSeekRef.current;
    if (!p || playingS3Key !== p.s3Key) return;
    void seekToPendingSection();
  }, [playingS3Key, seekToPendingSection]);

  /** Play the narrated story, from the start or from one section. */
  const playStoryFrom = (promptId: string | null) => {
    const item = recordingItem;
    if (!recordingVersion || !item) {
      // Not narrated yet: the Narrate card records it.
      narrateRailRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    pendingSeekRef.current =
      promptId !== null ? { s3Key: item.s3Key, version: recordingVersion, promptId, item } : null;
    const alreadyPlaying = playingS3Key === item.s3Key;
    playItem(item);
    if (alreadyPlaying && promptId !== null) void seekToPendingSection();
  };

  // Topic opened / adding: standard back header "Story" above the title.
  useLayoutEffect(() => {
    if (addChat) {
      setAppMobileSubpage({
        parent: "Story",
        title: addChat.topicId ? storyTopicLabel(addChat.topicId) : "Add to your story",
        onBack: () => setAddChat(null),
      });
      return () => setAppMobileSubpage(null);
    }
    if (openTopic) {
      setAppMobileSubpage({
        parent: "Story",
        title: storyTopicLabel(openTopic),
        onBack: () => setOpenTopic(null),
      });
      return () => setAppMobileSubpage(null);
    }
    setAppMobileSubpage(null);
    return undefined;
  }, [openTopic, addChat]);

  useLayoutEffect(() => {
    if (!openTopic) return;
    window.scrollTo(0, 0);
    document.querySelector("main")?.scrollTo?.(0, 0);
  }, [openTopic]);

  /** Prepare for narration: Input → third-person sections grouped by core topic. */
  // Old whole-Input prepare (before by-topic) — no longer wired; Prepare opens the sheet.
  const runPrepareFromInput = async () => {
    if (composing) return;
    // Was: if (guestBlocks("story")) return;
    if (guestStoryFinal(storeRef.current)) return;
    const blocks = storyInputBlocks(storeRef.current)
      .map((b) => ({ id: b.id, text: b.text.trim() }))
      .filter((b) => b.text);
    if (blocks.length === 0) return;
    if (
      activeVersion &&
      versionSections(activeVersion).some((sec) => sec.editedByUser) &&
      !window.confirm(
        "You’ve edited the narration by hand. Preparing again will replace those edits.",
      )
    ) {
      return;
    }
    setComposePhase("preparing");
    setComposeError(null);
    try {
      const pronouns = await resolveStoryPronouns();
      const result = await prepareStoryFromInput({ blocks, firstName, pronouns });
      const inputHash = storyInputFingerprint(blocks);
      let sections = result.sections;
      try {
        const { tagStorySectionsWithLifeAreas } = await import(
          "@/lib/story-slideshow"
        );
        const lifeAreas = loadIdeateStore()
          .dreams.filter((d) => !isDemoIdeateDream(d))
          .map((d) => ({
            id: d.id,
            title: d.title,
            visionText: d.visionText,
          }));
        sections = await tagStorySectionsWithLifeAreas(sections, lifeAreas);
      } catch {
        /* tagging is best-effort — slideshow tags on play */
      }
      update((s) =>
        addStoryVersion(s, result.text, sections, { inputHash }),
      );
      afterPrepareSuccess(result.sections.map((sec) => sec.promptId ?? "opening"));
    } catch (e) {
      setComposeError(
        e instanceof Error && e.message
          ? e.message
          : "Couldn’t prepare your story just now. Try again.",
      );
    } finally {
      setComposePhase("idle");
    }
  };

  /* ----- shared bits */

  const promptsCardFor = (bare: boolean) => (
    <PromptsCard
      bare={bare}
      store={store}
      doneIds={doneIds}
      filter={filter}
      onFilter={setFilterSafe}
      unused={unusedPrompts}
      used={usedPrompts}
      library={promptLibrary}
      areas={areas}
      values={values}
      onPick={insertPrompt}
      onOpenUsed={openUsedPrompt}
      onToggleAreas={(v) => {
        update((s) => ({ ...s, includeLifeAreas: v }));
        if (!v && filter.kind === "area") setFilterSafe({ kind: "all" });
      }}
      onToggleValues={(v) => {
        update((s) => ({ ...s, includeValues: v }));
        if (!v && filter.kind === "value") setFilterSafe({ kind: "all" });
      }}
    />
  );

  const raiseCard = raise ? (
    <RaiseCard
      ambition={raise.ambition}
      level={raiseLevel}
      onLevel={changeRaiseLevel}
      findings={raise.findings}
      activeId={activeId}
      anotherBusyId={anotherBusyId}
      onSelect={selectFromList}
      onLineLevel={setFindingLevel}
      onUseAll={useAll}
      onDone={clearRaise}
    />
  ) : null;

  const talkOnClick = () => void toggleDictation(false);

  // Input view has no free-text editor, so the floating Raise / Talk tools are off.
  const floatingTools = null;
  const floatingToolsEditor =
    storyTab === "draft" ? (
      <FloatingEditorTools
        wide={wide}
        anchorRef={writingCardRef}
        hidden={!wide && (promptsSheet || raiseSheet)}
        raising={raising}
        raiseDisabled={raising || empty}
        onRaise={() => void runRaise()}
        recording={dict.recording}
        busy={dict.busy}
        onTalk={talkOnClick}
        hideTalk={isSharedGuestSession()}
      />
    ) : null;

  const editor = (
    <StoryEditor
      wide={wide}
      nodes={nodes}
      findings={raise?.findings ?? []}
      raiseLocks={store.raiseAccepted}
      activeId={activeId}
      raiseActions={{
        busyId: anotherBusyId,
        onUse: useFinding,
        onAnother: (f) => void anotherSuggestion(f),
        onKeep: (f) => keepMine(f.id),
        onLineLevel: setFindingLevel,
      }}
      focusRequest={focusRequest}
      freshPromptId={freshPromptId}
      onChangeText={setNodeText}
      onCaret={onCaret}
      onPickFinding={pickFinding}
      onRemoveBreak={removeBreak}
      onToggleLabel={toggleLabel}
      onRemoveLabel={removeLabel}
      registerSpan={(id, el) => {
        if (el) spanRefs.current.set(id, el);
        else spanRefs.current.delete(id);
      }}
      registerLabel={(id, el) => {
        if (el) labelEls.current.set(id, el);
        else labelEls.current.delete(id);
      }}
    />
  );

  const sectionBreakButton = (
    <button
      type="button"
      onClick={addSectionBreak}
      className="relative inline-flex h-7 w-fit cursor-pointer items-center gap-1.5 rounded-full border border-dashed px-3 text-xs font-semibold text-accent-link transition-opacity hover:opacity-80"
      style={{ borderColor: LIGHT }}
    >
      <Plus className="h-3.5 w-3.5" aria-hidden />
      Section break
    </button>
  );

  const storyTabControl = (equalWidth: boolean) => (
    <SegmentedPillTabs<StoryViewTab>
      aria-label="Story view"
      value={storyTab}
      onChange={setStoryTab}
      equalWidth={equalWidth}
      className={`${STORY_TAB_TRACK} ${equalWidth ? "w-full" : ""}`}
      selectedClassName={STORY_TAB_SELECTED}
      idleClassName={STORY_TAB_IDLE}
      options={[
        { id: "draft", label: "Input" },
        {
          id: "narration",
          label: (
            <span className="inline-flex items-center gap-1.5">
              Narration
              {changedCount > 0 ? (
                <span
                  className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                  title="Your input has changed since this was prepared"
                  aria-label="Your input has changed since this was prepared"
                />
              ) : null}
            </span>
          ),
        },
      ]}
    />
  );

  const prepareHint = !hasInput
    ? "Add something to your input first"
    : !hasVersions
      ? "Third person, grouped by topic, ready to record"
      : changedCount > 0
        ? "Input changed since this was prepared"
        : null;
  const prepareLabel = composeBusyLabel ??
    (!hasVersions ? "Prepare for narration" : "Prepare again");

  const prepareToolbarRight = (() => {
    if (storyTab === "narration" && activeVersion) {
      const when =
        formatPreparedAt(activeVersion.preparedAt ?? activeVersion.createdAt) ||
        "recently";
      if (narrationCardState === 2) {
        return (
          <span className="text-[13px] font-semibold text-accent-link">
            ✓ Narrated
          </span>
        );
      }
      if (narrationCardState === 1 || narrationCardState === 3) {
        return (
          <span className="text-[13px] font-semibold text-accent-link">
            ✓ Ready to narrate
          </span>
        );
      }
      return (
        <span className="text-[13px] text-muted">
          Prepared {when} · edits here don’t change your input
        </span>
      );
    }
    if (storyTab === "narration") return null;
    const label = prepareLabel;
    return (
      <div className="flex flex-wrap items-center gap-[10px]">
        {prepareHint ? (
          <span id="story-prepare-hint" className="text-[13px] text-muted">
            {prepareHint}
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => void runPrepareFromInput()}
          disabled={composing || Boolean(prepareGate) || !hasInput}
          aria-describedby={prepareHint ? "story-prepare-hint" : undefined}
          className={`${BTN_PRIMARY} h-11`}
        >
          {composing ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Wand2 className="h-4 w-4" aria-hidden />
          )}
          {label}
        </button>
      </div>
    );
  })();

  const prepareMobileFooter =
    storyTab === "draft" ? (
      <div className="flex flex-col gap-2">
        {prepareHint ? (
          <span
            id="story-prepare-hint"
            className="text-center text-[12px] text-muted"
          >
            {prepareHint}
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => void runPrepareFromInput()}
          disabled={composing || Boolean(prepareGate) || !hasInput}
          className={`${BTN_PRIMARY} h-11 w-full`}
        >
          {composing ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Wand2 className="h-4 w-4" aria-hidden />
          )}
          {prepareLabel}
        </button>
      </div>
    ) : activeVersion ? (
      narrationCardState === 2 ? (
        <span className="text-center text-[12px] font-semibold text-accent-link">
          ✓ Narrated
        </span>
      ) : narrationCardState === 1 || narrationCardState === 3 ? (
        <span className="text-center text-[12px] font-semibold text-accent-link">
          ✓ Ready to narrate
        </span>
      ) : (
        <span className="text-center text-[12px] text-muted">
          Prepared{" "}
          {formatPreparedAt(
            activeVersion.preparedAt ?? activeVersion.createdAt,
          ) || "recently"}{" "}
          · edits here don’t change your input
        </span>
      )
    ) : null;

  // By topic: the card ends with "<n> of 8 topics covered" and one primary pill.
  // Prepare moved off Input (prepareMobileFooter / prepareToolbarRight above are unused).
  const topCardButton =
    storyTab === "draft" ? (
      <button
        type="button"
        onClick={() => openAddChat(null)}
        className={`${BTN_PRIMARY} h-12 w-full text-[15px]`}
      >
        <Mic className="h-4 w-4" aria-hidden />
        Add to your story
      </button>
    ) : activeVersion ? (
      <button
        type="button"
        onClick={() => playStoryFrom(null)}
        className={`${BTN_PRIMARY} h-12 w-full text-[15px]`}
      >
        <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
        Play your story
      </button>
    ) : (
      <button
        type="button"
        onClick={() => void openPrepareSheet()}
        disabled={composing || !hasInput}
        className={`${BTN_PRIMARY} h-12 w-full text-[15px]`}
      >
        {composing ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <Wand2 className="h-4 w-4" aria-hidden />
        )}
        {composeBusyLabel ?? "Prepare for narration"}
      </button>
    );
  const topCardFooter = (
    <div className="flex flex-col gap-3">
      <p className="text-[13.5px] text-muted">
        {topicsCovered} of {STORY_TOPICS.length} topics covered
      </p>
      {topCardButton}
    </div>
  );

  const howToButton = (cls: string, icon: string) => (
    <button
      type="button"
      onClick={() => setShowGuides(true)}
      className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap font-semibold text-accent-link transition-opacity hover:opacity-80 ${cls}`}
    >
      <BookOpen className={icon} aria-hidden />
      How to write it
    </button>
  );

  const guidelinesModal =
    showGuides && typeof document !== "undefined"
      ? createPortal(
          <div
            className="fixed inset-x-0 bottom-0 top-[var(--app-header-h)] z-[210] overflow-y-auto bg-foreground/25 lg:left-[var(--app-sidebar-w,200px)]"
            onClick={() => setShowGuides(false)}
          >
            <div className="flex min-h-full items-center justify-center p-4">
              <div
                role="dialog"
                aria-modal="true"
                aria-label="How to write your story"
                className="w-full max-w-[1000px]"
                onClick={(e) => e.stopPropagation()}
              >
                <GuidelinesPaper
                  wide={wide}
                  onStart={startWriting}
                  onTalk={() => undefined}
                  onBack={() => setShowGuides(false)}
                  recording={false}
                  busy={false}
                  pronouns={storyPronouns}
                  onPronouns={chooseStoryPronouns}
                />
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  const dictError = dict.error ? (
    <p className="text-xs text-danger" role="alert">
      {dict.error}
    </p>
  ) : null;

  const inlineErrors = (
    <>
      {dictError}
      {raiseError ? (
        <p className="text-xs text-danger" role="alert">
          {raiseError}
        </p>
      ) : null}
      {composeError ? (
        <p className="text-xs text-danger" role="alert">
          {composeError}
        </p>
      ) : null}
    </>
  );

  const storyOverflow =
    canStartAgain || hasInput || hasVersions ? (
      <StoryOverflowMenu
        onStartAgain={canStartAgain ? () => setStartAgainOpen(true) : undefined}
        onNarrationVoice={() => setVoiceSheetOpen(true)}
      />
    ) : null;

  const prepareSheets = (
    <>
      <ManifestoStoryPrepareSheet
        open={prepareOpen}
        wide={wide}
        again={Boolean(activeVersion)}
        savedVoice={store.narrationVoice}
        firstName={firstName}
        lines={prepareLines}
        preparing={composePhase === "preparing"}
        error={prepareError}
        onClose={() => {
          if (composePhase === "preparing") return;
          setPrepareOpen(false);
        }}
        onPrepare={(req) => void runTopicPrepare(req)}
      />
      <StoryNarrationVoiceSheet
        open={voiceSheetOpen}
        wide={wide}
        voice={store.narrationVoice}
        firstName={firstName}
        onClose={() => setVoiceSheetOpen(false)}
        onChange={changeNarrationVoice}
      />
    </>
  );

  /* ----- adding to the story: chat intake on a topic (or none) */

  if (addChat) {
    return (
      <>
        {wide ? (
          <div className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6">
            <button
              type="button"
              onClick={() => setAddChat(null)}
              className="inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-accent-link transition-opacity hover:opacity-80"
            >
              <ChevronRight className="h-4 w-4 rotate-180" aria-hidden />
              Story
            </button>
          </div>
        ) : null}
        <ManifestoStoryChatIntake
          key={`add-${addChat.topicId ?? "any"}`}
          store={store}
          onStoreChange={update}
          firstName={firstName}
          pronouns={storyPronouns}
          initialTopicId={addChat.topicId}
          onUserMessage={onChatUserMessage}
          onWrite={() => void openPrepareSheet()}
          onWritten={() => setAddChat(null)}
        />
        {prepareSheets}
      </>
    );
  }

  const startAgainDialog = (
    <SoundsConfirmModal
      open={startAgainOpen}
      title="Start your story again?"
      description="This clears the story you wrote and its narrated version, so you can write a new one. Any audio already made from it stays in your Library."
      confirmLabel={startAgainBusy ? "Clearing…" : "Start again"}
      onCancel={() => {
        if (startAgainBusy) return;
        setStartAgainOpen(false);
      }}
      onConfirm={() => {
        if (startAgainBusy) return;
        void confirmStartAgain();
      }}
    />
  );

  /* ----- empty story: chat intake */

  const storyForNow = storyForNowLine();

  if (showChatIntake) {
    return (
      <>
        {storyForNow ? (
          <div className="mx-auto max-w-6xl px-4 pt-3 sm:px-6">
            <ManifestForNowLine text={storyForNow.text} href={storyForNow.href} />
          </div>
        ) : null}
        <ManifestoStoryChatIntake
          store={store}
          onStoreChange={update}
          overflowMenu={storyOverflow}
          firstName={firstName}
          pronouns={storyPronouns}
          onWritten={() => {
            persistStoryPronounsIfNeeded(storyPronouns ?? "by_name");
            setStarted(true);
            setShowGuides(false);
            setStoryTab("narration");
          }}
          onUserMessage={onChatUserMessage}
          onWrite={() => {
            persistStoryPronounsIfNeeded(storyPronouns ?? "by_name");
            void openPrepareSheet();
          }}
        />
        {startAgainDialog}
        {prepareSheets}
      </>
    );
  }

  /* ----- a topic opened */

  if (openTopic) {
    return (
      <div className={(wide ? PAGE : PAGE_MOBILE).replace("pb-10", "pb-[72px]")}>
        {wide ? (
          <button
            type="button"
            onClick={() => setOpenTopic(null)}
            className="inline-flex w-fit cursor-pointer items-center gap-1 text-sm font-semibold text-accent-link transition-opacity hover:opacity-80"
          >
            <ChevronRight className="h-4 w-4 rotate-180" aria-hidden />
            Story
          </button>
        ) : null}
        <div className={wide ? "w-full max-w-[720px]" : ""}>
          <StoryTopicPage
            topicId={openTopic}
            notes={store.topicNotes}
            onEditStart={() => !guestStoryFinal(storeRef.current)}
            onSaveNote={saveTopicNote}
            onDeleteNote={deleteTopicNote}
            onAddMore={() => openAddChat(openTopic)}
          />
        </div>
        {prepareSheets}
      </div>
    );
  }

  /* ----- draft + narration (same page, tabbed) */

  const narrationSections = activeVersion
    ? versionSections(activeVersion)
    : [];
  const changedKeySet = new Set(drift.changedKeys);
  const promptLabelForSection = (section: StoryVersionSection): string => {
    if (section.promptId) {
      return (
        narrationPromptLabels.get(section.promptId) ||
        section.heading.trim() ||
        ""
      );
    }
    return section.heading.trim() || "Opening";
  };

  // Old free-text draft editor (superseded by Input blocks):
  // const paperDraft = (
  //   <Paper wide={wide} title="My life vision" hideHeader cardRef={writingCardRef}>
  //     <div className="relative">{editor}</div>
  //     {sectionBreakButton}
  //   </Paper>
  // );

  // Input by topic (consciously-story-by-topic): one row per core topic.
  const paperInput = (
    <div className="flex min-w-0 flex-1 flex-col gap-3">
      <StoryInputByTopicCard
        notes={store.topicNotes}
        onOpenTopic={(id) => setOpenTopic(id)}
        onAddTopic={(id) => openAddChat(id)}
      />
    </div>
  );

  // Old single "Your input" block (one long list of messages), replaced by topic rows:
  /*
  const paperInputLegacy = (
    <Paper
      wide={wide}
      title="Your input"
      variant="version"
      cardRef={writingCardRef}
      headerRight={
        wide
          ? `${inputBlocks.length} note${inputBlocks.length === 1 ? "" : "s"} · ${inputWords.toLocaleString()} words`
          : (
              <span className="text-xs text-muted">
                {inputBlocks.length} note{inputBlocks.length === 1 ? "" : "s"} ·{" "}
                {inputWords.toLocaleString()} words
              </span>
            )
      }
    >
      <div className="relative flex flex-col gap-5">
        <p className="text-[13px] text-muted">
          Your own words, as you said them. Narration is prepared from this.
        </p>
        {inputBlocks.length === 0 ? (
          <p className="text-sm text-foreground/80">Nothing here yet.</p>
        ) : null}
        {inputBlocks.map((block, i) => (
          <InputBlockEditor
            key={`input-${i}`}
            block={block}
            wide={wide}
            onChange={(text) => editInputBlock(block, text)}
            onDelete={() => deleteInputBlock(block)}
          />
        ))}
        <button
          type="button"
          onClick={addInputBlock}
          className="relative inline-flex h-7 w-fit cursor-pointer items-center gap-1.5 rounded-full border border-dashed px-3 text-xs font-semibold text-accent-link transition-opacity hover:opacity-80"
          style={{ borderColor: LIGHT }}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          Add more
        </button>
      </div>
    </Paper>
  );
  */

  const paperNarrationEmpty = (
    <Paper wide={wide} variant="version" title="Narration">
      <div className="flex flex-col items-start gap-3">
        <p className="font-display text-xl text-foreground" style={SERIF_DISPLAY}>
          Not prepared yet
        </p>
        <p className="max-w-md text-[15px] text-foreground/80">
          We’ll turn your input into a third-person story, grouped by topic,
          keeping everything you said.
        </p>
        <button
          type="button"
          // Was: onClick={() => void runPrepareFromInput()}
          onClick={() => void openPrepareSheet()}
          disabled={composing || !hasInput}
          className={`${BTN_PRIMARY} h-11`}
        >
          {composing ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Wand2 className="h-4 w-4" aria-hidden />
          )}
          {composeBusyLabel ?? "Prepare for narration"}
        </button>
        {!hasInput ? (
          <p className="text-[13px] text-muted">
            Add something to your input first.
          </p>
        ) : null}
      </div>
    </Paper>
  );

  // Narration by topic (consciously-story-by-topic §5): read-only sections,
  // play from any section, quiet "Prepare again" hint.
  const paperNarration =
    activeVersion ? (
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <StoryPrepareAgainHint
          staleTopicIds={staleTopicIds}
          onPrepareAgain={() => void openPrepareSheet()}
        />
        <StoryNarrationByTopicCard
          version={activeVersion}
          onPlaySection={(section) => playStoryFrom(section.promptId ?? null)}
        />
      </div>
    ) : null;

  // Old editable narration (NarrationSectionEditor) + input-changed banner. Narration
  // is read-only now; to change the story the user edits Input.
  /*
  const paperNarrationLegacy =
    activeVersion ? (
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {!wide && inputStale ? (
          <NarrationInputChangedBanner
            editedByHand={narrationEditedByHand}
            busyLabel={composeBusyLabel}
            onPrepare={() => void runPrepareFromInput()}
            wide={false}
          />
        ) : null}
        <Paper
          wide={wide}
          variant="version"
          title="My Life Vision"
          headerRight={
            wide
              ? `Third person · ${activeVersion.wordCount.toLocaleString()} words`
              : (
                  <span className="text-xs text-muted">
                    Third person · {activeVersion.wordCount.toLocaleString()}{" "}
                    words
                  </span>
                )
          }
        >
          <div className="relative flex flex-col gap-5">
            {wide && inputStale ? (
              <NarrationInputChangedBanner
                editedByHand={narrationEditedByHand}
                busyLabel={composeBusyLabel}
                onPrepare={() => void runPrepareFromInput()}
                wide
              />
            ) : null}
            {narrationSections.map((section) => {
              const key = storySectionKey(section);
              return (
                <NarrationSectionEditor
                  key={key}
                  section={section}
                  promptLabel={promptLabelForSection(section)}
                  outOfDate={false}
                  highlighted={highlightKeys.includes(key)}
                  wide={wide}
                  composing={composing}
                  onChange={(v) =>
                    update((s) =>
                      patchVersionSectionText(
                        s,
                        activeVersion.id,
                        section.promptId,
                        v,
                      ),
                    )
                  }
                  onUpdateSection={() => undefined}
                  sectionRef={(el) => {
                    if (el) sectionEls.current.set(key, el);
                    else sectionEls.current.delete(key);
                  }}
                />
              );
            })}
          </div>
        </Paper>
      </div>
    ) : null;
  */

  const sideColumn =
    storyTab === "narration" && activeVersion ? (
      <div ref={narrateRailRef} className="flex flex-col gap-3 scroll-mt-24">
        <ManifestoStoryNarrateRail
          store={store}
          version={activeVersion}
          firstName={firstName}
          onStoreChange={update}
          changedCount={changedCount}
          // Was: onUpdateFirst={() => runPrepareFromInput()}
          onUpdateFirst={() => openPrepareSheet()}
          onCardStateChange={setNarrationCardState}
        />
      </div>
    ) : null;
  // Old Input-side column (prompts / Raise cards) — no free-text editor any more:
  // <aside className="flex w-full flex-col gap-[14px] md:w-[320px] md:shrink-0">
  //   {raiseCard ?? promptsCardFor(false)}
  // </aside>

  const writingToolbar = (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {storyTabControl(false)}
        {/* How to write it — Input view is no longer the editor:
        {storyTab === "draft" ? howToButton("text-[13px]", "h-4 w-4") : null} */}
      </div>
      {/* Was: {prepareToolbarRight} — Prepare lives on Narration now (by topic). */}
      <div className="w-full">{topCardFooter}</div>
    </div>
  );

  const onPrepareGateAnother = async (id: string) => {
    const f = prepareGate?.findings.find((x) => x.id === id);
    if (!f || prepareAnotherBusyId) return;
    setPrepareAnotherBusyId(id);
    try {
      const suggestion = await requestLineAnother(f);
      if (suggestion == null) return;
      setPrepareGate((g) =>
        g
          ? {
              ...g,
              findings: g.findings.map((x) =>
                x.id === id ? withAnother({ ...x, level: f.level }, suggestion) : x,
              ),
            }
          : g,
      );
    } catch {
      /* keep prior suggestion */
    } finally {
      setPrepareAnotherBusyId(null);
    }
  };

  // Story no-ceiling: Before you narrate review commented out (kept for restore).
  const prepareCheckDialog = null;
  // const prepareCheckDialog = (
  //   <ManifestoStoryPrepareCheck
  //     open={Boolean(prepareGate)}
  //     wide={wide}
  //     level={raiseLevel}
  //     onLevel={changeRaiseLevel}
  //     ambition={prepareGate?.ambition ?? 0.4}
  //     findings={prepareGate?.findings ?? []}
  //     decisions={prepareDecisions}
  //     anotherBusyId={prepareAnotherBusyId}
  //     onClose={() => {
  //       setPrepareGate(null);
  //       setPrepareDecisions({});
  //     }}
  //     onDecide={(id, d) =>
  //       setPrepareDecisions((prev) => ({ ...prev, [id]: d }))
  //     }
  //     onLineLevel={setFindingLevel}
  //     onAnother={(id) => void onPrepareGateAnother(id)}
  //     onPrepareAsIs={() => void finishPrepareGate("leave")}
  //     onPrepareWithChanges={() => void finishPrepareGate("apply")}
  //   />
  // );

  if (wide) {
    return (
      <div className={PAGE.replace("pb-10", "pb-[72px]")}>
        <PageHeader
          words={meterWords}
          wide
          // Was: holdBackSubline={storyTab === "draft"} — "Don’t hold back…" moved off Input.
          showSubline={false}
          toolbar={writingToolbar}
          overflowMenu={storyOverflow}
        />
        {storyForNow ? (
          <ManifestForNowLine text={storyForNow.text} href={storyForNow.href} />
        ) : null}
        {inlineErrors}
        <div className="flex items-start gap-5">
          {storyTab === "narration"
            ? (paperNarration ?? paperNarrationEmpty)
            : paperInput}
          {sideColumn}
        </div>
        {floatingTools}
        {guidelinesModal}
        {prepareCheckDialog}
        {prepareSheets}
        {startAgainDialog}
      </div>
    );
  }

  /* ----- mobile */

  return (
    <div className={PAGE_MOBILE.replace("pb-10", "pb-[72px]")}>
      <PageHeader
        words={meterWords}
        wide={false}
        // Was: holdBackSubline={storyTab === "draft"} — "Don’t hold back…" moved off Input.
        showSubline={false}
        mobileTitleRight={null}
        overflowMenu={storyOverflow}
        mobileTabs={storyTabControl(true)}
        // Was: mobileFooter={prepareMobileFooter}
        mobileFooter={topCardFooter}
      />
      {storyForNow ? (
        <div className="px-4">
          <ManifestForNowLine text={storyForNow.text} href={storyForNow.href} />
        </div>
      ) : null}

      {storyTab === "draft" && !SHOW_LEGACY_DRAFT_EDITOR ? (
        <>
          {paperInput}
          {inlineErrors}
        </>
      ) : storyTab === "draft" ? (
        <>
          <div className={`${CARD} flex flex-col gap-2 px-4 py-3`}>
            <div className="flex items-center justify-between gap-3">
              <span className="font-ui text-[10px] font-semibold uppercase tracking-[1.4px] text-muted">
                Prompt
              </span>
              <button
                type="button"
                onClick={() => setPromptsSheet(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-accent-link transition-opacity hover:opacity-80"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                All prompts
              </button>
            </div>
            {mobilePrompt ? (
              <>
                <div
                  className={`flex items-start justify-between gap-3 transition-opacity duration-200 ${
                    mobileFade ? "opacity-0" : "opacity-100"
                  }`}
                >
                  <span
                    className="min-w-0 flex-1 font-display text-base leading-[1.4] text-foreground"
                    style={SERIF_TEXT}
                  >
                    <PromptText
                      prompt={mobilePrompt}
                      onTagClick={
                        mobilePrompt.refId
                          ? () => {
                              setFilterSafe(
                                mobilePrompt.bucket === "area"
                                  ? {
                                      kind: "area",
                                      refId: mobilePrompt.refId!,
                                    }
                                  : {
                                      kind: "value",
                                      refId: mobilePrompt.refId!,
                                    },
                              );
                              setPromptsSheet(true);
                            }
                          : undefined
                      }
                    />
                  </span>
                  <button
                    type="button"
                    onClick={() => insertPrompt(mobilePrompt)}
                    className="inline-flex h-[30px] shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border px-3 text-xs font-semibold text-foreground transition-opacity hover:opacity-90"
                    style={{
                      borderColor: LIGHT,
                      backgroundColor: "var(--accent-soft)",
                    }}
                  >
                    + Answer
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (unusedPrompts.length <= 1) return;
                    if (prefersReducedMotion()) {
                      setMobileSkip((n) => n + 1);
                      return;
                    }
                    setMobileFade(true);
                    window.setTimeout(() => {
                      setMobileSkip((n) => n + 1);
                      setMobileFade(false);
                    }, 160);
                  }}
                  className="w-fit cursor-pointer text-xs font-semibold text-accent-link transition-opacity hover:opacity-80"
                >
                  Skip
                </button>
              </>
            ) : (
              <p className="text-sm text-muted">Every prompt is in your story.</p>
            )}
          </div>

          {/* {paperDraft} — old editor card, replaced by paperInput */}
          {inlineErrors}
          {raise && !raiseSheet ? (
            <button
              type="button"
              onClick={() => setRaiseSheet(true)}
              className={`${BTN_OUTLINE} h-10 w-full`}
            >
              <Sparkles className="h-4 w-4" aria-hidden />
              Review {raise.findings.length} suggestions
            </button>
          ) : null}

          <BottomSheet
            open={promptsSheet}
            onClose={() => setPromptsSheet(false)}
            title="Prompts"
            top={150}
          >
            {promptsCardFor(true)}
          </BottomSheet>
          <BottomSheet
            open={raiseSheet && Boolean(raise)}
            onClose={() => setRaiseSheet(false)}
            title="Raise the ceiling"
            top={400}
            footer={
              raise ? (
                <>
                  <button
                    type="button"
                    onClick={useAll}
                    disabled={raise.findings.length === 0}
                    className={`${BTN_PRIMARY} h-[42px] flex-1`}
                  >
                    Use all {raise.findings.length}
                  </button>
                  <button
                    type="button"
                    onClick={clearRaise}
                    className={`${BTN_OUTLINE} h-[42px]`}
                  >
                    Done
                  </button>
                </>
              ) : null
            }
          >
            {raise ? (
              <RaiseSheetBody
                ambition={raise.ambition}
                level={raiseLevel}
                onLevel={changeRaiseLevel}
                findings={raise.findings}
                activeId={activeId}
                busyId={anotherBusyId}
                onSelect={selectFromList}
                onLineLevel={setFindingLevel}
                onUse={sheetUse}
                onAnother={(f) => void anotherSuggestion(f)}
                onKeep={sheetKeep}
              />
            ) : null}
          </BottomSheet>
          {floatingTools}
        </>
      ) : (
        <>
          {inlineErrors}
          {paperNarration ?? paperNarrationEmpty}
          <div className="flex flex-col gap-3">{sideColumn}</div>
        </>
      )}
      {guidelinesModal}
      {prepareCheckDialog}
      {prepareSheets}
      {startAgainDialog}
    </div>
  );
}
