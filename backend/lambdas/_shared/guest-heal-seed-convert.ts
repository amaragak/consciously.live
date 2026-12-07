/**
 * Convert guest-heal-seed.json (current Heal shape) → HealStoreV1-shaped seed blob.
 * (consciously-guest-heal-seed)
 */

import { readFileSync } from "fs";
import { join } from "path";
import { isoFromDayOffset, shiftAnchorYesterday } from "./guest-fixture-shift";
import {
  applyGuestHealCheckins,
  applyGuestHealFindingAgain,
  applyGuestHealSeedAdditions,
  loadGuestHealCheckins,
  loadGuestHealFindingAgain,
  loadGuestHealSeedAdditions,
} from "./guest-heal-seed-merge";

type MoodEvent = {
  days_ago: number;
  value: number;
  type: "changed" | "confirmed" | string;
  note?: string | null;
};

type FeelingSeed = {
  name: string;
  state: string;
  history?: { state: string; days_ago: number }[];
};

type FoundAgainSeed = {
  text: string;
  kind: "have" | "try" | string;
  checkins?: {
    days_ago: number;
    answers: Record<string, string>;
    note?: string | null;
  }[];
};

type ExerciseDoneSeed = {
  exercise: string;
  days_ago: number;
  saved_line?: string | null;
  to?: string | null;
  text?: string | null;
  kept?: boolean;
};

type TalkTurn = { role: "user" | "assistant"; text: string };

export type GuestHealSeedFile = {
  /** Support directory country for the guest account (heal-support-bottom-v2). */
  account?: {
    country?: string;
    nation?: string;
  };
  people_add?: Record<string, string>;
  heal_items: Array<{
    id: string;
    title: string;
    kind: string;
    when_label?: string;
    created_days_ago: number;
    /** Life-area colour id (consciously-heal-item-colours-v2). */
    color?: string;
    sensitive?: boolean;
    what_you_said?: string;
    thought?: string;
    status?: string;
    rested_days_ago?: number;
    line_to_keep?: string | null;
    journal_theme_key?: string;
    default_destination?: {
      life_area?: string;
      tracker_item?: string;
    };
    mood?: {
      question?: string;
      ends?: string[];
      /** Continuum mids (positions 2–4). */
      mids?: string[];
      events?: MoodEvent[];
    };
    feelings_to_find_again?: FeelingSeed[];
    found_again_in?: FoundAgainSeed[];
    next_steps?: Array<{
      text: string;
      done_days_ago?: number | null;
      when?: string;
      destination?: {
        life_area?: string;
        tracker_item?: string;
      } | null;
    }>;
    exercises_done?: ExerciseDoneSeed[];
    unsent_letter?: string | null;
    hard_day_letter?: {
      written_by: "user" | "ai";
      written_days_ago: number;
      text: string;
    } | null;
    small_wins?: Array<{ text: string; days_ago: number }>;
    what_youve_lost?: string[];
    talk_it_through?: { days_ago: number; messages: TalkTurn[] }[];
    support_situation?: string;
  }>;
  journal_entries_add?: Array<{
    id?: string;
    days_ago: number;
    time?: string;
    mood?: string;
    title: string;
    body: string;
    life_areas?: string[];
    heal?: string[];
    expected_themes?: string[];
  }>;
  test_hooks_add?: string[];
  /** Theme patches for might-be-related (consciously-heal-small-wins-seed). */
  _theme_patches?: Array<{ days_ago: number; title: string; theme: string }>;
};

/**
 * Continuum 1–5 (seed) → stored check-in scores (2/4/5/7/9).
 * Seed 1 = low/worst end; seed 5 = high/best. Never invert for carrying-it.
 */
const CONTINUUM_SCORES = [2, 4, 5, 7, 9] as const;

function dayOffsetFromDaysAgo(daysAgo: number): number {
  return Math.max(0, Math.floor(daysAgo) - 1);
}

function moodValueToScore(value: number): number {
  const i = Math.max(1, Math.min(5, Math.round(value))) - 1;
  return CONTINUUM_SCORES[i]!;
}

function mapHealType(kind: string, sensitive: boolean): string {
  const k = kind.trim().toLowerCase();
  if (k === "assault") return "assault";
  if (k === "abuse") return "abuse";
  if (k === "illness") return "illness";
  if (k === "loss" || k.includes("grief")) return sensitive ? "loss" : "grief";
  if (k.includes("break")) return "heartbreak";
  if (k.includes("self-doubt") || k.includes("self_doubt") || k.includes("doubt"))
    return "self_doubt";
  if (k.includes("worry")) return "worry";
  if (k.includes("belief") || k.includes("enough")) return "self_doubt";
  if (k.includes("shame")) return "shame";
  if (k.includes("fear")) return "fear";
  if (k.includes("pattern")) return "pattern";
  if (k.includes("regret")) return "regret";
  // Was: Anything else → other. Kindless when nothing fits (heal-kinds-chip).
  return "other";
}

function mapFeelingState(raw: string): "not_yet" | "coming_back" | "back" {
  const s = raw.trim().toLowerCase();
  if (s.includes("back") && !s.includes("coming")) return "back";
  if (s.includes("coming")) return "coming_back";
  return "not_yet";
}

function mapQualityAnswer(raw: string): "no" | "a_bit" | "yes" | null {
  const s = raw.trim().toLowerCase();
  if (s === "no") return "no";
  if (s === "yes") return "yes";
  if (s.includes("bit") || s === "a bit") return "a_bit";
  return null;
}

function mapPracticeId(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("friend")) return "friend";
  if (n.includes("question")) return "question_thought";
  if (n.includes("letter")) return "unsent_letter";
  if (n.includes("let it go") || n.includes("let go")) return "let_it_go";
  if (n.includes("write")) return "write15";
  if (n.includes("then")) return "then_and_now";
  return "question_thought";
}

function titleSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

function resolveGuestDataFile(name: string): string {
  const candidates = [
    join(__dirname, "guest-data", name),
    join(__dirname, "../../guest-data", name),
  ];
  for (const p of candidates) {
    try {
      readFileSync(p, "utf8");
      return p;
    } catch {
      /* try next */
    }
  }
  return candidates[0]!;
}

export function loadGuestHealSeedFile(): GuestHealSeedFile {
  const path = resolveGuestDataFile("guest-heal-seed.json");
  let base = JSON.parse(readFileSync(path, "utf8")) as GuestHealSeedFile;
  const additions = loadGuestHealSeedAdditions();
  if (additions) base = applyGuestHealSeedAdditions(base, additions);
  const checkins = loadGuestHealCheckins();
  if (checkins) base = applyGuestHealCheckins(base, checkins);
  const findingAgain = loadGuestHealFindingAgain();
  if (findingAgain) base = applyGuestHealFindingAgain(base, findingAgain);
  return base;
}

export function convertGuestHealSeed(
  seed: GuestHealSeedFile,
  now = new Date(),
): {
  heal: Record<string, unknown>;
  healTitleToId: Map<string, string>;
} {
  const anchor = shiftAnchorYesterday(now);
  const healItems: Record<string, unknown>[] = [];
  const checkins: Record<string, unknown>[] = [];
  const moodConfirms: Record<string, unknown>[] = [];
  const practiceRuns: Record<string, unknown>[] = [];
  const entries: Record<string, unknown>[] = [];
  const actions: Record<string, unknown>[] = [];
  const qualityCheckins: Record<string, unknown>[] = [];
  const qualityStateHistory: Record<string, unknown>[] = [];
  const smallWins: Record<string, unknown>[] = [];
  const findingEntries: Record<string, unknown>[] = [];
  const healTitleToId = new Map<string, string>();

  for (const h of seed.heal_items ?? []) {
    healTitleToId.set(h.title.trim().toLowerCase(), h.id);
    const sensitive = h.sensitive === true;
    const createdOffset = dayOffsetFromDaysAgo(h.created_days_ago);
    const createdAt = isoFromDayOffset(createdOffset, 11, 0, anchor);
    const type = mapHealType(h.kind, sensitive);

    const qualities = (h.feelings_to_find_again ?? []).map((f, i) => ({
      id: `${h.id}-q-${i}`,
      label: f.name,
      labelOwn: null as string | null,
    }));
    const qualityByName = new Map(
      qualities.map((q) => [q.label.trim().toLowerCase(), q.id] as const),
    );

    for (const f of h.feelings_to_find_again ?? []) {
      const qid = qualityByName.get(f.name.trim().toLowerCase());
      if (!qid) continue;
      for (const [hi, row] of (f.history ?? []).entries()) {
        qualityStateHistory.push({
          id: `${qid}-st-${hi}`,
          itemId: h.id,
          qualityId: qid,
          state: mapFeelingState(row.state),
          createdAt: isoFromDayOffset(
            dayOffsetFromDaysAgo(row.days_ago),
            19,
            0,
            anchor,
          ),
        });
      }
      // Ensure current state is present as latest if history empty.
      if (!(f.history ?? []).length) {
        qualityStateHistory.push({
          id: `${qid}-st-cur`,
          itemId: h.id,
          qualityId: qid,
          state: mapFeelingState(f.state),
          createdAt,
        });
      }
    }

    const fillItIdeas = (h.found_again_in ?? []).map((idea, i) => {
      const ideaId = `${h.id}-idea-${i}`;
      for (const [ci, c] of (idea.checkins ?? []).entries()) {
        const answers: Record<string, string> = {};
        for (const [feelName, ans] of Object.entries(c.answers ?? {})) {
          const qid = qualityByName.get(feelName.trim().toLowerCase());
          const mapped = mapQualityAnswer(ans);
          if (qid && mapped) answers[qid] = mapped;
        }
        qualityCheckins.push({
          id: `${ideaId}-qc-${ci}`,
          itemId: h.id,
          ideaId,
          answers,
          note: c.note?.trim() || null,
          createdAt: isoFromDayOffset(
            dayOffsetFromDaysAgo(c.days_ago),
            20,
            15,
            anchor,
          ),
        });
      }
      return {
        id: ideaId,
        text: idea.text,
        textOwn: null as string | null,
        summary: null as string | null,
        kind: idea.kind === "try" ? "to_try" : "already",
        qualityIds: [] as string[],
        createdAt,
      };
    });

    for (const [ai, step] of (h.next_steps ?? []).entries()) {
      const doneAt =
        typeof step.done_days_ago === "number"
          ? isoFromDayOffset(
              dayOffsetFromDaysAgo(step.done_days_ago),
              17,
              0,
              anchor,
            )
          : null;
      const actionId = `${h.id}-step-${ai}`;
      const whenRaw = (step.when || "").toLowerCase();
      actions.push({
        id: actionId,
        itemId: h.id,
        text: step.text,
        textOwn: null,
        done: doneAt != null,
        trackerItemId: null,
        createdAt,
        sortOrder: ai,
        doneAt,
        feelAfter: null,
        checkinId: null,
        journalEntryId: null,
        trackerParentId: null,
        when: whenRaw.includes("week") ? "this_week" : "this_month",
        destination: step.destination
          ? {
              // Resolved to ids in guest-hand-fixture after life areas exist.
              // Ignore tracker_item — life area only (steps-tracker-fix-v2).
              // Was: kind tracker_item when step.destination.tracker_item set.
              kind: step.destination.life_area ? "life_area" : "heal_only",
              lifeAreaId: step.destination.life_area || null,
              trackerItemId: null,
              _seedLifeArea: step.destination.life_area || null,
              // Was: _seedTrackerTitle from tracker_item.
              // _seedTrackerTitle: step.destination.tracker_item || null,
            }
          : null,
        _seedDestLifeArea: step.destination?.life_area || null,
        // Was: _seedDestTracker: step.destination?.tracker_item || null,
      });
      if (doneAt) {
        smallWins.push({
          id: `${actionId}-win`,
          itemId: h.id,
          text: step.text,
          at: doneAt,
          fromActionId: actionId,
          fromFindingId: actionId,
          createdAt: doneAt,
        });
      } else {
        // Open next step → To try finding entry (consciously-heal-finding-again).
        findingEntries.push({
          id: actionId,
          itemId: h.id,
          text: step.text,
          textOwn: null,
          summary: null,
          status: "to_try",
          when: whenRaw.includes("week") ? "this_week" : "this_month",
          destination: step.destination
            ? {
                kind: step.destination.life_area ? "life_area" : "heal_only",
                lifeAreaId: step.destination.life_area || null,
                trackerItemId: null,
                _seedLifeArea: step.destination.life_area || null,
              }
            : null,
          trackerItemId: null,
          trackerParentId: null,
          createdAt,
          doneAt: null,
          sortOrder: ai,
          pendingCheckIn: false,
          feelingIds: [] as string[],
        });
      }
    }

    // Places → finding entries (status + feelingIds from check-ins).
    for (const [ii, idea] of (sensitive ? [] : fillItIdeas).entries()) {
      const ideaId = String(idea.id);
      const qcs = qualityCheckins.filter(
        (row) =>
          (row as { ideaId?: string }).ideaId === ideaId &&
          (row as { itemId?: string }).itemId === h.id,
      );
      let status: "to_try" | "worked" | "didnt_work" = "to_try";
      if (idea.kind === "to_try" && !qcs.length) {
        status = "to_try";
      } else if (!qcs.length) {
        status = "worked";
      } else {
        const anyPositive = qcs.some((row) =>
          Object.values(
            (row as { answers?: Record<string, string> }).answers ?? {},
          ).some((a) => a === "yes" || a === "a_bit"),
        );
        status = anyPositive ? "worked" : "didnt_work";
      }
      const feelingIds = new Set<string>();
      for (const row of qcs) {
        for (const [qid, a] of Object.entries(
          (row as { answers?: Record<string, string> }).answers ?? {},
        )) {
          if (a === "yes" || a === "a_bit") feelingIds.add(qid);
        }
      }
      findingEntries.push({
        id: ideaId,
        itemId: h.id,
        text: idea.text,
        textOwn: idea.textOwn,
        summary: idea.summary,
        status,
        when: "this_week",
        destination: null,
        trackerItemId: null,
        trackerParentId: null,
        createdAt: idea.createdAt,
        doneAt: status === "to_try" ? null : idea.createdAt,
        sortOrder: 100 + ii,
        pendingCheckIn: false,
        feelingIds: [...feelingIds],
      });
    }

    let thenAndNowText: string | null = null;
    let thenAndNowAt: string | null = null;
    let lastPracticeResult: string | null = null;
    let lastPracticeResultAt: string | null = null;

    for (const [pi, p] of (h.exercises_done ?? []).entries()) {
      const practiceId = mapPracticeId(p.exercise);
      const completedAt = isoFromDayOffset(
        dayOffsetFromDaysAgo(p.days_ago),
        18,
        0,
        anchor,
      );
      const resultText =
        (p.saved_line || p.text || "").trim() ||
        (practiceId === "unsent_letter" ? (p.text || "").trim() : "");
      practiceRuns.push({
        id: `${h.id}-pr-${pi}`,
        itemId: h.id,
        practiceId,
        completedAt,
        resultText,
        resultLabel: p.exercise,
        checkinBefore: null,
        checkinAfter: null,
        messages: [],
      });
      if (practiceId === "then_and_now" && resultText) {
        thenAndNowText = resultText;
        thenAndNowAt = completedAt;
      }
      if (resultText) {
        lastPracticeResult = resultText;
        lastPracticeResultAt = completedAt;
      }
      if (
        practiceId === "unsent_letter" &&
        p.kept !== false &&
        (p.text || h.unsent_letter)
      ) {
        entries.push({
          id: `${h.id}-letter-${pi}`,
          itemId: h.id,
          kind: "letter",
          promptKey: null,
          exerciseId: null,
          text: (p.text || h.unsent_letter || "").trim(),
          letterTo: (p.to || "").trim() || null,
          perspectives: [],
          createdAt: completedAt,
        });
      }
    }

    if (h.unsent_letter?.trim() && !entries.some((e) => e.itemId === h.id && e.kind === "letter")) {
      entries.push({
        id: `${h.id}-letter`,
        itemId: h.id,
        kind: "letter",
        promptKey: null,
        exerciseId: null,
        text: h.unsent_letter.trim(),
        letterTo: null,
        letterSource: null,
        perspectives: [],
        createdAt,
      });
    }

    if (h.hard_day_letter?.text?.trim()) {
      const writtenAt = isoFromDayOffset(
        dayOffsetFromDaysAgo(h.hard_day_letter.written_days_ago),
        21,
        0,
        anchor,
      );
      entries.push({
        id: `${h.id}-hard-day-letter`,
        itemId: h.id,
        kind: "letter",
        promptKey: "hard_day_letter",
        exerciseId: null,
        text: h.hard_day_letter.text.trim().includes("<")
          ? h.hard_day_letter.text.trim()
          : `<p>${h.hard_day_letter.text
              .trim()
              .split(/\n\n/)
              .map((p) => p.replace(/\n/g, "<br/>"))
              .join("</p><p>")}</p>`,
        letterTo: "You, on a hard day",
        letterSource: h.hard_day_letter.written_by === "ai" ? "ai" : "user",
        perspectives: [],
        createdAt: writtenAt,
      });
    }

    for (const [wi, win] of (h.small_wins ?? []).entries()) {
      const at = isoFromDayOffset(
        dayOffsetFromDaysAgo(win.days_ago),
        16,
        0,
        anchor,
      );
      smallWins.push({
        id: `${h.id}-uwin-${wi}`,
        itemId: h.id,
        text: win.text,
        at,
        fromActionId: null,
        createdAt: at,
      });
    }

    for (const ev of h.mood?.events ?? []) {
      const at = isoFromDayOffset(
        dayOffsetFromDaysAgo(ev.days_ago),
        20,
        0,
        anchor,
      );
      const score = moodValueToScore(ev.value);
      if (ev.type === "confirmed") {
        moodConfirms.push({
          id: `${h.id}-mc-${ev.days_ago}`,
          itemId: h.id,
          score,
          createdAt: at,
        });
      } else {
        checkins.push({
          id: `${h.id}-c-${ev.days_ago}`,
          itemId: h.id,
          score,
          note: ev.note?.trim() || null,
          createdAt: at,
        });
      }
    }

    const talk = [...(h.talk_it_through ?? [])].sort(
      (a, b) => a.days_ago - b.days_ago,
    );
    const setupMessages =
      talk.length > 0
        ? talk[talk.length - 1]!.messages.map((m) => ({
            role: m.role,
            text: m.text,
          }))
        : [];

    const lostFeelings = (h.what_youve_lost ?? []).map((text, i) => ({
      id: `${h.id}-lost-${i}`,
      text,
      createdAt,
    }));

    const whenLabel = (h.when_label || "").trim();
    const resting =
      (h.status || "").toLowerCase() === "resting" ||
      (h.status || "").toLowerCase() === "at_peace";
    const restedAt =
      resting && typeof h.rested_days_ago === "number"
        ? isoFromDayOffset(
            dayOffsetFromDaysAgo(h.rested_days_ago),
            12,
            0,
            anchor,
          )
        : null;
    const thoughtText = (h.thought || "").trim();
    const happenedText = (h.what_you_said || "").trim();
    const ends = h.mood?.ends ?? [];
    const checkInLeft =
      typeof ends[0] === "string" && ends[0].trim() ? ends[0].trim() : null;
    const checkInRight =
      typeof ends[1] === "string" && ends[1].trim() ? ends[1].trim() : null;
    const rawMids = (h.mood?.mids ?? [])
      .map((m) => (typeof m === "string" ? m.trim() : ""))
      .filter(Boolean);
    const checkInMids: [string, string, string] | null =
      rawMids.length >= 3
        ? [rawMids[0]!, rawMids[1]!, rawMids[2]!]
        : checkInLeft && checkInRight
          ? ["Still often", "Mixed", "Less often"]
          : null;

    healItems.push({
      id: h.id,
      type,
      title: h.title,
      urlSlug: titleSlug(h.title),
      urlSlugHistory: [],
      since: createdAt,
      sinceApprox: whenLabel || null,
      photoId: null,
      aboutText: happenedText,
      seeingText: "",
      angleQuestions: [],
      canDo: null,
      sourceObstacleId: null,
      linkedObstacles: [],
      askedQuestions: [],
      aboutUpdatedAt: createdAt,
      aboutPerspectives: [],
      linkedLifeAreaIds: [],
      linkedValueIds: [],
      valuesAction: null,
      status: resting ? "at_peace" : "active",
      restedAt,
      restLine: h.line_to_keep?.trim() || null,
      aiEnabled: true,
      createdAt,
      updatedAt: createdAt,
      journalEntryIds: [],
      meditationBuiltAt: null,
      riskAt: null,
      heavyNudgeDismissedAt: null,
      write15Days: [],
      journalThemeKey: h.journal_theme_key?.trim() || null,
      thoughtBehind:
        happenedText || thoughtText
          ? {
              thought: thoughtText,
              whatHappened: happenedText,
              broughtUpBy: "",
              whereYouFeelIt: "",
              stopsYouFrom: "",
              whoYouWereThen: "",
              whatYouDidntKnow: "",
              whatYouMiss: "",
              whatYouDont: "",
              whatYouWantToKeep: "",
              whereBeliefFrom: "",
              updatedAt: createdAt,
              history: {},
              wording: {},
            }
          : null,
      setupMessages,
      setupAt: setupMessages.length ? createdAt : null,
      setupReopenedAt: null,
      releasedOfferDismissedAt: null,
      lastPracticeResult,
      lastPracticeResultAt,
      thenAndNowText,
      thenAndNowAt,
      useOwnWords: false,
      qualities: sensitive ? [] : qualities,
      whatItMeantText: null,
      whatItMeantTextOwn: null,
      fillItIdeas: sensitive ? [] : fillItIdeas,
      sensitive,
      switchedFromSensitive: false,
      lostFeelings: sensitive ? lostFeelings : [],
      supportSexual: false,
      nextStepsGoTo: h.default_destination
        ? {
            // Ignore tracker_item — life area only (steps-tracker-fix-v2).
            // Was: kind tracker_item when default_destination.tracker_item set.
            kind: h.default_destination.life_area ? "life_area" : "heal_only",
            lifeAreaId: h.default_destination.life_area || null,
            trackerItemId: null,
            _seedLifeArea: h.default_destination.life_area || null,
            // Was: _seedTrackerTitle: h.default_destination.tracker_item || null,
          }
        : null,
      hardDayLetterNotNowAt: null,
      checkInLeft,
      checkInRight,
      checkInMids,
      colorId: (() => {
        const c = (h.color ?? "").trim().toLowerCase();
        const ok = [
          "mist",
          "lavender",
          "teal",
          "blush",
          "clay",
          "butter",
          "stone",
          "sage",
        ] as const;
        return (ok as readonly string[]).includes(c) ? c : "mist";
      })(),
    });
  }

  // What helps from findingEntries (consciously-heal-what-helps).
  // Same rules as client migrateWhatHelpsFromFindings.
  const { helpThings, helpTries, smallWins: winsOut } =
    convertFindingsToWhatHelps(findingEntries, smallWins);

  return {
    healTitleToId,
    heal: {
      v: 1,
      items: healItems,
      entries,
      checkins,
      moodConfirms,
      qualityCheckins,
      qualityStateHistory,
      practiceDrafts: [],
      practiceRuns,
      reframes: [],
      manifestLinks: [],
      updates: [],
      views: [],
      exercises: [],
      actions,
      smallWins: winsOut,
      // Kept for client one-time migrate / legacy readers.
      findingEntries,
      helpThings,
      helpTries,
      photos: {},
      shareWithChat: false,
      shareWithInsights: false,
    },
  };
}

type FindingRow = {
  id: string;
  itemId: string;
  text: string;
  status: string;
  when?: string | null;
  feelingIds?: string[];
  createdAt: string;
  doneAt?: string | null;
  pendingCheckIn?: boolean;
};

/** Mirror of frontend migrateWhatHelpsFromFindings for guest seed. */
function convertFindingsToWhatHelps(
  findingEntries: Record<string, unknown>[],
  smallWinsIn: Record<string, unknown>[],
): {
  helpThings: Record<string, unknown>[];
  helpTries: Record<string, unknown>[];
  smallWins: Record<string, unknown>[];
} {
  const findings = findingEntries as FindingRow[];
  const helpThings: Record<string, unknown>[] = [];
  const helpTries: Record<string, unknown>[] = [];
  const smallWins = [...smallWinsIn];
  if (!findings.length) return { helpThings, helpTries, smallWins };

  const byItem = new Map<string, FindingRow[]>();
  for (const e of findings) {
    const list = byItem.get(e.itemId) ?? [];
    list.push(e);
    byItem.set(e.itemId, list);
  }

  const overlap = (a: string[], b: string[]) =>
    a.some((id) => b.includes(id));

  let thingSeq = 0;
  let trySeq = 0;
  let winSeq = 0;

  for (const [itemId, entries] of byItem) {
    const worked = entries.filter((e) => e.status === "worked");
    const open = entries.filter((e) => e.status === "to_try");
    const failed = entries.filter((e) => e.status === "didnt_work");
    const itemThings: Array<{
      id: string;
      feelingIds: string[];
    }> = [];

    for (const e of worked) {
      const id = `help-seed-${++thingSeq}`;
      const feelingIds = e.feelingIds ?? [];
      itemThings.push({ id, feelingIds });
      helpThings.push({
        id,
        itemId,
        text: (e.text || "").trim(),
        feelingIds,
        createdAt: e.createdAt,
        sortOrder: itemThings.length - 1,
      });
    }

    const bestThing = (feelingIds: string[]) => {
      if (!itemThings.length) return null;
      const hit = itemThings.find((t) =>
        overlap(t.feelingIds, feelingIds),
      );
      return hit ?? itemThings[0] ?? null;
    };

    for (const e of open) {
      const fit = bestThing(e.feelingIds ?? []);
      if (fit) {
        helpTries.push({
          id: `htry-seed-${++trySeq}`,
          itemId,
          thingId: fit.id,
          text: (e.text || "").trim(),
          when:
            e.when === "this_month"
              ? "this_month"
              : e.when === "this_week"
                ? "this_week"
                : "none",
          status: "to_try",
          triedAt: null,
          createdAt: e.createdAt,
          sortOrder: helpTries.filter(
            (t) => (t as { thingId?: string }).thingId === fit.id,
          ).length,
          pendingDidItHelp: e.pendingCheckIn === true,
        });
      } else {
        const id = `help-seed-${++thingSeq}`;
        const feelingIds = e.feelingIds ?? [];
        itemThings.push({ id, feelingIds });
        helpThings.push({
          id,
          itemId,
          text: (e.text || "").trim(),
          feelingIds,
          createdAt: e.createdAt,
          sortOrder: itemThings.length - 1,
        });
      }
    }

    for (const e of failed) {
      const fit = bestThing(e.feelingIds ?? []);
      if (fit) {
        helpTries.push({
          id: `htry-seed-${++trySeq}`,
          itemId,
          thingId: fit.id,
          text: (e.text || "").trim(),
          when: "none",
          status: "didnt_help",
          triedAt: e.doneAt || e.createdAt,
          createdAt: e.createdAt,
          sortOrder: helpTries.filter(
            (t) => (t as { thingId?: string }).thingId === fit.id,
          ).length,
          pendingDidItHelp: false,
        });
      } else {
        const text = (e.text || "").trim();
        if (
          text &&
          !smallWins.some(
            (w) =>
              (w as { itemId?: string }).itemId === itemId &&
              String((w as { text?: string }).text || "")
                .trim()
                .toLowerCase() === text.toLowerCase(),
          )
        ) {
          smallWins.push({
            id: `win-seed-help-${++winSeq}`,
            itemId,
            text,
            at: e.doneAt || e.createdAt,
            fromActionId: null,
            fromFindingId: e.id,
            createdAt: e.createdAt,
          });
        }
      }
    }
  }

  return { helpThings, helpTries, smallWins };
}
