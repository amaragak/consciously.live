/**
 * App-wide toast bus. One toast at a time; AppToastHost renders it.
 */

export type AppToastAction = {
  label: string;
  onClick: () => void;
};

export type AppToastVariant = "default" | "offline";

export type AppToastNotice = {
  id: number;
  message: string;
  action?: AppToastAction;
  variant?: AppToastVariant;
  durationMs?: number;
};

type Listener = (notice: AppToastNotice | null) => void;

let nextId = 1;
let current: AppToastNotice | null = null;
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l(current);
}

export function subscribeAppToast(listener: Listener): () => void {
  listeners.add(listener);
  listener(current);
  return () => listeners.delete(listener);
}

export function pushAppToast(
  message: string,
  opts?: {
    action?: AppToastAction;
    variant?: AppToastVariant;
    durationMs?: number;
  },
): void {
  const text = message.trim();
  if (!text) return;
  current = {
    id: nextId++,
    message: text,
    ...(opts?.action ? { action: opts.action } : {}),
    ...(opts?.variant ? { variant: opts.variant } : {}),
    ...(opts?.durationMs != null ? { durationMs: opts.durationMs } : {}),
  };
  emit();
}

export function dismissAppToast(): void {
  if (!current) return;
  current = null;
  emit();
}

/** Extra lift above the tab bar for a docked composer / writing bar (px). */
export function setAppToastDockExtraPx(px: number): void {
  if (typeof document === "undefined") return;
  document.documentElement.style.setProperty(
    "--app-toast-dock-extra",
    `${Math.max(0, Math.round(px))}px`,
  );
}
