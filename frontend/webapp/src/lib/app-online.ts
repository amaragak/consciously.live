/**
 * App online/offline state (consciously-offline-mode).
 *
 * navigator.onLine alone is wrong for captive Wi‑Fi / "connected" with no
 * internet — we probe the API. Any HTTP response means reachable; fetch throw
 * / timeout means offline for the banner and requireOnline gates.
 */

import { pushAppToast } from "@/lib/app-toast";

export type AppOnlinePhase = "online" | "offline" | "back_online";

type Listener = () => void;

const listeners = new Set<Listener>();

const PROBE_TIMEOUT_MS = 4_000;
const PROBE_INTERVAL_MS = 12_000;

let phase: AppOnlinePhase =
  typeof navigator !== "undefined" && navigator.onLine === false
    ? "offline"
    : "online";
let backOnlineUntil = 0;
let bootstrapped = false;
let lastProbeOk =
  typeof navigator === "undefined" ? true : navigator.onLine !== false;
let probeTimer: number | null = null;
let probeInFlight: Promise<boolean> | null = null;

function emit() {
  for (const fn of listeners) fn();
}

function setPhase(next: AppOnlinePhase) {
  if (phase === next) return;
  phase = next;
  if (typeof document !== "undefined") {
    const h =
      next === "offline" || next === "back_online"
        ? "var(--app-offline-bar-h-active, 0px)"
        : "0px";
    document.documentElement.style.setProperty("--app-offline-bar-h", h);
    document.documentElement.dataset.appOffline =
      next === "online" ? "0" : "1";
  }
  emit();
}

function readNavigatorOnline(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine !== false;
}

function apiBaseForProbe(): string | null {
  const u = import.meta.env.VITE_MEDIMADE_API_URL;
  if (!u || typeof u !== "string") return null;
  const t = u.trim();
  if (!t) return null;
  return t.endsWith("/") ? t.slice(0, -1) : t;
}

/**
 * True when the API origin answers at all (including 4xx). False on timeout,
 * DNS failure, or airplane mode. Does not send credentials.
 *
 * Do not trust navigator.onLine alone — the iOS Simulator (and sometimes
 * Capacitor Network) reports offline while the API is reachable. Always probe.
 */
export async function probeAppReachable(): Promise<boolean> {
  const base = apiBaseForProbe();
  if (!base) {
    lastProbeOk = true;
    return true;
  }
  if (probeInFlight) return probeInFlight;

  const run = (async () => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
    try {
      // Public GET. Any HTTP response (incl. 4xx/5xx) means the API is reachable.
      // Do not use OPTIONS + no-cors — that method is illegal in no-cors mode and
      // always throws, which falsely stuck the banner on while online.
      // On iOS, CapacitorHttp routes this API origin through native HTTP (CORS).
      const res = await fetch(`${base}/auth/cognito/config`, {
        method: "GET",
        cache: "no-store",
        credentials: "omit",
        signal: ctrl.signal,
      });
      lastProbeOk = typeof res.status === "number";
      return lastProbeOk;
    } catch {
      lastProbeOk = false;
      return false;
    } finally {
      window.clearTimeout(timer);
      probeInFlight = null;
    }
  })();

  probeInFlight = run;
  return run;
}

export function getAppOnlinePhase(): AppOnlinePhase {
  return phase;
}

export function isAppOnline(): boolean {
  return phase === "online" || phase === "back_online";
}

export function isAppOffline(): boolean {
  return phase === "offline";
}

export function subscribeAppOnline(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Phrase after “Connect to …”, e.g. "create a meditation." */
export function requireOnline(connectTo: string): boolean {
  if (!isAppOffline()) return true;
  const phrase = connectTo.trim().replace(/\.$/, "");
  pushAppToast(`You're offline. Connect to ${phrase}.`, {
    variant: "offline",
    durationMs: 3000,
  });
  return false;
}

export function markBackOnlineSynced(): void {
  if (phase !== "offline" && phase !== "back_online") return;
  backOnlineUntil = Date.now() + 2200;
  setPhase("back_online");
  window.setTimeout(() => {
    if (Date.now() >= backOnlineUntil && lastProbeOk) {
      setPhase("online");
    }
  }, 2300);
}

function onWentOffline() {
  backOnlineUntil = 0;
  lastProbeOk = false;
  setPhase("offline");
}

/** Apply probe result to banner phase. */
export async function refreshAppOnlineFromProbe(): Promise<boolean> {
  const ok = await probeAppReachable();
  if (ok) {
    if (phase === "offline") markBackOnlineSynced();
    else if (phase !== "back_online") setPhase("online");
  } else {
    onWentOffline();
  }
  return ok;
}

function onWentOnline() {
  void refreshAppOnlineFromProbe();
}

function onVisibilityOrFocus() {
  if (typeof document !== "undefined" && document.visibilityState === "hidden") {
    return;
  }
  void refreshAppOnlineFromProbe();
}

function startProbeLoop() {
  if (probeTimer != null) return;
  probeTimer = window.setInterval(() => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return;
    }
    void refreshAppOnlineFromProbe();
  }, PROBE_INTERVAL_MS);
}

export function installAppOnlineListeners(): void {
  if (bootstrapped || typeof window === "undefined") return;
  bootstrapped = true;

  if (!readNavigatorOnline()) {
    phase = "offline";
    lastProbeOk = false;
  } else {
    phase = "online";
    lastProbeOk = true;
  }

  if (typeof document !== "undefined") {
    document.documentElement.style.setProperty(
      "--app-offline-bar-h",
      phase === "offline" ? "var(--app-offline-bar-h-active, 0px)" : "0px",
    );
    document.documentElement.dataset.appOffline = phase === "offline" ? "1" : "0";
  }

  window.addEventListener("offline", () => {
    // Optimistic banner; API probe may clear it (sim often lies about offline).
    onWentOffline();
    void refreshAppOnlineFromProbe();
  });
  window.addEventListener("online", onWentOnline);
  window.addEventListener("focus", onVisibilityOrFocus);
  document.addEventListener("visibilitychange", onVisibilityOrFocus);
  // Capacitor Network flips fast on airplane mode / Wi‑Fi loss. Treat disconnect
  // as a hint, then confirm with the API — Simulator Network.connected is flaky.
  void import("@capacitor/network")
    .then(({ Network }) => {
      void Network.addListener("networkStatusChange", (status) => {
        if (!status.connected) {
          onWentOffline();
          void refreshAppOnlineFromProbe();
        } else onWentOnline();
      });
      void Network.getStatus().then((status) => {
        if (!status.connected) {
          onWentOffline();
          void refreshAppOnlineFromProbe();
        }
      });
    })
    .catch(() => {
      /* plugin unavailable — browser events + probe still run */
    });
  startProbeLoop();

  // Confirm immediately — Wi‑Fi-without-internet often reports onLine=true;
  // Simulator often reports onLine=false while the API is fine.
  void refreshAppOnlineFromProbe();
}
