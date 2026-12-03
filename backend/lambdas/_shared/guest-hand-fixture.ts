/**
 * Convert hand-authored sam-guest-fixture.json → seed payload shapes.
 * Dates: days_ago 1 = yesterday at seed time.
 */

import { readFileSync } from "fs";
import { join } from "path";
import { isoFromDayOffset, shiftAnchorYesterday } from "./guest-fixture-shift";
import {
  convertGuestHealSeed,
  loadGuestHealSeedFile,
} from "./guest-heal-seed-convert";

export type HandGuestFixture = {
  persona: { display_name: string; email?: string };
  people?: Record<string, unknown>;
  vision: { manifesto: string; values: string[] };
  life_areas: HandLifeArea[];
  /** Legacy Heal seed — superseded by guest-heal-seed.json (consciously-guest-heal-seed). */
  heal_items: HandHealItem[];
  journal_entries: HandJournalEntry[];
  gratitudes: HandGratitude[];
  story: { written: string; narration_voice?: string; listened?: number };
  chats: HandChat[];
  meditations: HandMeditation[];
  focus_sessions: HandFocus[];
  test_hooks?: string[];
};

type HandLifeArea = {
  id: string;
  name: string;
  dream: string;
  values?: string[];
  tracker: HandTrackerNode[];
};

type HandTrackerNode = {
  title: string;
  status: string;
  done_days_ago?: number;
  children?: HandTrackerNode[];
};

type HandHealItem = {
  id: string;
  title: string;
  kind: string;
  since_days_ago: number;
  theme?: string;
  thought?: {
    text: string;
    brought_up_by?: string;
    where_you_feel_it?: string;
    stops_you_from?: string;
  };
  how_you_see_it_now?: string;
  on_a_bad_day?: string;
  checkins?: { days_ago: number; value: number; label?: string }[];
  practices?: {
    practice: string;
    done_days_ago: number;
    result: string | null;
    before?: string;
    after?: string;
  }[];
  unsent_letter?: string;
};

type HandJournalEntry = {
  id: string;
  days_ago: number;
  time?: string;
  mood?: string;
  title: string;
  body: string;
  life_areas?: string[];
  heal?: string[];
  expected_themes?: string[];
};

type HandGratitude = {
  days_ago: number;
  items: string[];
};

type HandChat = {
  id: string;
  title: string;
  days_ago: number;
  messages: {
    role: "user" | "assistant";
    text: string;
    sources?: string[];
    actions?: { type: string; title: string; state?: string }[];
  }[];
};

type HandMeditation = {
  id: string;
  title: string;
  length_min: number;
  delivery?: string;
  created_days_ago: number;
  play_count: number;
  library_audio_hint: string;
  from_?: string;
};

type HandFocus = {
  days_ago: number;
  minutes: number;
  tracker_item: string;
  soundscape?: string;
};

export type ConvertedGuestSeed = {
  displayName: string;
  ideateStore: Record<string, unknown>;
  journalItems: Array<Record<string, unknown>>;
  chats: Array<Record<string, unknown>>;
  heal: Record<string, unknown>;
  focusSessions: Array<Record<string, unknown>>;
  meditations: HandMeditation[];
  expectedThemes: Record<string, string[]>;
  testHooks: string[];
  /** ISO country for Heal support (from guest-heal-seed account). */
  supportCountry?: string | null;
  /** UK nation (England / Scotland / …) for region-filtered services. */
  supportNation?: string | null;
};

function slugId(prefix: string, title: string, i: number): string {
  const s = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${prefix}-${s || "item"}-${i}`;
}

function mapStatus(raw: string): "not_started" | "doing" | "waiting" | "done" {
  const s = raw.trim().toLowerCase();
  if (s === "done") return "done";
  if (s === "doing") return "doing";
  if (s === "waiting") return "waiting";
  return "not_started";
}

function mapMood(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const s = raw.trim().toLowerCase();
  if (["calm", "good", "mixed", "low", "heavy"].includes(s)) return s;
  return undefined;
}

function mapHealType(kind: string): string {
  const k = kind.trim().toLowerCase();
  if (k.includes("break")) return "heartbreak";
  if (k.includes("grief")) return "grief";
  if (k.includes("belief") || k.includes("enough")) return "belief";
  if (k.includes("shame")) return "shame";
  if (k.includes("fear")) return "fear";
  if (k.includes("pattern")) return "pattern";
  return "other";
}

function mapPracticeId(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("friend")) return "friend";
  if (n.includes("question")) return "question_thought";
  if (n.includes("letter")) return "unsent_letter";
  if (n.includes("let it go") || n.includes("let go")) return "let_it_go";
  if (n.includes("write")) return "write15";
  return "question_thought";
}

function checkinLabelToScore(label: string | undefined, value: number): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    // Fixture uses 0–4 continuum; Heal store uses similar 0–4.
    return Math.max(0, Math.min(4, Math.round(value)));
  }
  const l = (label || "").toLowerCase();
  if (l.includes("bad day") && !l.includes("mostly")) return 0;
  if (l.includes("mostly bad")) return 1;
  if (l.includes("mixed")) return 2;
  if (l.includes("mostly good")) return 3;
  if (l.includes("good")) return 4;
  return 2;
}

function bodyToHtml(body: string): string {
  return body
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`)
    .join("");
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** days_ago 1 → dayOffset 0 (yesterday). */
function dayOffsetFromDaysAgo(daysAgo: number): number {
  return Math.max(0, Math.floor(daysAgo) - 1);
}

function parseTime(time: string | undefined): { hour: number; minute: number } {
  if (!time || !/^\d{1,2}:\d{2}$/.test(time)) return { hour: 9, minute: 15 };
  const [h, m] = time.split(":").map((x) => Number(x));
  return {
    hour: Math.min(23, Math.max(0, h || 9)),
    minute: Math.min(59, Math.max(0, m || 0)),
  };
}

function resolveGuestDataFile(name: string): string {
  const candidates = [
    // Bundled Lambda asset: index.js + guest-data/ sibling
    join(__dirname, "guest-data", name),
    // Local source: lambdas/_shared → ../../guest-data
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

export function loadHandGuestFixture(): HandGuestFixture {
  const path = resolveGuestDataFile("sam-guest-fixture.json");
  return JSON.parse(readFileSync(path, "utf8")) as HandGuestFixture;
}

export function convertHandGuestFixture(
  hand: HandGuestFixture,
  now = new Date(),
): ConvertedGuestSeed {
  const anchor = shiftAnchorYesterday(now);
  const createdFar = isoFromDayOffset(180, 10, 0, anchor);
  const nowIso = now.toISOString();

  // Current Heal shape (consciously-guest-heal-seed) replaces hand.heal_items.
  const healSeed = loadGuestHealSeedFile();
  if (healSeed.people_add && typeof healSeed.people_add === "object") {
    hand.people = {
      ...(hand.people ?? {}),
      ...healSeed.people_add,
    };
  }
  const { heal: healFromSeed, healTitleToId } = convertGuestHealSeed(
    healSeed,
    now,
  );

  const lifeAreaNameToId = new Map(
    hand.life_areas.map((a) => [a.name.trim().toLowerCase(), a.id] as const),
  );
  // Was: healTitleToId from hand.heal_items (legacy sam-guest-fixture Heal).

  const dreams = hand.life_areas.map((area) => ({
    id: area.id,
    title: area.name,
    state: "in_motion",
    createdAt: createdFar,
    updatedAt: createdFar,
    firstThought: area.dream,
    dreamText: area.dream,
    obstacleText: "",
    visionText: "",
    description: "",
    dreamReflectReply: "",
    obstacleExploreReply: "",
    visionBuildReply: "",
    dreamEntries: [],
    obstacleEntries: [],
    visionEntries: [],
    looseNotes: "",
    checkIns: [],
    insights: [],
    cardColor: null,
    meditationsGenerated: 0,
    completedAt: null,
  }));

  const trackerItems: Array<Record<string, unknown>> = [];
  let ti = 0;
  for (const area of hand.life_areas) {
    let sort = 1000;
    for (const node of area.tracker ?? []) {
      const parentId = slugId("trk", node.title, ti++);
      const parentDone =
        typeof node.done_days_ago === "number"
          ? isoFromDayOffset(dayOffsetFromDaysAgo(node.done_days_ago), 12, 0, anchor)
          : null;
      trackerItems.push({
        id: parentId,
        lifeAreaId: area.id,
        parentId: null,
        sortKey: String(sort),
        title: node.title,
        kind: "project",
        status: mapStatus(node.status),
        waitingOn: null,
        due: null,
        plan: null,
        pinned: false,
        completedAt: mapStatus(node.status) === "done" ? parentDone : null,
        createdAt: createdFar,
        updatedAt: createdFar,
        lastTouchedAt: createdFar,
      });
      sort += 100;
      let childSort = sort;
      for (const child of node.children ?? []) {
        const childId = slugId("trk", child.title, ti++);
        const childDone =
          typeof child.done_days_ago === "number"
            ? isoFromDayOffset(
                dayOffsetFromDaysAgo(child.done_days_ago),
                12,
                0,
                anchor,
              )
            : null;
        trackerItems.push({
          id: childId,
          lifeAreaId: area.id,
          parentId,
          sortKey: String(childSort),
          title: child.title,
          kind: "task",
          status: mapStatus(child.status),
          waitingOn: null,
          due: null,
          plan: null,
          pinned: false,
          completedAt: mapStatus(child.status) === "done" ? childDone : null,
          createdAt: createdFar,
          updatedAt: createdFar,
          lastTouchedAt: createdFar,
        });
        childSort += 10;
      }
      sort = childSort + 50;
    }
  }

  const valueTexts = [
    ...(hand.vision.values ?? []),
    ...hand.life_areas.flatMap((a) => a.values ?? []),
  ];
  const seenVal = new Set<string>();
  const values = valueTexts
    .map((t) => t.trim())
    .filter((t) => {
      const k = t.toLowerCase();
      if (!t || seenVal.has(k)) return false;
      seenVal.add(k);
      return true;
    })
    .map((text, i) => ({
      id: `val-${i}-${text.toLowerCase().replace(/\s+/g, "-").slice(0, 24)}`,
      text,
      createdAt: createdFar,
      updatedAt: createdFar,
    }));

  const ideateStore = {
    version: 1,
    updatedAt: nowIso,
    ideate: {
      v: 2,
      dreams,
      subtasks: [],
      todos: [],
      resistanceEntries: [],
      trackerItems,
    },
    visionBoard: { v: 1, items: [], selfReference: null },
    reflectionQuestions: { v: 1, questions: [] },
    values: { v: 1, values },
    manifesto: {
      v: 1,
      text: hand.vision.manifesto?.trim() || "",
      updatedAt: nowIso,
    },
    story: {
      v: 1,
      draft: hand.story?.written?.trim() || "",
      includeLifeAreas: true,
      includeValues: true,
      promptsDone: ["start-here"],
      versions: [],
      activeVersionId: null,
      storyOnPrint: {
        title: true,
        draft: true,
        lifeAreas: true,
        values: true,
      },
      raiseLocks: [],
      raiseAccepted: [],
      raiseHistory: [],
      settleInFirst: false,
      fadeOutAtEnd: true,
      reminderEnabled: false,
      reminderTime: "22:30",
      reminderLastFiredDate: null,
      listenCount:
        typeof hand.story?.listened === "number" ? hand.story.listened : 0,
      listenNights: [],
      chatIntake: null,
      updatedAt: nowIso,
    },
  };

  const expectedThemes: Record<string, string[]> = {};
  const journalItems: Array<Record<string, unknown>> = [];
  let listPosition = 0;

  const journalSource: HandJournalEntry[] = [
    ...(hand.journal_entries ?? []),
    ...(healSeed.journal_entries_add ?? []).map((e, i) => ({
      id: e.id?.trim() || `entry-heal-add-${String(i + 1).padStart(3, "0")}`,
      days_ago: e.days_ago,
      time: e.time,
      mood: e.mood,
      title: e.title,
      body: e.body,
      life_areas: e.life_areas,
      heal: e.heal,
      expected_themes: e.expected_themes,
    })),
  ];

  for (const e of journalSource) {
    const offset = dayOffsetFromDaysAgo(e.days_ago);
    const { hour, minute } = parseTime(e.time);
    const createdAt = isoFromDayOffset(offset, hour, minute, anchor);
    const lifeAreaIds = (e.life_areas ?? [])
      .map((n) => lifeAreaNameToId.get(n.trim().toLowerCase()))
      .filter((id): id is string => Boolean(id));
    const healIds = (e.heal ?? [])
      .map((n) => healTitleToId.get(n.trim().toLowerCase()))
      .filter((id): id is string => Boolean(id));
    if (Array.isArray(e.expected_themes) && e.expected_themes.length) {
      expectedThemes[e.id] = e.expected_themes.map((t) => t.trim()).filter(Boolean);
    }
    journalItems.push({
      id: e.id,
      createdAt,
      updatedAt: createdAt,
      title: e.title,
      contentHtml: bodyToHtml(e.body),
      mood: mapMood(e.mood) ?? null,
      kind: "freeform",
      ...(lifeAreaIds.length ? { lifeAreaIds } : {}),
      ...(healIds.length ? { healItemIds: healIds } : {}),
      listPosition: listPosition++,
    });
  }

  for (const g of hand.gratitudes ?? []) {
    const offset = dayOffsetFromDaysAgo(g.days_ago);
    const createdAt = isoFromDayOffset(offset, 21, 30, anchor);
    const id = `grat-${g.days_ago}`;
    const lines = (g.items ?? []).map((x) => String(x).trim()).filter(Boolean);
    journalItems.push({
      id,
      createdAt,
      updatedAt: createdAt,
      title: "Gratitudes",
      contentHtml: lines.map((l) => `<p>${escapeHtml(l)}</p>`).join(""),
      mood: "good",
      kind: "gratitude",
      gratitude: lines,
      listPosition: listPosition++,
    });
  }

  // Newest last for META activeEntryId preference — sort by createdAt
  journalItems.sort((a, b) =>
    String(a.createdAt).localeCompare(String(b.createdAt)),
  );
  journalItems.forEach((item, i) => {
    item.listPosition = i;
  });

  // Was: convert hand.heal_items (legacy checkins/practices/unsent_letter).
  // Now: guest-heal-seed.json via convertGuestHealSeed.
  const heal = healFromSeed;

  // Attach journal entry ids onto each Heal item.
  const healItems = Array.isArray(heal.items)
    ? (heal.items as Array<Record<string, unknown>>)
    : [];
  for (const item of healItems) {
    const id = typeof item.id === "string" ? item.id : "";
    if (!id) continue;
    item.journalEntryIds = journalItems
      .filter((j) => {
        const ids = j.healItemIds;
        return Array.isArray(ids) && ids.includes(id);
      })
      .map((j) => j.id as string);
  }

  const focusSessions = (hand.focus_sessions ?? []).map((s, i) => {
    const endedAt = isoFromDayOffset(
      dayOffsetFromDaysAgo(s.days_ago),
      15,
      0,
      anchor,
    );
    const started = new Date(endedAt);
    started.setMinutes(started.getMinutes() - Math.max(5, s.minutes));
    const area =
      hand.life_areas.find((a) =>
        JSON.stringify(a.tracker).includes(s.tracker_item),
      )?.id ?? hand.life_areas[0]?.id;
    return {
      id: `focus-${i}-${s.days_ago}`,
      startedAt: started.toISOString(),
      endedAt,
      status: "ended",
      plannedMinutes: s.minutes,
      elapsedSeconds: s.minutes * 60,
      lifeAreaId: area,
      note: s.tracker_item,
      goalsDone: [
        { id: `focus-${i}-g`, title: s.tracker_item, done: true },
      ],
    };
  });

  const chats = (hand.chats ?? []).map((c) => {
    const createdAt = isoFromDayOffset(
      dayOffsetFromDaysAgo(c.days_ago),
      16,
      0,
      anchor,
    );
    const messages = c.messages.map((m, i) => {
      const sources = (m.sources ?? []).map((raw, si) => {
        if (raw.startsWith("entry:")) {
          return {
            kind: "journal",
            id: `entry-${String(raw.slice(6)).padStart(3, "0")}`,
            label: raw,
          };
        }
        if (raw.startsWith("heal-")) {
          return { kind: "heal", id: raw, label: raw };
        }
        return { kind: "other", id: `${c.id}-src-${si}`, label: raw };
      });
      const actionResults = (m.actions ?? []).map((a, ai) => ({
        id: `${c.id}-act-${i}-${ai}`,
        name: a.type,
        ok: a.state === "created" || a.state === "done",
        title: a.title,
        state: a.state,
      }));
      return {
        id: `${c.id}-m${i}`,
        role: m.role,
        text: m.text,
        createdAt,
        ...(sources.length ? { sources } : {}),
        ...(actionResults.length ? { actionResults } : {}),
      };
    });
    return {
      id: c.id,
      title: c.title,
      createdAt,
      updatedAt: createdAt,
      messages,
    };
  });

  const supportCountry =
    typeof healSeed.account?.country === "string"
      ? healSeed.account.country.trim().toUpperCase() || null
      : null;
  const supportNation =
    typeof healSeed.account?.nation === "string"
      ? healSeed.account.nation.trim() || null
      : null;

  return {
    displayName: hand.persona.display_name || "Sam",
    ideateStore,
    journalItems,
    chats,
    heal,
    focusSessions,
    meditations: hand.meditations ?? [],
    expectedThemes,
    testHooks: [
      ...(hand.test_hooks ?? []),
      ...(healSeed.test_hooks_add ?? []),
    ],
    supportCountry,
    supportNation,
  };
}

export function meditationHintKeywords(hint: string): string[] {
  return hint
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
}
