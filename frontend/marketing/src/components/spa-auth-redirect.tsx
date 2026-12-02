"use client";

import { useEffect } from "react";
import { appHref } from "@/lib/app-origins";

/**
 * Hard-redirect marketing `/login` and `/auth/*` to the SPA (path + query preserved).
 */
export function SpaAuthRedirect({ label = "Opening sign-in…" }: { label?: string }) {
  useEffect(() => {
    const path = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    window.location.replace(appHref(path));
  }, []);

  return (
    <div className="mx-auto max-w-md px-4 py-20 text-sm text-muted">{label}</div>
  );
}
