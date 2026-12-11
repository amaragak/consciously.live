"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ColorSchemePicker,
  COLOR_SCHEME_OPTIONS_HOME_V2,
} from "@consciously/common";
import { PreviousVersionsMenu } from "@/components/previous-versions-menu";
import { appHref } from "@/lib/app-origins";
import {
  getMedimadeSessionJwt,
  isMedimadeSessionActive,
} from "@/lib/medimade-api";

const ICON_BUTTON =
  "inline-flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-full border border-[var(--hv2-hero-divider)] text-[var(--hv2-hero-fg)] [&::-webkit-details-marker]:hidden";

function hasSession(): boolean {
  return isMedimadeSessionActive() && Boolean(getMedimadeSessionJwt());
}

function UserIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

export function Nh2AccountButton() {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const sync = () => setSignedIn(hasSession());
    sync();
    window.addEventListener("medimade-session-changed", sync);
    return () => window.removeEventListener("medimade-session-changed", sync);
  }, []);

  if (signedIn) return <Nh2AccountMenu />;

  return (
    <a href={appHref("/login")} aria-label="Sign in" className={ICON_BUTTON}>
      <UserIcon />
    </a>
  );
}

function Nh2AccountMenu() {
  const detailsRef = useRef<HTMLDetailsElement | null>(null);
  const [greeting, setGreeting] = useState("Signed in");

  useEffect(() => {
    void import("@/lib/medimade-api").then((m) => {
      setGreeting(
        m.getMedimadeSessionDisplayName() ||
          m.getMedimadeSessionEmail() ||
          "Signed in",
      );
    });
  }, []);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const el = detailsRef.current;
      if (!el?.open) return;
      if (e.target instanceof Node && !el.contains(e.target)) el.open = false;
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  const close = () => {
    if (detailsRef.current) detailsRef.current.open = false;
  };

  return (
    <details ref={detailsRef} className="relative z-50">
      <summary aria-label="Account menu" className={ICON_BUTTON}>
        <UserIcon />
      </summary>
      <div className="absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded-xl border border-[var(--hv2-line)] bg-[var(--hv2-ivory)] py-1.5 text-[var(--hv2-ink)] shadow-lg">
        <p className="truncate px-4 py-2.5 text-sm text-[var(--hv2-muted)]">
          Hi, <span className="font-medium text-[var(--hv2-ink)]">{greeting}</span>
        </p>
        <div className="my-1 border-t border-[var(--hv2-line)]" role="separator" />
        <div className="px-3 py-2">
          <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--hv2-muted)]">
            Appearance
          </p>
          <ColorSchemePicker
            className="w-full [&_button]:w-full [&_button]:justify-between"
            options={COLOR_SCHEME_OPTIONS_HOME_V2}
          />
        </div>
        <div className="my-1 border-t border-[var(--hv2-line)]" role="separator" />
        <Link
          href="/profile"
          onClick={close}
          className="block w-full px-4 py-2 text-left text-sm font-medium hover:bg-[var(--hv2-sand)]"
        >
          Profile
        </Link>
        <button
          type="button"
          onClick={() => {
            close();
            void import("@/lib/medimade-api").then((m) => m.clearMedimadeSession());
          }}
          className="block w-full px-4 py-2 text-left text-sm text-[var(--hv2-muted)] hover:bg-[var(--hv2-sand)]"
        >
          Sign out
        </button>
        <PreviousVersionsMenu onNavigate={close} />
      </div>
    </details>
  );
}
