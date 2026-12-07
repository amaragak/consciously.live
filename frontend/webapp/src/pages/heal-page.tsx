import { useEffect, useMemo, useRef } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { HealHome, HealResolved, HealRested } from "@/components/heal/heal-home";
import { HealItemView } from "@/components/heal/heal-item-view";
import { HealLetterView } from "@/components/heal/heal-letter-view";
import { HealNewThoughtChat } from "@/components/heal/heal-new-thought-chat";
import { HealSupportView } from "@/components/heal/heal-support-view";
import { consumeSuggestHealDraft } from "@/lib/assistant-chat-handoff";
import {
  ensureEntityUrlSlug,
  findEntityByPathSlug,
  healItemHref,
} from "@/lib/entity-href";
import { isArchivedHealItem, isRestingHealItem } from "@/lib/heal-let-it-rest";
import { loadHealStore, saveHealStore } from "@/lib/heal-store";
import { looksLikeUuid } from "@/lib/readable-url";
import { useRouter, useSearchParams } from "@/lib/spa-nav";

export function HealHomePage() {
  return <HealHome />;
}

export function HealRestedPage() {
  return <HealRested />;
}

export function HealResolvedPage() {
  return <HealResolved />;
}

export function HealSupportPage() {
  return <HealSupportView />;
}

export function HealNewPage() {
  const router = useRouter();
  const params = useSearchParams();
  // Chat suggestion Set it up stash (consciously-chat-context-scope) — once per mount.
  const suggestDraftRef = useRef(
    typeof window !== "undefined" ? consumeSuggestHealDraft() : null,
  );
  const suggestDraft = suggestDraftRef.current;
  const seedText = params.get("seed") ?? suggestDraft?.title ?? "";
  const journalThemeKey = params.get("theme");
  const initialSensitive =
    params.get("sensitive") === "1" || suggestDraft?.sensitive === true;
  const initialCarryingKind =
    params.get("carryingKind")?.trim() ||
    suggestDraft?.carryingKind ||
    null;
  const initialJournalIds = suggestDraft?.journalIds ?? [];
  return (
    <HealNewThoughtChat
      seedText={seedText}
      journalThemeKey={journalThemeKey}
      initialSensitive={initialSensitive}
      initialCarryingKind={initialCarryingKind}
      initialJournalIds={initialJournalIds}
      onClose={() => router.push("/heal")}
      onCreated={() => {
        /* navigation to the new item happens inside the chat */
      }}
    />
  );
}

function useResolvedHealItemId(raw: string): string | null {
  return useMemo(() => {
    if (!raw) return null;
    const store = loadHealStore();
    const found = findEntityByPathSlug(store.items, raw);
    return found?.id ?? null;
  }, [raw]);
}

export function HealItemPage() {
  const { itemSlug = "" } = useParams();
  const navigate = useNavigate();
  const decoded = decodeURIComponent(itemSlug);
  const itemId = useResolvedHealItemId(decoded);

  useEffect(() => {
    if (!itemId) return;
    const store = loadHealStore();
    const ensured = ensureEntityUrlSlug(store.items, itemId);
    if (ensured.items !== store.items) {
      saveHealStore({ ...store, items: ensured.items });
    }
    const item = ensured.item ?? store.items.find((x) => x.id === itemId);
    if (!item) return;
    const href = healItemHref(item);
    if (
      href !== `/heal/${encodeURIComponent(decoded)}` ||
      looksLikeUuid(decoded) ||
      decoded.startsWith("heal_")
    ) {
      navigate(href, { replace: true });
    }
  }, [decoded, itemId, navigate]);

  if (!itemId) return <Navigate to="/heal" replace />;
  const item = loadHealStore().items.find((row) => row.id === itemId);
  // Resting / archived items are not openable — manage them on /heal/rested.
  if (item && (isRestingHealItem(item) || isArchivedHealItem(item))) {
    return <Navigate to="/heal/rested" replace />;
  }
  return <HealItemView itemId={itemId} />;
}

export function HealLetterPage() {
  const { itemSlug = "", entrySlug } = useParams();
  const navigate = useNavigate();
  const decoded = decodeURIComponent(itemSlug);
  const itemId = useResolvedHealItemId(decoded);

  useEffect(() => {
    if (!itemId) return;
    const store = loadHealStore();
    const ensured = ensureEntityUrlSlug(store.items, itemId);
    if (ensured.items !== store.items) {
      saveHealStore({ ...store, items: ensured.items });
    }
    const item = ensured.item ?? store.items.find((x) => x.id === itemId);
    if (!item) return;
    const base = healItemHref(item);
    const rest = entrySlug ? `/letter/${encodeURIComponent(entrySlug)}` : "/letter";
    const href = `${base}${rest}`;
    const current = window.location.pathname.replace(/\/$/, "");
    if (current === href) return;
    if (
      looksLikeUuid(decoded) ||
      decoded.startsWith("heal_") ||
      !current.startsWith(base)
    ) {
      navigate(href, { replace: true });
    }
  }, [decoded, entrySlug, itemId, navigate]);

  if (!itemId) return <Navigate to="/heal" replace />;
  return (
    <HealLetterView
      itemId={itemId}
      entryId={entrySlug ? decodeURIComponent(entrySlug) : undefined}
    />
  );
}
