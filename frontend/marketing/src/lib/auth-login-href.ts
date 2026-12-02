"use client";

import { useEffect, useState } from "react";
import { appHref } from "@/lib/app-origins";
import {
  COLOR_SCHEME_CHANGED_EVENT,
  getLiveColorScheme,
  withAuthColorSchemeQuery,
} from "@/lib/color-scheme";

/** Absolute SPA login URL (auth no longer lives on marketing). */
export function authLoginHref(path = "/login"): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  if (typeof window === "undefined") return appHref(p);
  return appHref(withAuthColorSchemeQuery(p, getLiveColorScheme()));
}

/** Login URL that carries the mode currently showing on the site. */
export function useAuthLoginHref(path = "/login"): string {
  const [href, setHref] = useState(() => authLoginHref(path));

  useEffect(() => {
    const sync = () => setHref(authLoginHref(path));
    sync();
    window.addEventListener(COLOR_SCHEME_CHANGED_EVENT, sync);
    return () => window.removeEventListener(COLOR_SCHEME_CHANGED_EVENT, sync);
  }, [path]);

  return href;
}
