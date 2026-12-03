/**
 * Heal support directory — loads public/heal/support-services.json
 * (consciously-heal-carrying-it-v2).
 */

import type { HealType } from "@/lib/heal-store";
import { readStoredSupportCountry } from "@/lib/support-country";

export type HealSupportSituation =
  | "crisis"
  | "sexual_violence"
  | "domestic_abuse"
  | "victim_support"
  | "bereavement"
  | "serious_illness";

export type HealSupportService = {
  name: string;
  situations: HealSupportSituation[];
  phone?: string;
  text?: string;
  chat?: string;
  website?: string;
  description?: string;
  hours?: string;
  languages?: string[];
  regions?: string[];
  source?: string;
  checked?: string;
  status?: "verified" | "needs_check" | string;
};

export type HealSupportCountry = {
  name: string;
  emergency: { number: string; also?: string[] };
  services: HealSupportService[];
};

export type HealSupportDirectory = {
  version: string;
  review_every_days: number;
  hide_if_unchecked_days: number;
  situations: Record<string, string>;
  fallback_order: Record<string, HealSupportSituation[]>;
  no_match: { link: string };
  countries: Record<string, HealSupportCountry>;
};

let cached: HealSupportDirectory | null = null;
let loadPromise: Promise<HealSupportDirectory | null> | null = null;

export async function loadHealSupportDirectory(): Promise<HealSupportDirectory | null> {
  if (cached) return cached;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    try {
      const res = await fetch("/heal/support-services.json", {
        cache: "force-cache",
      });
      if (!res.ok) return null;
      const data = (await res.json()) as HealSupportDirectory;
      cached = data;
      return data;
    } catch {
      return null;
    } finally {
      loadPromise = null;
    }
  })();
  return loadPromise;
}

/** Prefer account/stored support country; never IP alone. */
export function healSupportCountryCode(
  accountCountry?: string | null,
): string | null {
  const account = accountCountry?.trim().toUpperCase();
  if (account) return account;
  return readStoredSupportCountry();
}

export function healSupportNationFromLocale(
  locale?: string | null,
): string | null {
  const l = (locale ?? "").toLowerCase();
  if (l.includes("gb-sct") || l.includes("scotland")) return "Scotland";
  if (l.includes("gb-wls") || l.includes("wales")) return "Wales";
  if (l.includes("gb-nir") || l.includes("northern ireland")) {
    return "Northern Ireland";
  }
  if (l.includes("gb-eng") || l.includes("england")) return "England";
  return null;
}

export function situationForCarryingItem(
  type: HealType,
  opts?: { sexual?: boolean },
): HealSupportSituation {
  const sexual = opts?.sexual === true;
  switch (type) {
    case "assault":
      return sexual ? "sexual_violence" : "victim_support";
    case "abuse":
      return sexual ? "sexual_violence" : "domestic_abuse";
    case "loss":
    case "grief":
      return "bereavement";
    case "illness":
      return "serious_illness";
    default:
      return "crisis";
  }
}

function daysSince(iso: string | undefined, now = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return (now - t) / 86400000;
}

export function isServiceVisible(
  service: HealSupportService,
  hideIfUncheckedDays: number,
  now = Date.now(),
): boolean {
  if (service.status === "needs_check") return false;
  const age = daysSince(service.checked, now);
  if (age != null && age > hideIfUncheckedDays) return false;
  return true;
}

export function servicesForSituation(
  dir: HealSupportDirectory,
  countryCode: string,
  situation: HealSupportSituation,
  nation?: string | null,
): HealSupportService[] {
  const country = dir.countries[countryCode.toUpperCase()];
  if (!country) return [];
  const order = dir.fallback_order[situation] ?? [situation, "crisis"];
  const out: HealSupportService[] = [];
  const seen = new Set<string>();
  for (const sit of order) {
    for (const svc of country.services) {
      if (!svc.situations?.includes(sit)) continue;
      if (!isServiceVisible(svc, dir.hide_if_unchecked_days)) continue;
      if (nation && svc.regions?.length) {
        const match = svc.regions.some(
          (r) => r.toLowerCase() === nation.toLowerCase(),
        );
        if (!match) continue;
      }
      const key = `${svc.name}|${svc.phone ?? ""}|${svc.chat ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(svc);
    }
  }
  // UK without nation: still show region-labelled services.
  if (!out.length && countryCode.toUpperCase() === "GB" && !nation) {
    for (const sit of order) {
      for (const svc of country.services) {
        if (!svc.situations?.includes(sit)) continue;
        if (!isServiceVisible(svc, dir.hide_if_unchecked_days)) continue;
        const key = `${svc.name}|${svc.phone ?? ""}|${svc.chat ?? ""}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(svc);
      }
    }
  }
  return out;
}

export function crisisServiceForCountry(
  dir: HealSupportDirectory,
  countryCode: string,
): HealSupportService | null {
  return (
    servicesForSituation(dir, countryCode, "crisis")[0] ?? null
  );
}

export const HEAL_SUPPORT_NO_MATCH_COPY =
  "We don't have support services listed for your country yet. If you're in danger, call your local emergency number. A local support service or your doctor can help you find the right support for this.";

/** Static list for Settings — keep in sync with public/heal/support-services.json. */
export const HEAL_SUPPORT_COUNTRY_OPTIONS: Array<{ code: string; name: string }> =
  [
    { code: "AU", name: "Australia" },
    { code: "AT", name: "Austria" },
    { code: "BE", name: "Belgium" },
    { code: "BG", name: "Bulgaria" },
    { code: "CA", name: "Canada" },
    { code: "HR", name: "Croatia" },
    { code: "CY", name: "Cyprus" },
    { code: "CZ", name: "Czechia" },
    { code: "DK", name: "Denmark" },
    { code: "EE", name: "Estonia" },
    { code: "FI", name: "Finland" },
    { code: "FR", name: "France" },
    { code: "DE", name: "Germany" },
    { code: "GR", name: "Greece" },
    { code: "HU", name: "Hungary" },
    { code: "IE", name: "Ireland" },
    { code: "IT", name: "Italy" },
    { code: "LV", name: "Latvia" },
    { code: "LT", name: "Lithuania" },
    { code: "LU", name: "Luxembourg" },
    { code: "MT", name: "Malta" },
    { code: "NL", name: "Netherlands" },
    { code: "NZ", name: "New Zealand" },
    { code: "NO", name: "Norway" },
    { code: "PL", name: "Poland" },
    { code: "PT", name: "Portugal" },
    { code: "RO", name: "Romania" },
    { code: "SK", name: "Slovakia" },
    { code: "SI", name: "Slovenia" },
    { code: "ES", name: "Spain" },
    { code: "SE", name: "Sweden" },
    { code: "CH", name: "Switzerland" },
    { code: "GB", name: "United Kingdom" },
    { code: "US", name: "United States" },
  ];
