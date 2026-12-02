"use client";

import { SpaAuthRedirect } from "@/components/spa-auth-redirect";

/** Cognito Hosted UI callback completes on the SPA. */
export default function CognitoCallbackPage() {
  return <SpaAuthRedirect label="Finishing sign-in…" />;
}
