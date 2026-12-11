"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { BottomSheet } from "@/components/plan/raise-ceiling-panel";
import {
  GUEST_UPGRADE_REQUEST_EVENT,
  guestUpgradeCopy,
  isSharedGuestSession,
  openGuestSignUp,
  registerGuestNavigator,
  restoreGuestCreateDraft,
  saveGuestCreateDraft,
  type GuestUpgradeRequest,
} from "@/lib/shared-guest";

/**
 * Global host: any call site fires `requestGuestUpgradeSheet(...)` and this
 * opens the sign-up bottom sheet (consciously-guest-account-v4 §4–5).
 * Also gives the shared-guest helpers a router so they can navigate.
 */
export function GuestUpgradeSheetHost() {
  const navigate = useNavigate();
  const location = useLocation();
  const [req, setReq] = useState<GuestUpgradeRequest | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    registerGuestNavigator((to) => {
      void navigate(to);
    });
    return () => registerGuestNavigator(null);
  }, [navigate]);

  useEffect(() => {
    const onRequest = (e: Event) => {
      if (!isSharedGuestSession()) return;
      const detail = (e as CustomEvent<GuestUpgradeRequest>).detail;
      if (!detail) return;
      setReq(detail);
      setOpen(true);
    };
    window.addEventListener(GUEST_UPGRADE_REQUEST_EVENT, onRequest);
    return () =>
      window.removeEventListener(GUEST_UPGRADE_REQUEST_EVENT, onRequest);
  }, []);

  // After sign-up (and onboarding): return to the create flow's final step.
  // No-op for guests, with no draft, on /login or /onboarding.
  useEffect(() => {
    restoreGuestCreateDraft();
  }, [location.pathname]);

  const close = useCallback(() => setOpen(false), []);

  if (!req) return null;
  const copy = guestUpgradeCopy(req);

  return (
    <BottomSheet
      open={open}
      onClose={close}
      title={copy.title}
      titleStyle="display"
      heightMode="fit"
      top={120}
    >
      <div className="px-[18px] pb-[max(1rem,env(safe-area-inset-bottom))]">
        <p className="text-[14.5px] leading-[1.45] text-muted">{copy.body}</p>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            // Create flows: keep the guest's local choices for after sign-up
            // (only here — "Keep looking" leaves nothing behind).
            if (req.draft) saveGuestCreateDraft(req.draft);
            openGuestSignUp(req.next ?? req.draft?.resumePath);
          }}
          className="accent-fill-gradient mt-4 inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full text-[15px] font-semibold text-on-accent transition-opacity hover:opacity-90"
        >
          {copy.primary}
        </button>
        <button
          type="button"
          onClick={close}
          className="mt-3 block w-full cursor-pointer text-center text-[14.5px] font-semibold text-[#8A6424] transition-opacity hover:opacity-80"
        >
          Keep looking
        </button>
        {copy.fine ? (
          <p className="mt-2 text-center text-[12.5px] text-muted/70">
            {copy.fine}
          </p>
        ) : null}
      </div>
    </BottomSheet>
  );
}
