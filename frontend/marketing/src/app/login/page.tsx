"use client";

import { SpaAuthRedirect } from "@/components/spa-auth-redirect";

/** Auth lives on the SPA — bounce /login here to app.consciously.live. */
export default function LoginPage() {
  return <SpaAuthRedirect label="Opening sign-in…" />;
}
