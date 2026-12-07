/**
 * Remember Manifest vision board collapsed/expanded (consciously-custom-rules-vb-collapse).
 */

import {
  readAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";

const LS_KEY = "mm_manifest_vb_collapsed_v1";

export function loadManifestVisionBoardCollapsed(): boolean {
  const raw = readAccountLocalStorage(LS_KEY);
  return raw === "1" || raw === "true";
}

export function saveManifestVisionBoardCollapsed(collapsed: boolean): void {
  writeAccountLocalStorage(LS_KEY, collapsed ? "1" : "0");
}
