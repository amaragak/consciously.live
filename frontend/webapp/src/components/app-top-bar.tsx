"use client";

import { ColorSchemePicker } from "@consciously/common";
import { ChevronLeft, Settings, Shield } from "lucide-react";
/* History icon removed from Chat header (consciously-chat-past-chats-drawer).
import { History } from "lucide-react";
*/
import { Link, usePathname, useRouter } from "@/lib/spa-nav";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  getAppMobileSubpage,
  isAppMobileSubpagePath,
  setAppMobileSubpage,
  subscribeAppMobileSubpage,
} from "@/lib/app-mobile-subpage";
import {
  findChatThreadByPathSlug,
  loadAssistantChatStore,
} from "@/lib/assistant-chat-storage";
import { healItemHrefById, lifeAreaHrefById } from "@/lib/entity-href";
import {
  COLOR_SCHEME_CHANGED_EVENT,
  getLiveColorScheme,
} from "@consciously/common";
import { LogoMark } from "@/components/logo-mark";
import {
  AppMobileHeaderSubPillSlot,
  AppPrimaryTabsSlot,
  AppTopBarTrailingSlot,
  useMobileHeaderSubPillActive,
} from "@/components/app-primary-tabs";
import { AssistantChatHeaderButton } from "@/components/assistant-chat-fab";
import { AppGlobalSearch } from "@/components/app-global-search";
/* Header history control removed — floating button + left drawer instead.
import { openAssistantChatHistorySheet } from "@/lib/assistant-chat-history-launch";
*/
import { AppMobileAccountMenu } from "@/components/app-mobile-account-menu";
import { AppNotificationsBell } from "@/components/app-notifications-bell";
import { AlphaChromeButton } from "@/components/dev-chrome-button";
import {
  AppBreadcrumb,
} from "@/components/app-breadcrumb";
import {
  resolveAppHeaderLocation,
  librarySoundsPhoneLeafLabel,
  APP_SIDEBAR_ICON_INSET_PX,
  isOwnerAdminAccount,
  type AppHeaderLocation,
  type AppBreadcrumbCrumb,
} from "@/lib/app-nav";
import { ASSISTANT_CHAT_STORE_CHANGED } from "@/lib/assistant-chat-storage";
import { appHref, isCrossOriginApp } from "@/lib/app-origins";
import {
  clearMedimadeSession,
  getMedimadeSessionDisplayName,
  getMedimadeSessionEmail,
  /* Was: isDemoGuestAccount (Sam label) — replaced by shared-guest "Guest".
  isDemoGuestAccount,
  */
} from "@/lib/auth-session";
import {
  isSharedGuestSession,
  openGuestSignUp,
  useSharedGuestSession,
} from "@/lib/shared-guest";
import { findEntityByPathSlug } from "@/lib/entity-href";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
import { subscribeIdeateCloud } from "@/lib/ideate-cloud";
import { subscribeGuides } from "@/content/guides";
import {
  libraryDetailIdFromPathname,
  peekLibraryDetailFromCrumb,
  peekLibraryDetailTitle,
  subscribeLibraryDetailTitle,
} from "@/lib/library-meditation-detail";
import {
  CREATE_SESSION_CHANGED_EVENT,
  readCreateSession,
} from "@/lib/create-session-storage";
/* Status-bar fill reverted — transparent at all times (no scroll-driven band).
import { useAppStatusBarScrollFill } from "@/hooks/use-app-status-bar-scroll-fill";
*/
import { parseCreateMeditationPathname } from "@/lib/create-meditation-path";
import { formatGratitudeRowDate } from "@/lib/journal-gratitudes";
import {
  findJournalEntryByPathSlug,
  formatJournalEntryCrumbDate,
  isGratitudeEntry,
  isMorningPagesEntry,
  isThoughtEntry,
  journalEntryDateIso,
  journalEntryHasMeaningfulContent,
  loadJournalStoreRaw,
  localDateKey,
  localDateKeyFromIso,
  subscribeJournalStore,
} from "@/lib/journal-storage";
import {
  subscribeJournalEntryLiveTitle,
} from "@/lib/journal-entry-live-title";

function accountLabelFromSession(): string {
  // Shared guest account: never show a persona name (consciously-guest-account-v4).
  if (isSharedGuestSession()) return "Guest";
  const name = getMedimadeSessionDisplayName()?.trim();
  if (name && !/^guest$/i.test(name)) return name;
  /* Was: password demo guests read as "Sam" — now shown as "Guest".
  if (isDemoGuestAccount()) return "Sam";
  */
  return getMedimadeSessionEmail()?.trim() || "Guest";
}

/** "Create account" pill — replaces the avatar for shared guest sessions. */
function GuestCreateAccountPill({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => openGuestSignUp()}
      className={`accent-fill-gradient inline-flex h-[38px] shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-full px-[14px] text-[14px] font-semibold text-on-accent transition-opacity hover:opacity-90 ${className}`}
    >
      Create account
    </button>
  );
}

function AccountMenu({ accountLabel }: { accountLabel: string }) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(
    null,
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const initial = (accountLabel.trim()[0] || "G").toUpperCase();

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    const place = () => {
      const el = buttonRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setMenuPos({
        top: r.bottom + 8,
        right: Math.max(8, window.innerWidth - r.right),
      });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (rootRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account: ${accountLabel}`}
        title={accountLabel}
        onClick={() => setOpen((v) => !v)}
        className="header-gold-sunlit-fill flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-xs font-semibold text-on-accent transition-opacity hover:opacity-90"
      >
        {initial}
      </button>
      {open && menuPos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label="Account"
              style={{ top: menuPos.top, right: menuPos.right }}
              className="fixed z-[145] w-56 overflow-hidden rounded-xl border border-border bg-card py-1.5 text-foreground shadow-[0_8px_24px_color-mix(in_srgb,var(--overlay)_16%,transparent)]"
            >
              <p className="truncate px-4 py-2.5 text-sm text-muted">
                Signed in as{" "}
                <span className="font-medium text-foreground">
                  {accountLabel}
                </span>
              </p>
              <div
                className="my-1 border-t border-border-subtle"
                role="separator"
              />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  clearMedimadeSession();
                }}
                className="block w-full cursor-pointer px-4 py-2 text-left text-sm text-muted transition-colors hover:bg-nav-active hover:text-foreground"
              >
                Sign out
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

/* Was: isLifeAreaPagePath for the section-only top bar title
   (consciously-lifearea-topbar-no-name; reverted by consciously-headers-name-in-topbar).
function isLifeAreaPagePath(pathname: string): boolean {
  if (/^\/(?:manifest|ideate|dream|plan)\/goal\/[^/?#]+/.test(pathname)) {
    return true;
  }
  const m = /^\/manifest\/([^/?#]+)/.exec(pathname);
  if (!m?.[1]) return false;
  return !new Set([
    "story",
    "poster",
    "guides",
    "vision-board",
    "tracker",
    "focus",
    "insights",
    "words",
    "questions",
    "goal",
    "my",
  ]).has(m[1].toLowerCase());
}
*/

function lifeAreaTitleFromPath(pathname: string): string | null {
  // Legacy: `/manifest/goal/<id>`
  const legacy = pathname.match(
    /^\/(?:manifest|ideate|dream|plan)\/goal\/([^/?#]+)/,
  );
  // Readable: `/manifest/<slug>` (and nested `/manifest/<slug>/tracker/…`)
  const reserved = new Set([
    "story",
    "poster",
    "guides",
    "vision-board",
    "tracker",
    "insights",
    "words",
    "questions",
    "goal",
    "my",
  ]);
  const slugMatch = pathname.match(
    /^\/(?:manifest|ideate|dream|plan)\/([^/?#]+)/,
  );
  const raw =
    legacy?.[1] ??
    (slugMatch?.[1] && !reserved.has(slugMatch[1].toLowerCase())
      ? slugMatch[1]
      : null);
  if (!raw) return null;
  try {
    const dream = findEntityByPathSlug(loadIdeateStore().dreams, raw);
    return dream?.title?.trim() || null;
  } catch {
    return null;
  }
}

function createMeditationStyleFromSession(pathname: string): string | null {
  const s = readCreateSession();
  if (!s) return null;
  // Random solidifies style only at generate — never show a pre-picked type in chrome.
  if (s.randomScript === true) return null;
  const style = s.meditationStyle?.trim();
  if (style) return style;
  // Only fall back to the pending pick once we've left the type picker URL,
  // so selecting a card doesn't prematurely rename the current crumb.
  const parsed = pathname.startsWith("/meditate/create")
    ? parseCreateMeditationPathname(pathname)
    : null;
  if (
    parsed?.path === "style" &&
    (parsed.styleStep === "questions" || parsed.mix)
  ) {
    return s.pendingStyleType?.trim() || null;
  }
  return null;
}

function createProgramTitleFromSession(pathname: string): string | null {
  const parsed = pathname.startsWith("/meditate/create")
    ? parseCreateMeditationPathname(pathname)
    : null;
  if (parsed?.path !== "fromProgram") return null;
  if (
    parsed.fromProgramStep !== "chat" &&
    parsed.fromProgramStep !== "sessions" &&
    !parsed.mix
  ) {
    return null;
  }
  const title = readCreateSession()?.programSelectedTitle?.trim();
  return title || null;
}

const JOURNAL_ENTRY_RESERVED = new Set([
  "entries",
  "gratitudes",
  "gratitude",
  "insights",
  "guides",
  "import",
  "my",
]);

function journalEntryTitleFromPath(pathname: string): string | null {
  if (
    pathname === "/journal/entries" ||
    pathname === "/journal/entries/" ||
    pathname.startsWith("/journal/gratitudes") ||
    pathname.startsWith("/journal/gratitude") ||
    pathname.startsWith("/journal/insights") ||
    pathname.startsWith("/journal/guides") ||
    pathname.startsWith("/journal/import")
  ) {
    return null;
  }
  const m =
    /^\/journal\/entries\/([^/]+)\/?$/.exec(pathname) ??
    /^\/journal\/([^/]+)\/?$/.exec(pathname);
  if (!m?.[1]) return null;
  let id: string;
  try {
    id = decodeURIComponent(m[1]);
  } catch {
    id = m[1];
  }
  if (
    !pathname.startsWith("/journal/entries/") &&
    JOURNAL_ENTRY_RESERVED.has(id.toLowerCase())
  ) {
    return null;
  }
  try {
    const entries = loadJournalStoreRaw().entries;
    const entry = findJournalEntryByPathSlug(entries, id, "journal");
    if (!entry) return "New entry";
    if (isMorningPagesEntry(entry)) return "Morning pages";
    if (isThoughtEntry(entry)) return "Thought";
    if (!journalEntryHasMeaningfulContent(entry)) return "New entry";
    const iso = journalEntryDateIso(entry);
    const dayKey = localDateKeyFromIso(iso);
    const sameDayCount = entries.filter(
      (e) =>
        !isGratitudeEntry(e) &&
        localDateKeyFromIso(journalEntryDateIso(e)) === dayKey,
    ).length;
    return formatJournalEntryCrumbDate(iso, {
      includeTime: sameDayCount > 1,
    });
  } catch {
    return "Entry";
  }
}

function gratitudeLabelFromDateKey(dateKey: string): string {
  if (!dateKey) return "Today";
  if (dateKey === localDateKey()) return "Today";
  return formatGratitudeRowDate(dateKey);
}

function gratitudeEntryLabelFromPath(pathname: string): string | null {
  const m = /^\/journal\/gratitudes?\/([^/]+)\/?$/.exec(pathname);
  if (!m?.[1]) return null;
  let key: string;
  try {
    key = decodeURIComponent(m[1]);
  } catch {
    key = m[1];
  }
  const slugDate = /^(\d{4}-\d{2}-\d{2})/.exec(key)?.[1] ?? "";
  try {
    const entries = loadJournalStoreRaw().entries;
    const entry =
      entries.find((e) => e.id === key) ??
      entries.find((e) => e.urlSlug?.toLowerCase() === key.toLowerCase()) ??
      entries.find((e) =>
        (e.urlSlugHistory ?? []).some(
          (h) => h.toLowerCase() === key.toLowerCase(),
        ),
      );
    if (!entry) {
      // Prefer slug date over "Gratitude" — that fallback truncated to "Gra..".
      return gratitudeLabelFromDateKey(slugDate);
    }
    return gratitudeLabelFromDateKey(
      localDateKeyFromIso(entry.entryDate || entry.createdAt),
    );
  } catch {
    return gratitudeLabelFromDateKey(slugDate);
  }
}

function BrandPhrase({
  verb,
  verbHref,
  size,
  className,
  showWordmark = true,
  /** Reveal wordmark/verb from `md` (compact header between md–lg). */
  wordmarkFromMd = false,
}: {
  verb: string;
  /** Section home (e.g. `/meditate`) — makes the italic verb clickable. */
  verbHref?: string | null;
  size: "desktop" | "mobile";
  className?: string;
  /** When false, only the sun mark (narrow phones). */
  showWordmark?: boolean;
  wordmarkFromMd?: boolean;
}) {
  const markSize = size === "desktop" ? 28 : 22;
  const textPx = size === "desktop" ? 22 : 19;
  const wordmarkReveal = wordmarkFromMd ? " hidden md:inline" : "";
  const showMarkGap = showWordmark && !wordmarkFromMd;
  const verbClass = `app-header-section-verb ml-[7px] shrink-0 font-display font-normal italic leading-none tracking-tight${wordmarkReveal}`;
  return (
    <span
      className={`relative top-[2px] inline-flex shrink-0 items-center ${className ?? ""}`}
    >
      <Link
        href="/"
        title="consciously"
        aria-label="consciously home"
        className="inline-flex items-center"
      >
        <LogoMark
          size={markSize}
          className={`app-header-brand-sun relative top-[2px] block shrink-0${
            showMarkGap ? " mr-2" : wordmarkFromMd ? " md:mr-2" : ""
          }`}
        />
        {showWordmark ? (
          <span
            className={`brand-wordmark shrink-0 font-display font-normal lowercase leading-none tracking-tight text-nav-foreground${wordmarkReveal}`}
            style={{ fontSize: textPx }}
          >
            consciously
          </span>
        ) : null}
      </Link>
      {verb ? (
        verbHref ? (
          <Link
            href={verbHref}
            className={verbClass}
            style={{ fontSize: textPx }}
            title={verb}
          >
            {verb}
          </Link>
        ) : (
          <span className={verbClass} style={{ fontSize: textPx }}>
            {verb}
          </span>
        )
      ) : null}
    </span>
  );
}

function readAppHeaderLocation(pathname: string): AppHeaderLocation {
  return resolveAppHeaderLocation(pathname, {
    lifeAreaTitle: lifeAreaTitleFromPath(pathname),
    createMeditationStyle: createMeditationStyleFromSession(pathname),
    createProgramTitle: createProgramTitleFromSession(pathname),
    createRandomScript: Boolean(readCreateSession()?.randomScript),
    journalEntryTitle: journalEntryTitleFromPath(pathname),
    meditationFromCrumb: peekLibraryDetailFromCrumb(),
    gratitudeEntryLabel: gratitudeEntryLabelFromPath(pathname),
    hash: typeof window !== "undefined" ? window.location.hash : "",
    search: typeof window !== "undefined" ? window.location.search : "",
  });
}

export function AppTopBar({
  mobileSidebarOpen = false,
  onToggleSidebar,
}: {
  mobileSidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  /** @deprecated Header phrase no longer depends on sidebar rail width. */
  sidebarCollapsed?: boolean;
}) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  /* Status-bar fill reverted — transparent at all times (no scroll-driven band).
  useAppStatusBarScrollFill();
  */
  const onNotifications = pathname.startsWith("/notifications");
  /* Chat header history icon removed (consciously-chat-past-chats-drawer).
  const onChat =
    pathname === "/chat" ||
    pathname === "/chat/" ||
    pathname.startsWith("/chat/");
  */
  /**
   * Store-only rev bump (titles, create session). Pathname itself must drive
   * location in the same render as the page — never after paint via microtask.
   */
  const [headerStoreRev, setHeaderStoreRev] = useState(0);
  const location = useMemo(
    () => readAppHeaderLocation(pathname),
    // headerStoreRev forces re-read when journal / create / guides change.
    [pathname, headerStoreRev],
  );
  const [accountLabel, setAccountLabel] = useState(accountLabelFromSession);
  const sharedGuest = useSharedGuestSession();
  const [showAdmin, setShowAdmin] = useState(() =>
    isOwnerAdminAccount(getMedimadeSessionEmail()),
  );
  const headerRef = useRef<HTMLElement | null>(null);
  const leftClusterRef = useRef<HTMLDivElement | null>(null);
  const phraseDesktopRef = useRef<HTMLDivElement | null>(null);
  const phraseCompactRef = useRef<HTMLDivElement | null>(null);
  const tabsSlotRef = useRef<HTMLDivElement | null>(null);
  const [leftMaxPx, setLeftMaxPx] = useState<number | undefined>(undefined);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const subPillActive = useMobileHeaderSubPillActive();
  const mobileSubpageRaw = useSyncExternalStore(
    subscribeAppMobileSubpage,
    getAppMobileSubpage,
    () => null,
  );
  // Heal in-page modes only — never let a leftover override steal Journal /
  // Create / library breadcrumb back after leaving /heal/<item>.
  const mobileSubpage =
    mobileSubpageRaw && isAppMobileSubpagePath(pathname)
      ? mobileSubpageRaw
      : null;

  useLayoutEffect(() => {
    if (!isAppMobileSubpagePath(pathname) && getAppMobileSubpage()) {
      setAppMobileSubpage(null);
    }
  }, [pathname]);

  useEffect(() => {
    const sync = () => {
      setAccountLabel(accountLabelFromSession());
      setShowAdmin(isOwnerAdminAccount(getMedimadeSessionEmail()));
    };
    sync();
    window.addEventListener("medimade-session-changed", sync);
    return () => window.removeEventListener("medimade-session-changed", sync);
  }, []);

  /** Mobile A-lite: status-bar / theme-color follow the light header, not navy. */
  useEffect(() => {
    const syncThemeColor = () => {
      const scheme = getLiveColorScheme();
      const mobile = window.matchMedia("(max-width: 767px)").matches;
      const content =
        scheme === "dark"
          ? "#1E232E"
          : mobile || scheme === "hybrid"
            ? "#F8F1E4"
            : "#1E232E";
      let meta = document.querySelector('meta[name="theme-color"]');
      if (!meta) {
        meta = document.createElement("meta");
        meta.setAttribute("name", "theme-color");
        document.head.appendChild(meta);
      }
      meta.setAttribute("content", content);
    };
    syncThemeColor();
    const mq = window.matchMedia("(max-width: 767px)");
    mq.addEventListener("change", syncThemeColor);
    window.addEventListener(COLOR_SCHEME_CHANGED_EVENT, syncThemeColor);
    return () => {
      mq.removeEventListener("change", syncThemeColor);
      window.removeEventListener(COLOR_SCHEME_CHANGED_EVENT, syncThemeColor);
    };
  }, []);

  useLayoutEffect(() => {
    // Defer store-driven bumps so journal/create writes never setState into
    // TopBar mid-render. Pathname already updates location via useMemo above.
    const rebuild = () => {
      queueMicrotask(() => setHeaderStoreRev((n) => n + 1));
    };
    const unsubIdeate = subscribeIdeateCloud(rebuild);
    const unsubJournal = subscribeJournalStore(rebuild);
    const unsubLiveTitle = subscribeJournalEntryLiveTitle(rebuild);
    const unsubGuides = subscribeGuides(rebuild);
    const unsubDetailTitle = subscribeLibraryDetailTitle(rebuild);
    window.addEventListener("storage", rebuild);
    window.addEventListener(CREATE_SESSION_CHANGED_EVENT, rebuild);
    window.addEventListener(ASSISTANT_CHAT_STORE_CHANGED, rebuild);
    return () => {
      unsubIdeate();
      unsubJournal();
      unsubLiveTitle();
      unsubGuides();
      unsubDetailTitle();
      window.removeEventListener("storage", rebuild);
      window.removeEventListener(CREATE_SESSION_CHANGED_EVENT, rebuild);
      window.removeEventListener(ASSISTANT_CHAT_STORE_CHANGED, rebuild);
    };
  }, [pathname]);

  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const measure = () => {
      // lg+: true-centre tabs; clamp desktop left so the trail stays clear.
      // md–lg uses in-flow flex (left | flex-1 middle | right) — no measure.
      if (!window.matchMedia("(min-width: 1024px)").matches) {
        setLeftMaxPx(undefined);
        return;
      }
      const headerRect = header.getBoundingClientRect();
      const strip = tabsSlotRef.current;
      const stripRect = strip?.getBoundingClientRect();
      const hasTabs = Boolean(stripRect && stripRect.width > 1);
      const phraseW = Math.max(
        phraseDesktopRef.current?.getBoundingClientRect().width ?? 0,
        120,
      );
      const floor = Math.ceil(phraseW) + (location.trail.length > 0 ? 48 : 0);
      if (!hasTabs || !stripRect) {
        setLeftMaxPx(undefined);
        return;
      }
      const toTabs = Math.floor(stripRect.left - headerRect.left - 24);
      setLeftMaxPx(Math.max(floor, toTabs));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(header);
    if (tabsSlotRef.current) ro.observe(tabsSlotRef.current);
    if (phraseDesktopRef.current) ro.observe(phraseDesktopRef.current);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [location.trail.length, location.verb, pathname]);

  const trail = location.trail;
  /** Open freeform journal entry — back arrow returns to Entries (or history). */
  const onJournalEntry = Boolean(journalEntryTitleFromPath(pathname));
  const goJournalEntriesBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof idx === "number" && idx > 0) {
      router.back();
      return;
    }
    router.push("/journal/entries");
  };
  /**
   * Compact (&lt; lg): mirror desktop’s post-divider crumbs.
   * Meditation detail (phone): back arrow + truncated title in the crumb slot
   * (consciously-mobile-header-subtabs-v2). md+ keeps the from-tab leaf.
   */
  const isLibraryDetail = Boolean(libraryDetailIdFromPathname(pathname));
  const detailFromCrumb = peekLibraryDetailFromCrumb();
  const detailTitle = peekLibraryDetailTitle();
  const phoneDetailTrail: AppBreadcrumbCrumb[] | null = isLibraryDetail
    ? [
        {
          label:
            detailTitle?.trim() ||
            detailFromCrumb?.label ||
            "Meditation",
          href: null,
        },
      ]
    : null;
  const goLibraryDetailBack = () => {
    const href =
      detailFromCrumb?.href?.trim() || "/meditate/library/creations";
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof idx === "number" && idx > 0) {
      router.back();
      return;
    }
    router.push(href);
  };
  const isDashboard =
    pathname === "/" || pathname === "" || pathname === "/home";
  const phoneHubLeaf = librarySoundsPhoneLeafLabel(pathname);
  const phoneTrail: AppBreadcrumbCrumb[] = isDashboard
    ? [{ label: "Home", href: null }]
    : phoneDetailTrail
      ? phoneDetailTrail
      : location.verb && phoneHubLeaf
        ? [
            { label: location.verb, href: location.href || null },
            { label: phoneHubLeaf, href: null },
          ]
        : location.verb &&
            trail.length > 0 &&
            trail[0]?.label !== location.verb
          ? [
              { label: location.verb, href: location.href || null },
              ...trail,
            ]
          : trail.length > 0
            ? trail
            : location.verb
              ? [{ label: location.verb, href: null }]
              : [];
  const phoneTrailUsesVerbPrefix =
    isDashboard ||
    Boolean(phoneDetailTrail) ||
    (phoneTrail.length > 0 &&
      (trail.length === 0 ||
        Boolean(phoneHubLeaf) ||
        (Boolean(location.verb) && trail[0]?.label !== location.verb)));

  const phoneNested =
    Boolean(mobileSubpage) ||
    onNotifications ||
    isLibraryDetail ||
    onJournalEntry ||
    trail.length > 0;
  const phoneParentLabel = mobileSubpage
    ? mobileSubpage.parent
    : location.verb || trail[0]?.label || "";
  const phoneTitleLabel = mobileSubpage
    ? mobileSubpage.title
    : trail[trail.length - 1]?.label ||
      detailTitle?.trim() ||
      location.verb ||
      "";
  /* Was: section-only title on life area / Heal item pages
     (consciously-lifearea-topbar-no-name; reverted by
     consciously-headers-name-in-topbar — name is back in the top bar).
  const phoneSectionOnlyTitle = mobileSubpage
    ? null
    : isLifeAreaPagePath(pathname)
      ? "Manifest"
      : isAppMobileSubpagePath(pathname) &&
          pathname.split("/").filter(Boolean).length === 2
        ? "Heal"
        : null;
  */
  function goPhoneNestedBack() {
    if (mobileSubpage) {
      mobileSubpage.onBack();
      return;
    }
    if (onNotifications) {
      if (window.history.length > 1) router.back();
      else router.push("/");
      return;
    }
    if (isLibraryDetail) {
      goLibraryDetailBack();
      return;
    }
    if (onJournalEntry) {
      goJournalEntriesBack();
      return;
    }
    /*
     * Chat thread (/chat/<slug>): pushing /chat immediately re-opens a thread
     * (workspace never shows a list), so the back control looked broken —
     * only the press fill flashed. Prefer history; then Heal/life-area origin.
     */
    const onChatThread =
      pathname.startsWith("/chat/") &&
      pathname !== "/chat/" &&
      pathname.slice("/chat/".length).split("/")[0];
    if (onChatThread) {
      const idx = (window.history.state as { idx?: number } | null)?.idx;
      if (typeof idx === "number" && idx > 0) {
        router.back();
        return;
      }
      const store = loadAssistantChatStore();
      const thread =
        findChatThreadByPathSlug(store.threads, onChatThread) ??
        store.threads.find((t) => t.id === store.activeThreadId) ??
        null;
      if (thread?.mode?.type === "heal_talk") {
        router.push(healItemHrefById(thread.mode.healItemId));
        return;
      }
      if (thread?.mode?.type === "life_area_ideate") {
        router.push(lifeAreaHrefById(thread.mode.lifeAreaId));
        return;
      }
      router.push("/");
      return;
    }
    // Create opened from Heal / journal / Chat: prefer history.back so swipe
    // and the header arrow land on the same page (heal-right-now-fix-v2).
    const createFeatureParent =
      !location.verb &&
      trail.length > 1 &&
      trail[trail.length - 1]?.label === "Create" &&
      trail[0]?.href;
    if (createFeatureParent) {
      const idx = (window.history.state as { idx?: number } | null)?.idx;
      if (typeof idx === "number" && idx > 0) {
        router.back();
        return;
      }
      router.push(createFeatureParent);
      return;
    }
    const parentHref =
      trail.length > 1 ? trail[trail.length - 2]?.href : location.href;
    // Settings section → Settings hub: replace so hub Back leaves Settings
    // instead of flipping back into the section (custom-rules-in-create).
    if (
      parentHref &&
      parentHref !== pathname &&
      pathname.startsWith("/settings/") &&
      (parentHref === "/settings" || parentHref === "/settings/")
    ) {
      router.replace(parentHref);
      return;
    }
    // Never "back" to the same hub that just bounce-redirects into this page.
    if (parentHref && parentHref !== pathname) {
      router.push(parentHref);
      return;
    }
    if (window.history.length > 1) router.back();
    else router.push("/");
  }

  return (
    <header
      ref={headerRef}
      className={`app-top-bar relative sticky top-0 z-[130] flex h-[var(--app-header-h)] w-full shrink-0 items-center overflow-x-hidden border-b border-[color:var(--header-border)] bg-nav text-nav-foreground shadow-[var(--header-shadow)] max-md:fixed max-md:left-0 max-md:right-0 max-md:overflow-visible max-md:border-transparent max-md:bg-transparent max-md:text-foreground max-md:shadow-none${
        subPillActive ? " app-top-bar--with-subpill" : ""
      }`}
    >
      {/* Floating capsule on phone; md+ is display:contents so children layout as before. */}
      <div className="app-top-bar-capsule md:contents">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-hidden max-md:hidden"
      >
        <div className="app-top-bar-paisley" />
        {/*
          Previous desktop sun glow behind the mark — flat navy header now.
          <span
            className="app-header-sun-glow absolute top-1/2 hidden h-32 w-64 -translate-x-1/2 -translate-y-1/2 blur-md lg:block"
            style={{ left: APP_SIDEBAR_ICON_INSET_PX + 14 }}
          />
        */}
      </div>
      {/* Desktop (lg+): brand phrase + optional trail. Keep clear of centre tabs. */}
      <div
        ref={leftClusterRef}
        className="pointer-events-none relative z-10 hidden items-center overflow-hidden pr-2 lg:flex"
        style={{
          paddingLeft: APP_SIDEBAR_ICON_INSET_PX,
          ...(leftMaxPx != null ? { maxWidth: leftMaxPx } : {}),
        }}
      >
        <div className="pointer-events-auto flex max-w-full items-center">
          {onJournalEntry ? (
            <button
              type="button"
              aria-label="Back to Entries"
              onClick={goJournalEntriesBack}
              className="mr-1 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-nav-foreground transition-colors hover:bg-nav-active"
            >
              <ChevronLeft className="size-5" strokeWidth={1.85} aria-hidden />
            </button>
          ) : null}
          <div ref={phraseDesktopRef} className="shrink-0">
            <BrandPhrase
              verb={location.verb}
              verbHref={location.href || null}
              size="desktop"
            />
          </div>
          {trail.length > 0 ? (
            <>
              <span
                className="app-header-crumb-divider mx-[14px] inline-block h-[18px] w-px shrink-0 self-center"
                aria-hidden
              />
              <AppBreadcrumb crumbs={trail} className="min-w-0 flex-1" />
            </>
          ) : null}
        </div>
      </div>

      {/* Compact (&lt; lg). Phone: Home sun + divider + title. md–lg: BrandPhrase. */}
      <div
        className={`relative z-10 flex min-w-0 items-center overflow-hidden py-0 pl-1.5 pr-1 transition-transform duration-200 ease-out max-md:flex-1 max-md:pl-0 max-md:pr-0 md:w-fit md:max-w-[min(100%,42%)] md:shrink-0 md:pl-3 md:pr-2 lg:hidden ${
          mobileSearchOpen
            ? "pointer-events-none -translate-x-full"
            : "translate-x-0"
        }`}
        aria-hidden={mobileSearchOpen}
      >
        {/*
          Key the whole phone left chrome on route + nested identity so sun/back
          and titles remount together — never leave a stale circle on a new page.
        */}
        <div
          key={`${pathname}:${phoneNested ? "back" : "sun"}:${phoneTitleLabel}`}
          className="flex min-w-0 max-w-full items-center"
        >
          {/* Phone nested: round back + parent/title. Top-level keeps Home sun. */}
          {phoneNested ? (
            <button
              type="button"
              aria-label={
                phoneParentLabel ? `Back to ${phoneParentLabel}` : "Back"
              }
              onClick={goPhoneNestedBack}
              className="app-header-home-btn app-header-back-btn md:hidden"
            >
              <ChevronLeft
                className="size-5 text-on-accent"
                strokeWidth={1.85}
                aria-hidden
              />
            </button>
          ) : (
            <Link
              href="/"
              title="Home"
              aria-label="Home"
              className="app-header-home-btn md:hidden"
            >
              <img
                src="/brand/icon-only.png"
                alt=""
                width={40}
                height={40}
                draggable={false}
                className="app-header-home-icon"
                aria-hidden
              />
            </Link>
          )}
          {/* md–lg: previous sun + wordmark/verb cluster. */}
          <div
            ref={phraseCompactRef}
            className={`hidden shrink-0 md:block ${phoneNested ? "max-md:hidden" : ""}`}
          >
            <BrandPhrase
              verb={location.verb}
              verbHref={location.href || null}
              size="mobile"
              showWordmark
              wordmarkFromMd
              className="shrink-0"
            />
          </div>
          {phoneNested ? (
            <div className="ml-0.5 flex min-w-0 flex-1 flex-col justify-center md:hidden">
              {phoneParentLabel ? (
                <span className="truncate text-[11px] leading-tight text-muted">
                  {phoneParentLabel}
                </span>
              ) : sharedGuest ? (
                <span className="truncate text-[12px] leading-tight text-muted">
                  Guest account
                </span>
              ) : null}
              <span className="truncate text-[13px] font-semibold leading-tight text-foreground">
                {phoneTitleLabel}
              </span>
            </div>
          ) : phoneTrailUsesVerbPrefix ? (
            <>
              {sharedGuest ? (
                /* Guest: "Guest account" 12px muted above the page name (no parent label here). */
                <div className="ml-0.5 flex min-w-0 flex-1 flex-col justify-center md:hidden">
                  <span className="truncate text-[12px] leading-tight text-muted">
                    Guest account
                  </span>
                  <AppBreadcrumb
                    crumbs={phoneTrail}
                    className="app-header-phone-feature min-w-0 text-[13px]"
                  />
                </div>
              ) : (
                <AppBreadcrumb
                  crumbs={phoneTrail}
                  className="app-header-phone-feature ml-0.5 min-w-0 flex-1 text-[13px] md:hidden"
                />
              )}
              {trail.length > 0 ? (
                <>
                  <span
                    className="app-header-crumb-divider mx-2 hidden h-[16px] w-px shrink-0 self-center md:inline-block"
                    aria-hidden
                  />
                  <AppBreadcrumb
                    crumbs={trail}
                    className="hidden min-w-0 text-[13px] md:inline-flex md:shrink-0"
                  />
                </>
              ) : null}
            </>
          ) : phoneTrail.length > 0 ? (
            <>
              <span
                className="app-header-crumb-divider mx-2 hidden h-[16px] w-px shrink-0 self-center md:inline-block"
                aria-hidden
              />
              <AppBreadcrumb
                crumbs={phoneTrail}
                className="app-header-phone-feature max-md:ml-0.5 min-w-0 flex-1 text-[13px] md:flex-none md:shrink-0"
              />
            </>
          ) : null}
          {phoneNested && trail.length > 0 ? (
            <>
              <span
                className="app-header-crumb-divider mx-2 hidden h-[16px] w-px shrink-0 self-center md:inline-block"
                aria-hidden
              />
              <AppBreadcrumb
                crumbs={trail}
                className="hidden min-w-0 text-[13px] md:inline-flex md:shrink-0"
              />
            </>
          ) : null}
        </div>
      </div>

      {/* md+: tabs/stepper in header (same breakpoint as wordmark). Phone uses
          sidebar / in-page copies. &lt;lg: free band; lg+: true viewport centre. */}
      <div className="pointer-events-none relative z-[15] hidden min-w-0 flex-1 items-center justify-center md:flex lg:absolute lg:inset-0 lg:flex-none">
        <AppPrimaryTabsSlot
          ref={tabsSlotRef}
          className="pointer-events-auto flex w-max max-w-full items-center justify-center overflow-x-auto"
        />
      </div>

      {/* lg+: keeps right cluster at the trailing edge under the absolute centre slot. */}
      <div className="hidden min-w-0 flex-1 lg:block" aria-hidden />

      <div className="relative z-20 ml-auto flex shrink-0 items-center gap-1 pr-1 max-md:gap-0 max-md:pr-0 sm:pr-4 md:gap-2 md:pr-3 lg:ml-0">
        <AppTopBarTrailingSlot className="flex max-w-[min(100vw-11rem,28rem)] items-center justify-end overflow-x-auto" />
        <div className="hidden lg:contents">
          {isCrossOriginApp() ? (
            <AlphaChromeButton
              title="Open the logged-in SPA (Focus and migrated sections)"
              onClick={() => {
                window.location.assign(appHref("/"));
              }}
            >
              Open app
            </AlphaChromeButton>
          ) : null}
        </div>
        <div className="flex items-center max-md:gap-0 gap-0.5 lg:gap-2">
          {/* Notifications / Create account: search hidden. */}
          {onNotifications || pathname.startsWith("/create-account") ? null : (
            <AppGlobalSearch onOpenChange={setMobileSearchOpen} />
          )}
          {/* Mobile: chat lives in the avatar menu — keep md+ header button. */}
          <span className="hidden md:contents">
            <AssistantChatHeaderButton />
          </span>
          {/*
          Previous phone chat control — moved into AppMobileAccountMenu.
          <AssistantChatHeaderButton />
          */}
          <div className="hidden lg:contents">
            <ColorSchemePicker variant="header" />
          </div>
          {/* Shared guest: no Settings gear (consciously-guest-no-settings-v2). */}
          {sharedGuest ? null : (
          <Link
            href="/settings/account"
            aria-label="Settings"
            aria-current={
              pathname.startsWith("/settings") ? "page" : undefined
            }
            className={`hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors lg:inline-flex ${
              pathname.startsWith("/settings")
                ? "bg-nav-active text-nav-foreground"
                : "text-nav-muted hover:bg-nav-active hover:text-nav-foreground"
            }`}
          >
            <Settings aria-hidden className="size-[18px]" strokeWidth={1.75} />
          </Link>
          )}
          {showAdmin ? (
            <Link
              href="/admin"
              aria-label="Admin"
              aria-current={
                pathname.startsWith("/admin") ? "page" : undefined
              }
              className={`hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors lg:inline-flex ${
                pathname.startsWith("/admin")
                  ? "bg-nav-active text-nav-foreground"
                  : "text-nav-muted hover:bg-nav-active hover:text-nav-foreground"
              }`}
            >
              <Shield aria-hidden className="size-[18px]" strokeWidth={1.75} />
            </Link>
          ) : null}
          {/* Mobile: hide the bell (unread → avatar dot); keep mounted for poller. */}
          <AppNotificationsBell buttonClassName="max-md:hidden" />
          {/*
          Previous always-visible phone bell.
          <AppNotificationsBell />
          */}
          {/* Phone: avatar menu. md–lg: hamburger drawer. lg+: desktop account.
              Shared guest: "Create account" pill replaces the avatar (+ its dot).
              Hidden on /create-account (that screen is the subscribe destination). */}
          {sharedGuest &&
          !pathname.startsWith("/create-account") ? (
            <GuestCreateAccountPill className="ml-3 md:hidden" />
          ) : sharedGuest ? null : (
            <AppMobileAccountMenu
              accountLabel={accountLabel}
              showAdmin={showAdmin}
            />
          )}
          {onToggleSidebar ? (
            <button
              type="button"
              aria-label={mobileSidebarOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileSidebarOpen}
              onClick={onToggleSidebar}
              className={`app-top-bar-menu-btn hidden h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-nav-foreground md:inline-flex lg:hidden${
                mobileSidebarOpen ? " is-open" : ""
              }`}
            >
              <span className="app-top-bar-menu-icon" aria-hidden>
                <span />
                <span />
              </span>
            </button>
          ) : null}
          <div className="hidden lg:block">
            {sharedGuest && !pathname.startsWith("/create-account") ? (
              <GuestCreateAccountPill />
            ) : sharedGuest ? null : (
              <AccountMenu accountLabel={accountLabel} />
            )}
          </div>
        </div>
      </div>
      </div>
      {/*
        Second floating pill under the capsule (tabs / create stepper).
        Pages portal into this via MobileHeaderSubPillPortal.
      */}
      <AppMobileHeaderSubPillSlot className="app-header-subpill-slot md:hidden" />
    </header>
  );
}
