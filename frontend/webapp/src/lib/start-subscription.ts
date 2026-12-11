/**
 * Post-signup subscription hook (consciously-guest-subscribe §4).
 *
 * Called after a real account is created from the guest Create account
 * screen (Apple / Google / email). Payment providers are not wired yet.
 */

const ACTIVE_KEY = "mm_subscription_active_v1";
const PENDING_KEY = "mm_subscription_pending_v1";

export type SubscriptionUser = {
  userId?: string | null;
  email?: string | null;
};

/**
 * Mark that the next successful non-guest session should run
 * `startSubscription` (email Continue path leaves this page for /login).
 */
export function markSubscriptionPending(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PENDING_KEY, "1");
  } catch {
    /* */
  }
}

export function clearSubscriptionPending(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PENDING_KEY);
  } catch {
    /* */
  }
}

export function hasSubscriptionPending(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(PENDING_KEY) === "1";
  } catch {
    return false;
  }
}

export function isSubscriptionMarkedActive(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(ACTIVE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Start the paid subscription for a newly created account.
 *
 * TODO(consciously-guest-subscribe): integrate Stripe Checkout on web and
 * App Store / Google Play billing in the native apps. Until then this only
 * marks the account active locally so onboarding + guest-draft restore can
 * be tested end to end.
 */
export async function startSubscription(
  user?: SubscriptionUser | null,
): Promise<void> {
  clearSubscriptionPending();
  // TODO(consciously-guest-subscribe): Stripe (web) / App Store / Play.
  // Soft-mark active so the rest of the guest → account flow can run.
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ACTIVE_KEY, "1");
    } catch {
      /* */
    }
  }
  void user;
}
