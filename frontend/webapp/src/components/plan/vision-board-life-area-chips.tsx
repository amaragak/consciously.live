/**
 * Optional life-area chip row for vision board create / upload / picture
 * (consciously-vision-board-start-flow).
 */

import { LifeAreaChip } from "@/components/plan/life-area-chip";

export type VisionBoardLifeAreaOption = {
  id: string;
  title: string;
  colorId?: string | null;
};

export function VisionBoardLifeAreaChips({
  areas,
  selectedId,
  onSelect,
}: {
  areas: VisionBoardLifeAreaOption[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  if (!areas.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {areas.map((area) => {
        const on = selectedId === area.id;
        return (
          <button
            key={area.id}
            type="button"
            onClick={() => onSelect(on ? null : area.id)}
            className={`cursor-pointer rounded-full ${
              on ? "ring-2 ring-foreground ring-offset-2 ring-offset-card" : ""
            }`}
          >
            <LifeAreaChip
              label={area.title}
              colorId={area.colorId}
              dreamId={area.id}
              className={on ? "border-foreground" : ""}
            />
          </button>
        );
      })}
    </div>
  );
}
