"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { SelectChevron } from "@/components/select-chevron";

/** Card row on desktop; snap-scrolling swipe row with page dots on mobile. */
export function Nh2SwipeRow({
  count,
  children,
}: {
  count: number;
  children: ReactNode;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const sync = () => {
      const cards = Array.from(track.children) as HTMLElement[];
      if (!cards.length) return;
      if (track.scrollLeft >= track.scrollWidth - track.clientWidth - 2) {
        setActive(cards.length - 1);
        return;
      }
      const origin = cards[0].offsetLeft;
      let nearest = 0;
      cards.forEach((card, index) => {
        const distance = Math.abs(card.offsetLeft - origin - track.scrollLeft);
        const best = Math.abs(cards[nearest].offsetLeft - origin - track.scrollLeft);
        if (distance < best) nearest = index;
      });
      setActive(nearest);
    };
    track.addEventListener("scroll", sync, { passive: true });
    return () => track.removeEventListener("scroll", sync);
  }, []);

  return (
    <div className="nh2-swipe">
      <div ref={trackRef} className="nh2-swipe-track">
        {children}
      </div>
      <div className="nh2-swipe-foot">
        <span className="nh2-dots" aria-hidden>
          {Array.from({ length: count }, (_, index) => (
            <i key={index} className={index === active ? "is-on" : undefined} />
          ))}
        </span>
        <span className="nh2-swipe-hint">
          Swipe for more
          <SelectChevron direction="right" />
        </span>
      </div>
    </div>
  );
}
