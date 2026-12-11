/**
 * Shared guest account (guest@consciously.live) — client helpers.
 *
 * Everyone who opens the app signed out lands in one read-only guest account.
 * The server refuses guest writes and AI calls; the client mirrors that by
 * opening the sign-up sheet instead of starting the action, keeping anything a
 * visitor types on this device only, and carrying journal drafts into a real
 * account after sign-up (consciously-guest-account-v4).
 */

import { useSyncExternalStore } from "react";
import {
  getMedimadeSessionEmail,
  getMedimadeSessionUserId,
  isDemoGuestAccountEmail,
  isMedimadeSessionActive,
} from "@/lib/auth-session";
import { rememberAuthNext, safeAuthNext } from "@/lib/app-routes";

/* ------------------------------------------------------------------ */
/* Session                                                             */
/* ------------------------------------------------------------------ */

/**
 * True for guest@ / guestNN@consciously.live. Logging in to guest@ with its
 * password is also a guest session — the flag is the account, not the route.
 */
export function isSharedGuestSession(): boolean {
  return isDemoGuestAccountEmail(getMedimadeSessionEmail());
}

function subscribeSession(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener("medimade-session-changed", onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener("medimade-session-changed", onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Reactive `isSharedGuestSession()` for components. */
export function useSharedGuestSession(): boolean {
  return useSyncExternalStore(
    subscribeSession,
    () => isSharedGuestSession(),
    () => false,
  );
}

/* ------------------------------------------------------------------ */
/* Billing copy (consciously-guest-subscribe)                          */
/* ------------------------------------------------------------------ */

/** Single source for guest sheet / Create account monthly price display. */
export const MONTHLY_PRICE_DISPLAY = "£X.XX";

/**
 * Was (consciously-guest-account-v4): trial flag drove "Sign up" vs "Start trial".
 * There is no free trial — creating an account means subscribing monthly.
 * export const GUEST_TRIAL_AVAILABLE = false;
 */
/* Trial logic removed — use MONTHLY_PRICE_DISPLAY + Subscribe copy. */

/* ------------------------------------------------------------------ */
/* Local-storage keys (device only, never account-scoped)             */
/* ------------------------------------------------------------------ */

/** Welcome modal closed once on this device — never shown again. */
export const GUEST_WELCOME_SEEN_KEY = "mm_guest_welcome_seen_v1";
/** Guest drafts bag — survives the guest → real account switch. */
export const GUEST_DRAFTS_KEY = "mm_guest_drafts_v1";

/**
 * Local calendar date (YYYY-MM-DD) this device first opened the guest account.
 * Stored beside the welcome flag; never changes afterwards. Sent to the API as
 * `X-Guest-First-Launch` so the server can show guest dates as recent
 * (consciously-guest-recent-dates-v3). The client never shifts dates itself.
 */
export const GUEST_FIRST_LAUNCH_KEY = "mm_guest_first_launch_v1";

function localCalendarDate(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** First-launch date (local calendar). Set to today once if missing, then fixed. */
export function getGuestFirstLaunchDate(): string {
  const today = localCalendarDate();
  if (typeof window === "undefined") return today;
  try {
    const existing = window.localStorage.getItem(GUEST_FIRST_LAUNCH_KEY)?.trim();
    if (existing && /^\d{4}-\d{2}-\d{2}$/.test(existing)) return existing;
    window.localStorage.setItem(GUEST_FIRST_LAUNCH_KEY, today);
  } catch {
    /* storage unavailable — fall back to today */
  }
  return today;
}

/** Make sure the first-launch date exists before any API call. */
export function ensureGuestFirstLaunchDate(): void {
  getGuestFirstLaunchDate();
}

export function hasSeenGuestWelcome(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(GUEST_WELCOME_SEEN_KEY) === "1";
  } catch {
    return true;
  }
}

export function markGuestWelcomeSeen(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GUEST_WELCOME_SEEN_KEY, "1");
  } catch {
    /* */
  }
}

/* ------------------------------------------------------------------ */
/* Sign-up hand-off                                                    */
/* ------------------------------------------------------------------ */

type GuestNavigator = (to: string) => void;
let guestNavigator: GuestNavigator | null = null;

/** AppChrome registers the router so helpers can navigate without hooks. */
export function registerGuestNavigator(fn: GuestNavigator | null): void {
  guestNavigator = fn;
}

/**
 * Guest Create account screen (consciously-guest-subscribe). Was: `/login`
 * email-first sign-up. `next` is where to land after auth / onboarding / draft
 * restore.
 */
export function guestSignUpHref(next?: string): string {
  const safe = safeAuthNext(next, "/");
  return safe && safe !== "/"
    ? `/create-account?next=${encodeURIComponent(safe)}`
    : "/create-account";
  /* Was:
  return safe && safe !== "/"
    ? `/login?next=${encodeURIComponent(safe)}`
    : "/login";
  */
}

export function openGuestSignUp(next?: string): void {
  if (typeof window === "undefined") return;
  const dest = next ?? "/";
  rememberAuthNext(dest);
  const href = guestSignUpHref(dest);
  if (guestNavigator) guestNavigator(href);
  else window.location.assign(href);
}

/* ------------------------------------------------------------------ */
/* Upgrade sheet bus                                                   */
/* ------------------------------------------------------------------ */

export type GuestUpgradeKind =
  | "meditation"
  | "story"
  | "picture"
  | "chat"
  | "generic"
  | "keep_entry"
  | "keep_checkin"
  // Final-tap sheets of the create flows (consciously-guest-create-flows).
  | "create_meditation"
  | "create_picture"
  | "create_story"
  | "add_photo";

export type GuestUpgradeRequest = {
  kind: GuestUpgradeKind;
  /** Override the sheet title. */
  title?: string;
  /** Override the "to <verb>" tail of the body line (action sheets only). */
  bodyVerb?: string;
  /** Where sign-up should land afterwards. */
  next?: string;
  /**
   * Create-flow final taps: the guest's local draft. Saved to localStorage only
   * when the sheet's primary button starts sign-up (not on "Keep looking").
   */
  draft?: GuestCreateDraftInput;
};

export const GUEST_UPGRADE_REQUEST_EVENT = "mm-guest-upgrade-request";

/** Open the sign-up sheet from any call site (no prop drilling). */
export function requestGuestUpgradeSheet(req: GuestUpgradeRequest): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<GuestUpgradeRequest>(GUEST_UPGRADE_REQUEST_EVENT, {
      detail: req,
    }),
  );
}

/**
 * Handler pattern: `if (guestBlocks("meditation")) return;` at the start of an
 * action. Returns true (and opens the sheet) for a shared guest session.
 */
export function guestBlocks(
  kind: GuestUpgradeKind,
  extra?: Omit<GuestUpgradeRequest, "kind">,
): boolean {
  if (!isSharedGuestSession()) return false;
  requestGuestUpgradeSheet({ kind, ...extra });
  return true;
}

/**
 * Was: guests could not follow links into create flows — `/create` and
 * `/meditate/create` opened the sign-up sheet immediately. Guests now walk the
 * create flows (choices stay in local storage) and only the final
 * Generate / Create image / Create tap opens the sheet
 * (consciously-guest-create-flows). Kept as a no-op so call sites stay wired.
 *
 *   if (!isSharedGuestSession()) return false;
 *   const path = href.split(/[?#]/)[0] ?? "";
 *   if (path === "/create" || path.startsWith("/create/") ||
 *       path === "/meditate/create" || path.startsWith("/meditate/create/")) {
 *     requestGuestUpgradeSheet({ kind: "meditation" });
 *     return true;
 *   }
 */
export function guestInterceptHref(_href: string): boolean {
  return false;
}

const ACTION_COPY: Record<
  Exclude<
    GuestUpgradeKind,
    | "keep_entry"
    | "keep_checkin"
    | "create_meditation"
    | "create_picture"
    | "create_story"
    | "add_photo"
  >,
  { title: string; verb: string }
> = {
  meditation: {
    title: "Create your own meditation",
    verb: "make meditations from your own life and goals",
  },
  story: {
    title: "Make your own story",
    verb: "make a story about your own life",
  },
  picture: {
    title: "Create your own picture",
    verb: "make pictures of your own goals",
  },
  chat: {
    title: "Chat with Consciously",
    verb: "chat about your own life",
  },
  generic: {
    title: "Make your own Consciously",
    verb: "make it your own",
  },
};

/** Pack copy for the create-flow final sheets (consciously-guest-create-flows → subscribe). */
const CREATE_FINAL_COPY = {
  create_meditation: {
    title: "Create your own meditation",
    what: "we’ll make this meditation for you",
    /* Was: primaryTrial / "Sign up and create" */
    primary: "Subscribe and create",
  },
  create_picture: {
    title: "Create your own picture",
    what: "we’ll make this picture for you",
    primary: "Subscribe and create",
  },
  create_story: {
    title: "Make your own story",
    what: "we’ll make your story from your answers",
    primary: "Subscribe and create",
  },
  add_photo: {
    title: "Add a photo of you",
    what: "you can add a photo of you and make pictures that look like you",
    primary: "Subscribe",
  },
} as const;

export type GuestUpgradeCopy = {
  title: string;
  body: string;
  primary: string;
  /** Small line under Keep looking — always the monthly price line. */
  fine: string | null;
  writing: boolean;
};

export function guestUpgradeCopy(req: GuestUpgradeRequest): GuestUpgradeCopy {
  const fine = `${MONTHLY_PRICE_DISPLAY} a month. Cancel any time.`;
  /* Was (trial):
  const trial = GUEST_TRIAL_AVAILABLE;
  const fine = trial ? "3 days free. Cancel any time before it ends." : null;
  */
  if (req.kind === "keep_entry" || req.kind === "keep_checkin") {
    const checkIn = req.kind === "keep_checkin";
    return {
      title: req.title ?? (checkIn ? "Keep this check-in" : "Keep this entry"),
      body: `You’re browsing as a guest, so nothing saves. Subscribe and this becomes the first ${checkIn ? "check-in" : "entry"} in your own journal.`,
      primary: checkIn
        ? "Subscribe and keep check-in"
        : "Subscribe and keep entry",
      fine,
      writing: true,
    };
  }
  const create = CREATE_FINAL_COPY[req.kind as keyof typeof CREATE_FINAL_COPY];
  if (create) {
    return {
      title: req.title ?? create.title,
      body: `You’re browsing as a guest. Subscribe and ${create.what}.`,
      primary: create.primary,
      fine,
      writing: false,
    };
  }
  const base =
    ACTION_COPY[req.kind as keyof typeof ACTION_COPY] ?? ACTION_COPY.generic;
  const verb = req.bodyVerb ?? base.verb;
  return {
    title: req.title ?? base.title,
    body: `You’re browsing as a guest. Subscribe to ${verb}.`,
    primary: "Subscribe",
    fine,
    writing: false,
  };
}

/* ------------------------------------------------------------------ */
/* Drafts (journal entries + check-ins)                                */
/* ------------------------------------------------------------------ */

export type GuestDraft = {
  /** Stable per draft (the journal entry id it came from, when known). */
  id: string;
  kind: "journal" | "check_in";
  title: string;
  /** Rich HTML for journal entries; plain text for check-ins. */
  contentHtml: string;
  /** Journal entry kind (freeform, gratitude, …). */
  entryKind?: "freeform" | "gratitude" | "morning_pages" | "thought";
  gratitude?: string[];
  mood?: string;
  /** ISO date the entry is about. */
  entryDate: string;
  /** When the guest wrote it. */
  createdAt: string;
  updatedAt: string;
};

type DraftBag = { v: 1; drafts: GuestDraft[] };

function readBag(): DraftBag {
  if (typeof window === "undefined") return { v: 1, drafts: [] };
  try {
    const raw = window.localStorage.getItem(GUEST_DRAFTS_KEY);
    if (!raw) return { v: 1, drafts: [] };
    const parsed = JSON.parse(raw) as Partial<DraftBag>;
    if (parsed?.v !== 1 || !Array.isArray(parsed.drafts)) {
      return { v: 1, drafts: [] };
    }
    return { v: 1, drafts: parsed.drafts.filter((d) => d && d.id) };
  } catch {
    return { v: 1, drafts: [] };
  }
}

function writeBag(bag: DraftBag): void {
  if (typeof window === "undefined") return;
  try {
    if (bag.drafts.length === 0) window.localStorage.removeItem(GUEST_DRAFTS_KEY);
    else window.localStorage.setItem(GUEST_DRAFTS_KEY, JSON.stringify(bag));
  } catch {
    /* quota */
  }
}

export function loadGuestDrafts(): GuestDraft[] {
  return readBag().drafts;
}

/** Insert or replace by id (a half-written entry is one draft, not many). */
export function saveGuestDraft(draft: GuestDraft): void {
  const bag = readBag();
  const next = bag.drafts.filter((d) => d.id !== draft.id);
  next.push(draft);
  writeBag({ v: 1, drafts: next });
}

export function clearGuestDrafts(): void {
  writeBag({ v: 1, drafts: [] });
}

/**
 * Writing surfaces fire this on Save / Done / Add. Listeners (e.g. the journal
 * view) capture the current text into the drafts bag first, then the "Keep
 * this entry" sheet opens. No-op (returns false) for real accounts.
 */
export const GUEST_WRITING_DONE_EVENT = "mm-guest-writing-done";

export function guestWritingDone(
  kind: "keep_entry" | "keep_checkin" = "keep_entry",
): boolean {
  if (!isSharedGuestSession() || typeof window === "undefined") return false;
  window.dispatchEvent(
    new CustomEvent(GUEST_WRITING_DONE_EVENT, { detail: { kind } }),
  );
  requestGuestUpgradeSheet({ kind });
  return true;
}

/* ------------------------------------------------------------------ */
/* Create-flow drafts (consciously-guest-create-flows)                 */
/* ------------------------------------------------------------------ */

/** Which create flow a guest stopped at when they opened sign-up. */
export type GuestCreateFlow = "meditation" | "picture" | "story" | "add_photo";

export type GuestCreateDraftInput = {
  flow: GuestCreateFlow;
  /** Final step of the flow in the new account (also the sign-up `next`). */
  resumePath: string;
  /** Flow-specific local choices (see each consumer). */
  payload: Record<string, unknown>;
};

export type GuestCreateDraft = GuestCreateDraftInput & {
  v: 1;
  savedAt: string;
  /** Times the host has navigated to `resumePath` for this draft. */
  attempts: number;
};

/** Device-only (never account-scoped) so it survives the guest → account switch. */
export const GUEST_CREATE_DRAFT_KEY = "mm_guest_create_draft_v1";
const GUEST_CREATE_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const GUEST_CREATE_DRAFT_EVENT = "mm-guest-create-draft-changed";

export function loadGuestCreateDraft(): GuestCreateDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(GUEST_CREATE_DRAFT_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<GuestCreateDraft>;
    if (o?.v !== 1) return null;
    if (
      o.flow !== "meditation" &&
      o.flow !== "picture" &&
      o.flow !== "story" &&
      o.flow !== "add_photo"
    ) {
      return null;
    }
    if (typeof o.resumePath !== "string" || !o.resumePath.startsWith("/")) {
      return null;
    }
    const savedAt = typeof o.savedAt === "string" ? o.savedAt : "";
    const age = Date.now() - Date.parse(savedAt);
    if (!Number.isFinite(age) || age > GUEST_CREATE_DRAFT_TTL_MS) {
      window.localStorage.removeItem(GUEST_CREATE_DRAFT_KEY);
      return null;
    }
    return {
      v: 1,
      flow: o.flow,
      resumePath: o.resumePath,
      payload:
        o.payload && typeof o.payload === "object"
          ? (o.payload as Record<string, unknown>)
          : {},
      savedAt,
      attempts: typeof o.attempts === "number" ? o.attempts : 0,
    };
  } catch {
    return null;
  }
}

function writeGuestCreateDraft(draft: GuestCreateDraft | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!draft) window.localStorage.removeItem(GUEST_CREATE_DRAFT_KEY);
    else window.localStorage.setItem(GUEST_CREATE_DRAFT_KEY, JSON.stringify(draft));
    window.dispatchEvent(new Event(GUEST_CREATE_DRAFT_EVENT));
  } catch {
    /* quota / private mode */
  }
}

/** Called when the sheet's primary button starts sign-up (not on Keep looking). */
export function saveGuestCreateDraft(input: GuestCreateDraftInput): void {
  writeGuestCreateDraft({
    v: 1,
    flow: input.flow,
    resumePath: input.resumePath,
    payload: input.payload,
    savedAt: new Date().toISOString(),
    attempts: 0,
  });
}

export function clearGuestCreateDraft(): void {
  writeGuestCreateDraft(null);
}

/**
 * Draft for a real (non-guest) account, for the flow screen to apply on mount.
 * Never returns anything for a guest session.
 */
export function peekGuestCreateDraftFor(
  flows: readonly GuestCreateFlow[],
): GuestCreateDraft | null {
  if (typeof window === "undefined") return null;
  if (!isMedimadeSessionActive() || isSharedGuestSession()) return null;
  const draft = loadGuestCreateDraft();
  if (!draft || !flows.includes(draft.flow)) return null;
  return draft;
}

/**
 * Clear the draft shortly after its screen applied it. A short delay (instead
 * of clearing on mount) keeps it alive if the onboarding gate bounces the
 * screen away right after sign-up — the host brings them back afterwards.
 */
export function clearGuestCreateDraftSoon(
  flows: readonly GuestCreateFlow[],
  delayMs = 2500,
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const timer = window.setTimeout(() => {
    const d = loadGuestCreateDraft();
    if (d && flows.includes(d.flow)) clearGuestCreateDraft();
  }, delayMs);
  return () => window.clearTimeout(timer);
}

/**
 * Open the guest sign-up sheet for a create flow's FINAL tap. Choices stay in
 * the flow (and local storage); nothing reaches the server. Returns true when
 * the sheet opened (guest), false for real accounts.
 */
export function guestCreateFinal(
  kind: "create_meditation" | "create_picture" | "create_story" | "add_photo",
  draft: GuestCreateDraftInput,
): boolean {
  if (!isSharedGuestSession()) return false;
  requestGuestUpgradeSheet({ kind, draft, next: draft.resumePath });
  return true;
}

const AUTH_PATH = /^\/(login|onboarding|auth|create-account)(\/|$)/;

/** Pathname of a `/path?query` string. */
function pathOnly(href: string): string {
  return href.split(/[?#]/)[0] ?? href;
}

/**
 * After a real account session exists: prefill onboarding from the draft, and
 * (once onboarding is out of the way) navigate to the flow's final step. The
 * flow screen itself applies the draft's choices; nothing auto-generates.
 * Returns true when it navigated.
 */
export function restoreGuestCreateDraft(): boolean {
  if (typeof window === "undefined") return false;
  if (!isMedimadeSessionActive() || isSharedGuestSession()) return false;
  const draft = loadGuestCreateDraft();
  if (!draft) return false;
  const here = window.location.pathname;
  if (AUTH_PATH.test(here)) return false; // wait for login / onboarding
  if (pathOnly(draft.resumePath) === here) return false; // already there
  if (draft.attempts >= 2) return false; // never trap the user
  writeGuestCreateDraft({ ...draft, attempts: draft.attempts + 1 });
  if (guestNavigator) guestNavigator(draft.resumePath);
  else window.location.assign(draft.resumePath);
  return true;
}

/**
 * Onboarding asks "tell me the life you want"; the guest already told us in the
 * meditation / story, so seed its transcript once (new account, nothing typed).
 */
async function prefillOnboardingFromGuestCreateDraft(): Promise<void> {
  const draft = loadGuestCreateDraft();
  if (!draft) return;
  const texts: string[] = [];
  const add = (v: unknown) => {
    if (typeof v === "string" && v.trim()) texts.push(v.trim());
  };
  if (draft.flow === "meditation") {
    add(draft.payload.intentionText);
  } else if (draft.flow === "story") {
    const inputs = draft.payload.inputs;
    if (Array.isArray(inputs)) {
      for (const row of inputs) {
        add((row as { text?: unknown } | null)?.text);
      }
    }
  }
  if (texts.length === 0) return;
  try {
    const onboarding = await import("@/lib/onboarding-state");
    const store = onboarding.loadOnboardingStore();
    if (store.completedAt || store.skippedAt) return;
    if (store.talkTranscript.trim()) return;
    onboarding.saveOnboardingStore(
      { talkTranscript: texts.join("\n\n") },
      { silent: true },
    );
  } catch {
    /* best-effort */
  }
}

/* ------------------------------------------------------------------ */
/* Draft carry-over after sign-up                                      */
/* ------------------------------------------------------------------ */

let flushing = false;

/**
 * Write every guest draft into the signed-in (non-guest) account's journal as a
 * real entry with the date it was written, then clear the bag. This is the only
 * time anything a guest did is written.
 */
export async function flushGuestDraftsIntoJournal(): Promise<void> {
  if (flushing) return;
  if (typeof window === "undefined") return;
  if (!isMedimadeSessionActive() || isSharedGuestSession()) return;
  const drafts = loadGuestDrafts();
  if (drafts.length === 0) return;
  flushing = true;
  try {
    const [storage, sync] = await Promise.all([
      import("@/lib/journal-storage"),
      import("@/lib/journal-sync"),
    ]);
    const store = storage.loadJournalStoreRaw();
    const added = drafts
      .filter((d) => d.contentHtml.replace(/<[^>]+>/g, "").trim().length > 0 ||
        (d.gratitude ?? []).some((g) => g.trim()))
      .map((d) =>
        storage.newJournalEntry({
          title: d.title,
          contentHtml: d.contentHtml,
          entryDate: d.entryDate,
          createdAt: d.createdAt,
          updatedAt: d.updatedAt,
          ...(d.mood ? { mood: d.mood } : {}),
          ...(d.kind === "journal" && d.entryKind && d.entryKind !== "freeform"
            ? { kind: d.entryKind }
            : {}),
          ...(d.gratitude ? { gratitude: d.gratitude } : {}),
        }),
      );
    if (added.length > 0) {
      const existing = store.entries.filter(
        (e) => !added.some((a) => a.id === e.id),
      );
      storage.saveJournalStore(
        {
          ...store,
          activeEntryId: store.activeEntryId ?? added[0]!.id,
          entries: [...added, ...existing],
        },
        { source: "guest-draft-carry-over" },
      );
      for (const entry of added) sync.enqueueJournalUpsert(entry.id);
      sync.flushJournalOutboxNow();
    }
    clearGuestDrafts();
  } catch (err) {
    console.warn("[guest] draft carry-over failed — kept for next open", err);
  } finally {
    flushing = false;
  }
}

/* ------------------------------------------------------------------ */
/* Guest → real account switch                                         */
/* ------------------------------------------------------------------ */

let watcherInstalled = false;
let lastWasGuest = false;

async function onGuestSessionEnded(): Promise<void> {
  // The guest's in-memory Manifest copy must not bleed into the new account.
  try {
    const ideate = await import("@/lib/ideate-cloud");
    ideate.clearIdeateSignedInWorkingCopy();
  } catch {
    /* */
  }
  // Email Continue from Create account: run the subscription stub once.
  try {
    const sub = await import("@/lib/start-subscription");
    if (sub.hasSubscriptionPending()) {
      await sub.startSubscription({
        userId: getMedimadeSessionUserId(),
        email: getMedimadeSessionEmail(),
      });
    }
  } catch {
    /* */
  }
  await flushGuestDraftsIntoJournal();
  // Create-flow draft: prefill onboarding, then return to the final step.
  await prefillOnboardingFromGuestCreateDraft();
  restoreGuestCreateDraft();
}

/**
 * Install once (AppShell). Watches for the guest session ending in favour of a
 * real signed-in account and carries drafts across. Never removed — it must
 * survive navigating to /login, where AppShell is unmounted.
 */
export function installGuestSessionWatcher(): void {
  if (watcherInstalled || typeof window === "undefined") return;
  watcherInstalled = true;
  lastWasGuest = isSharedGuestSession();
  if (lastWasGuest) ensureGuestFirstLaunchDate();
  const onChange = () => {
    const nowGuest = isSharedGuestSession();
    if (nowGuest) ensureGuestFirstLaunchDate();
    const real = isMedimadeSessionActive() && !nowGuest;
    if (lastWasGuest && real) void onGuestSessionEnded();
    lastWasGuest = nowGuest;
  };
  window.addEventListener("medimade-session-changed", onChange);
  // Page reload after OAuth etc.: real account + leftover drafts.
  if (isMedimadeSessionActive() && !lastWasGuest) {
    void flushGuestDraftsIntoJournal();
    void prefillOnboardingFromGuestCreateDraft().then(() =>
      restoreGuestCreateDraft(),
    );
  }
}
