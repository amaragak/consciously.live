import { Suspense, lazy } from "react";
import { isNativeApp } from "@/lib/native/native-bridge";

const NativeLoginPage = __NATIVE_BUILD__
  ? lazy(() => import("@/pages/native-login-page"))
  : null;

const WebLoginPage = lazy(() => import("@/pages/web-login-page"));

/**
 * No session — native uses Capacitor login; web signs in on the SPA.
 */
export function LoggedOutShell({
  onNativeAuthHoldChange,
}: {
  onNativeAuthHoldChange?: (hold: boolean) => void;
} = {}) {
  if (NativeLoginPage && isNativeApp()) {
    return (
      <Suspense fallback={null}>
        <NativeLoginPage onAuthHoldChange={onNativeAuthHoldChange} />
      </Suspense>
    );
  }
  return (
    <Suspense fallback={null}>
      <WebLoginPage />
    </Suspense>
  );
}
