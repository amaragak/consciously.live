/**
 * Heal overview footer — country crisis service from support directory
 * (consciously-heal-carrying-it-v2).
 */

import { useEffect, useState } from "react";
import { Link } from "@/lib/spa-nav";
import {
  crisisServiceForCountry,
  HEAL_SUPPORT_NO_MATCH_COPY,
  healSupportCountryCode,
  loadHealSupportDirectory,
  type HealSupportService,
} from "@/lib/heal-support-directory";

export function HealSupportFooter({ className = "" }: { className?: string }) {
  const [crisis, setCrisis] = useState<HealSupportService | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void loadHealSupportDirectory().then((dir) => {
      const code = healSupportCountryCode();
      if (dir && code) setCrisis(crisisServiceForCountry(dir, code));
      setReady(true);
    });
  }, []);

  if (!ready) {
    return (
      <p className={`text-[12px] leading-relaxed text-muted ${className}`}>
        Heal is support, not therapy.
      </p>
    );
  }

  if (!crisis) {
    return (
      <p className={`text-[12px] leading-relaxed text-muted ${className}`}>
        Heal is support, not therapy. {HEAL_SUPPORT_NO_MATCH_COPY}{" "}
        <Link href="/heal/support" className="font-semibold text-accent-link">
          More support
        </Link>
      </p>
    );
  }

  const phoneBit = crisis.phone
    ? `${crisis.name} ${crisis.phone}${crisis.hours === "24/7" ? ", free, any time" : ""}`
    : crisis.name;

  return (
    <p className={`text-[12px] leading-relaxed text-muted ${className}`}>
      Heal is support, not therapy. If you&apos;re struggling, talk to someone:{" "}
      {phoneBit}.{" "}
      <Link href="/heal/support" className="font-semibold text-accent-link">
        More support
      </Link>
    </p>
  );
}
