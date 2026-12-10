import { Suspense } from "react";
import { FocusSectionTabs } from "@/components/focus-section-chrome";
import { FocusTimerView } from "@/components/focus-timer-view";
import { useTabScrollRestore } from "@/hooks/use-tab-scroll-restore";
import { useMinWidth } from "@/hooks/use-min-width";

export function FocusPage() {
  useTabScrollRestore();
  const wide = useMinWidth(768);
  return (
    <Suspense fallback={null}>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Mobile tabs live in the navy hero (consciously-focus-paisley). */}
        {wide ? <FocusSectionTabs /> : null}
        <FocusTimerView />
      </div>
    </Suspense>
  );
}
