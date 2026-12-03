/**
 * Support card + More support sheet (consciously-heal-carrying-it-v2).
 */

import { useEffect, useMemo, useState } from "react";
import {
  HEAL_EYEBROW,
  HEAL_OUTLINE,
  HEAL_PRIMARY,
} from "@/components/heal/heal-bits";
import { BottomSheet } from "@/components/plan/raise-ceiling-panel";
import {
  crisisServiceForCountry,
  HEAL_SUPPORT_NO_MATCH_COPY,
  healSupportCountryCode,
  healSupportNationFromLocale,
  loadHealSupportDirectory,
  servicesForSituation,
  situationForCarryingItem,
  type HealSupportCountry,
  type HealSupportDirectory,
  type HealSupportService,
} from "@/lib/heal-support-directory";
import type { HealItem } from "@/lib/heal-store";
import { readStoredSupportNation } from "@/lib/support-country";

function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

function ServiceActions({
  service,
}: {
  service: HealSupportService;
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {service.phone ? (
        <a href={telHref(service.phone)} className={HEAL_PRIMARY}>
          Call {service.phone}
        </a>
      ) : null}
      {service.chat ? (
        <a
          href={service.chat}
          target="_blank"
          rel="noreferrer"
          className={HEAL_OUTLINE}
        >
          Online chat
        </a>
      ) : null}
      {!service.phone && service.website ? (
        <a
          href={service.website}
          target="_blank"
          rel="noreferrer"
          className={HEAL_OUTLINE}
        >
          Visit site
        </a>
      ) : null}
    </div>
  );
}

export function useHealSupportForSituation(
  type: HealItem["type"],
  opts?: { sexual?: boolean },
) {
  const [dir, setDir] = useState<HealSupportDirectory | null>(null);
  useEffect(() => {
    void loadHealSupportDirectory().then(setDir);
  }, []);

  const countryCode = healSupportCountryCode();
  const nation =
    countryCode === "GB"
      ? readStoredSupportNation() ||
        healSupportNationFromLocale(
          typeof navigator !== "undefined" ? navigator.language : null,
        )
      : null;

  const situation = situationForCarryingItem(type, {
    sexual: opts?.sexual === true || type === "assault",
  });

  const services = useMemo(() => {
    if (!dir || !countryCode) return [];
    return servicesForSituation(dir, countryCode, situation, nation);
  }, [dir, countryCode, situation, nation]);

  const country: HealSupportCountry | null =
    dir && countryCode ? dir.countries[countryCode] ?? null : null;

  const crisis =
    dir && countryCode ? crisisServiceForCountry(dir, countryCode) : null;

  return {
    dir,
    countryCode,
    country,
    nation,
    situation,
    services,
    crisis,
    noMatchLink: dir?.no_match.link ?? "https://findahelpline.com",
  };
}

export function useHealSupportForItem(item: HealItem) {
  return useHealSupportForSituation(item.type, {
    sexual: item.supportSexual === true,
  });
}

/** Inline support card for Heal › New carrying-it first reply. */
export function HealSupportPreviewCard({
  type,
  sexual = false,
}: {
  type: HealItem["type"];
  sexual?: boolean;
}) {
  const { services, country, noMatchLink } = useHealSupportForSituation(type, {
    sexual,
  });
  const primary = services[0] ?? null;
  if (!primary) {
    return (
      <div className="mt-3 rounded-2xl border border-border bg-card p-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <p className="text-[14px] leading-snug text-foreground">
          {HEAL_SUPPORT_NO_MATCH_COPY}
        </p>
        <a
          href={noMatchLink}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex cursor-pointer text-[13px] font-semibold text-accent-strong"
        >
          Find a helpline near you
        </a>
      </div>
    );
  }
  return (
    <div className="mt-3 rounded-2xl border border-border bg-card p-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <p className="font-display text-[18px] leading-snug text-foreground">
        {primary.name}
      </p>
      {primary.description ? (
        <p className="mt-1 text-[13px] leading-snug text-muted">
          {primary.description}
          {primary.regions?.length &&
          !country?.name.includes(primary.regions[0]!)
            ? ` · ${primary.regions.join(", ")}`
            : null}
        </p>
      ) : null}
      <ServiceActions service={primary} />
    </div>
  );
}

export function HealSupportCard({
  item,
  onMore,
}: {
  item: HealItem;
  onMore: () => void;
}) {
  const { services, country, noMatchLink } = useHealSupportForItem(item);
  const primary = services[0] ?? null;

  if (!primary) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <h2 className={HEAL_EYEBROW}>Support</h2>
        <p className="mt-3 text-[15px] leading-snug text-foreground">
          {HEAL_SUPPORT_NO_MATCH_COPY}
        </p>
        <a
          href={noMatchLink}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex cursor-pointer text-[13px] font-semibold text-accent-strong"
        >
          Find a helpline near you
        </a>
        <button
          type="button"
          className="mt-3 block cursor-pointer text-[13px] font-semibold text-accent-strong"
          onClick={onMore}
        >
          More support ›
        </button>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      {/* Was: serif display title only (heal-details-slider → SUPPORT eyebrow + sans). */}
      <h2 className={HEAL_EYEBROW}>Support</h2>
      <p className="mt-3 text-[17px] font-semibold leading-snug text-foreground">
        {primary.name}
      </p>
      {primary.description ? (
        <p className="mt-1.5 text-[14px] leading-snug text-muted">
          {primary.description}
          {primary.regions?.length && !country?.name.includes(primary.regions[0]!)
            ? ` · ${primary.regions.join(", ")}`
            : null}
        </p>
      ) : null}
      <ServiceActions service={primary} />
      <button
        type="button"
        className="mt-3 cursor-pointer text-[13px] font-semibold text-accent-strong"
        onClick={onMore}
      >
        More support ›
      </button>
    </section>
  );
}

export function HealMoreSupportSheet({
  item,
  open,
  onClose,
}: {
  item: HealItem;
  open: boolean;
  onClose: () => void;
}) {
  const { services, country, crisis, countryCode } =
    useHealSupportForItem(item);

  return (
    <BottomSheet open={open} onClose={onClose} title="More support" top={80}>
      <div className="flex flex-col gap-5 px-1 pb-3">
        {services.length ? (
          <ul className="space-y-4">
            {services.map((svc) => (
              <li key={`${svc.name}-${svc.phone ?? svc.chat ?? ""}`}>
                <p className="font-display text-[18px] leading-snug">
                  {svc.name}
                </p>
                {svc.description ? (
                  <p className="mt-1 text-[14px] text-muted">{svc.description}</p>
                ) : null}
                <ServiceActions service={svc} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] leading-snug text-foreground">
            {HEAL_SUPPORT_NO_MATCH_COPY}
          </p>
        )}

        {country?.emergency?.number ? (
          <div>
            <p className="text-[13px] font-semibold text-foreground">
              If you&apos;re in danger now
            </p>
            <a
              href={telHref(country.emergency.number)}
              className={`${HEAL_PRIMARY} mt-2`}
            >
              Call {country.emergency.number}
            </a>
          </div>
        ) : null}

        {crisis ? (
          <div>
            <p className="text-[13px] font-semibold text-foreground">
              If you&apos;re struggling to cope
            </p>
            <p className="mt-1 font-display text-[17px]">{crisis.name}</p>
            <ServiceActions service={crisis} />
          </div>
        ) : null}

        <p className="text-[12px] text-muted">
          Shown for {country?.name ?? countryCode ?? "your country"}.
        </p>
      </div>
    </BottomSheet>
  );
}
