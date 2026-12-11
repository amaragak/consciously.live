/**
 * Guest demo accounts (Sam persona) — shared types for admin + seed.
 */

export const GUEST_EMAIL_DOMAIN = "consciously.live";
export const GUEST_EMAIL_LOCAL_PRIMARY = "guest";
export const DEFAULT_GUEST_AI_SPEND_LIMIT_USD = 5;

/**
 * Admin-only editable twin of guest@ (consciously-guest-source-mirror).
 * NOT a guest session: it must stay writable, so it is deliberately excluded
 * from isGuestEmail / isTestDemoEmail. Every write on it is mirrored to guest@.
 */
export const GUEST_SOURCE_EMAIL_LOCAL = "guest-source";
export const GUEST_SOURCE_EMAIL = `${GUEST_SOURCE_EMAIL_LOCAL}@${GUEST_EMAIL_DOMAIN}`;

/** Always-empty test account — wipe on every sign-in/out (never Sam-seeded). */
export const ALWAYS_NEW_EMAIL = `new@${GUEST_EMAIL_DOMAIN}`;
export const DEFAULT_ALWAYS_NEW_AI_SPEND_LIMIT_USD = 5;

export type GuestUserRecord = {
  email: string;
  userId: string;
  displayName: string;
  createdAt: string;
  updatedAt: string;
  isGuestAccount: true;
  isTestAccount: true;
  guestIndex: number;
  guestLabel: string;
  lastResetAt: string | null;
  aiSpendLimitUsd: number;
  aiSpendSinceResetUsd: number;
};

export type GuestFixtureV1 = {
  v: 1;
  persona: { displayName: string; emailHint?: string };
  /** Newest journal dayOffset is 0; seed shifts so that becomes yesterday. */
  relativeEndDayOffset?: number;
  lifeAreas: GuestFixtureLifeArea[];
  values?: { id: string; text: string }[];
  story: { text: string };
  manifesto?: { text: string };
  journalEntries: GuestFixtureJournalEntry[];
  heal: GuestFixtureHeal;
  focusSessions: GuestFixtureFocusSession[];
  chats: GuestFixtureChat[];
  /** MeditationAnalytics sk suffixes under USER#_ global library to copy. */
  libraryMeditationKeys?: string[];
};

export type GuestFixtureLifeArea = {
  id: string;
  title: string;
  dreamLine: string;
  description?: string;
  values?: { id: string; text: string }[];
  tracker: GuestFixtureTrackerItem[];
};

export type GuestFixtureTrackerItem = {
  id: string;
  title: string;
  kind?: "goal" | "project" | "feature" | "task" | null;
  status: "not_started" | "doing" | "waiting" | "done";
  parentId?: string | null;
  sortKey?: string;
};

export type GuestFixtureJournalEntry = {
  id: string;
  /** Days before the newest entry (0 = newest). */
  dayOffset: number;
  hour?: number;
  title: string;
  bodyHtml: string;
  mood?: number | string | null;
  gratitudes?: string[];
  lifeAreaIds?: string[];
  topics?: string[];
  kind?: "entry" | "gratitude";
};

export type GuestFixtureHeal = {
  v: 1;
  items: Record<string, unknown>[];
  entries?: Record<string, unknown>[];
  checkins?: Array<Record<string, unknown> & { dayOffset?: number }>;
  practiceRuns?: Array<Record<string, unknown> & { dayOffset?: number }>;
  reframes?: Record<string, unknown>[];
  manifestLinks?: Record<string, unknown>[];
  updates?: Record<string, unknown>[];
  views?: Record<string, unknown>[];
  exercises?: Record<string, unknown>[];
  actions?: Record<string, unknown>[];
  photos?: Record<string, string>;
  shareWithChat?: boolean;
  shareWithInsights?: boolean;
};

export type GuestFixtureFocusSession = {
  id: string;
  dayOffset: number;
  minutes: number;
  lifeAreaId: string;
  taskTitle: string;
};

export type GuestFixtureChat = {
  id: string;
  title: string;
  dayOffset: number;
  messages: { role: "user" | "assistant"; text: string }[];
};

export function guestEmailForIndex(index: number): string {
  if (index <= 1) return `${GUEST_EMAIL_LOCAL_PRIMARY}@${GUEST_EMAIL_DOMAIN}`;
  const n = String(index).padStart(2, "0");
  return `${GUEST_EMAIL_LOCAL_PRIMARY}${n}@${GUEST_EMAIL_DOMAIN}`;
}

export function parseGuestIndexFromEmail(email: string): number | null {
  const e = email.trim().toLowerCase();
  const m = e.match(/^guest(?:0*([1-9]\d*))?@consciously\.live$/);
  if (!m) return null;
  if (!m[1]) return 1;
  return Number(m[1]);
}

export function guestLabelForIndex(index: number): string {
  return `Guest ${String(index).padStart(2, "0")}`;
}

/** Public read-only demo guest the source account mirrors into (guest@). */
export const GUEST_PUBLIC_EMAIL = guestEmailForIndex(1);

/** True only for guest-source@ (never part of isGuestEmail). */
export function isGuestSourceEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === GUEST_SOURCE_EMAIL;
}

export function isGuestEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return parseGuestIndexFromEmail(email) != null;
}

export function isAlwaysNewEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === ALWAYS_NEW_EMAIL;
}

/** Sam guests + always-new — shared test exclusions (mail, spend caps, etc.). */
export function isTestDemoEmail(email: string | null | undefined): boolean {
  return isGuestEmail(email) || isAlwaysNewEmail(email);
}
