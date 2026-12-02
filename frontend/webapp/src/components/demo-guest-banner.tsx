import { isDemoGuestAccount } from "@/lib/auth-session";

/** Clear strip when signed into a password guest (Sam) demo account. */
export function DemoGuestBanner() {
  if (!isDemoGuestAccount()) return null;
  return (
    <div
      role="status"
      className="border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-center text-xs text-amber-950"
    >
      Guest demo account (Sam) — changes reset from Admin › Guest accounts.
    </div>
  );
}
