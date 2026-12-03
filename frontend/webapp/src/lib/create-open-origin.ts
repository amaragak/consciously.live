/**
 * When Create is opened from another feature (Heal item, journal entry, Chat),
 * remember where to show as the mobile header parent and where Back should go.
 * (consciously-heal-right-now-fix-v2)
 */

import { findEntityByPathSlug, healItemHref } from "@/lib/entity-href";
import { loadHealStore } from "@/lib/heal-store";

export type CreateOpenOrigin = {
  label: string;
  href: string;
};

const SESSION_KEY = "mm_create_open_origin_v1";

export function rememberCreateOpenOrigin(origin: CreateOpenOrigin): void {
  if (typeof window === "undefined") return;
  const label = origin.label.trim();
  const href = origin.href.trim();
  if (!label || !href) return;
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ label, href }));
  } catch {
    /* ignore */
  }
}

export function clearCreateOpenOrigin(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function readRememberedCreateOpenOrigin(): CreateOpenOrigin | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CreateOpenOrigin>;
    const label = typeof parsed.label === "string" ? parsed.label.trim() : "";
    const href = typeof parsed.href === "string" ? parsed.href.trim() : "";
    if (!label || !href) return null;
    return { label, href };
  } catch {
    return null;
  }
}

function originFromHealKey(healKey: string): CreateOpenOrigin | null {
  const key = healKey.trim();
  if (!key) return null;
  const store = loadHealStore();
  const item =
    findEntityByPathSlug(store.items, key) ??
    store.items.find((row) => row.id === key) ??
    null;
  if (!item) return null;
  return {
    label: item.title.trim() || "Heal",
    href: healItemHref(item),
  };
}

/**
 * Resolve Create's feature origin from the create URL search (and optional
 * session remember). Returns null when Create was opened from Meditate / elsewhere.
 */
export function resolveCreateOpenOrigin(
  search: string | null | undefined,
): CreateOpenOrigin | null {
  if (typeof window === "undefined") return null;
  const qs = new URLSearchParams(search ?? window.location.search);
  const healKey = qs.get("fromHeal")?.trim();
  if (healKey) {
    const fromHeal = originFromHealKey(healKey);
    if (fromHeal) {
      rememberCreateOpenOrigin(fromHeal);
      return fromHeal;
    }
  }
  if (qs.get("fromJournal") === "1") {
    const remembered = readRememberedCreateOpenOrigin();
    if (remembered?.href.startsWith("/journal")) return remembered;
  }
  if (qs.get("fromChat") === "1") {
    const remembered = readRememberedCreateOpenOrigin();
    if (remembered?.href.startsWith("/chat")) return remembered;
  }
  // Explicit returnTo / returnLabel (optional handoff).
  const returnTo = qs.get("returnTo")?.trim();
  const returnLabel = qs.get("returnLabel")?.trim();
  if (returnTo && returnLabel) {
    const origin = { label: returnLabel, href: returnTo };
    rememberCreateOpenOrigin(origin);
    return origin;
  }
  // No feature handoff in the URL — clear stale session and use Meditate trail.
  if (!healKey && qs.get("fromJournal") !== "1" && qs.get("fromChat") !== "1") {
    clearCreateOpenOrigin();
  }
  return null;
}
