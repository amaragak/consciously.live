"use client";

import { SpaAuthRedirect } from "@/components/spa-auth-redirect";

/** Magic-link verify runs on the SPA. */
export default function AuthVerifyPage() {
  return <SpaAuthRedirect label="Signing you in…" />;
}
