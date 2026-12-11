"use client";

import { Heart } from "lucide-react";
import { HeroPrompt } from "@/components/home-v2/hero-prompt";
import { HomeV2ToolIcon } from "@/components/home-v2/home-v2-tool-icon";
import {
  HERO_PORTRAIT_AVIF,
  HERO_PORTRAIT_JPG,
  HERO_PORTRAIT_SIZES,
  HERO_PORTRAIT_WEBP,
  HERO_WIDE_ALT,
  HERO_WIDE_AVIF,
  HERO_WIDE_JPG,
  HERO_WIDE_SIZES,
  HERO_WIDE_SRC,
  HERO_WIDE_WEBP,
} from "@/components/new-home/new-home-hero-art";
import { scrollToSection } from "@/components/new-home/new-home-scroll";
import { useWaitlist } from "@/components/new-home/waitlist-modal";

const TILES = [
  ["meditate", "Meditate", "meditate"],
  ["manifest", "Manifest", "manifest"],
  ["journal", "Journal", "journal"],
  ["heal", "Heal", "heal"],
  ["chat", "Chat", "heal"],
] as const;

const HERO_STEP = 90;

function rise(step: number) {
  return {
    className: "home-v2-hero-anim",
    style: { animationDelay: `${step * HERO_STEP}ms` } as const,
  };
}

function ChatIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 5h16v11H9l-5 4z" />
    </svg>
  );
}

function HeroArt({
  phone,
  wing,
}: {
  phone: boolean;
  wing?: "left" | "right";
}) {
  return (
    <picture
      className={wing ? `new-home-hero-wing is-${wing}` : undefined}
      aria-hidden={wing ? true : undefined}
    >
      {phone ? (
        <>
          <source
            media="(max-width: 767.98px)"
            type="image/avif"
            srcSet={HERO_PORTRAIT_AVIF}
            sizes={HERO_PORTRAIT_SIZES}
          />
          <source
            media="(max-width: 767.98px)"
            type="image/webp"
            srcSet={HERO_PORTRAIT_WEBP}
            sizes={HERO_PORTRAIT_SIZES}
          />
          <source
            media="(max-width: 767.98px)"
            srcSet={HERO_PORTRAIT_JPG}
            sizes={HERO_PORTRAIT_SIZES}
          />
        </>
      ) : null}
      <source type="image/avif" srcSet={HERO_WIDE_AVIF} sizes={HERO_WIDE_SIZES} />
      <source type="image/webp" srcSet={HERO_WIDE_WEBP} sizes={HERO_WIDE_SIZES} />
      <img
        className="new-home-hero-photo"
        src={HERO_WIDE_SRC}
        srcSet={HERO_WIDE_JPG}
        sizes={HERO_WIDE_SIZES}
        alt={wing ? "" : HERO_WIDE_ALT}
        fetchPriority={wing ? "low" : "high"}
        decoding="async"
      />
    </picture>
  );
}

export function Nh2Hero({ phone = false }: { phone?: boolean }) {
  const waitlist = useWaitlist();
  const pill = rise(0);
  const strap = rise(1);
  const path = rise(3);
  const input = rise(4);
  const cards = rise(5);

  return (
    <header className="new-home-hero">
      <div className="new-home-stage">
        <div className="new-home-hero-frame">
          <HeroArt phone={phone} />
          <HeroArt phone={phone} wing="left" />
          <HeroArt phone={phone} wing="right" />
        </div>
        <div className="new-home-stage-shade" aria-hidden />
        <div className="new-home-wrap new-home-stage-inner">
          <div className="new-home-copy">
            <p className={`nh2-hero-pill ${pill.className}`} style={pill.style}>
              All-in-one personalised manifestation app
            </p>
            <h1 className={`new-home-display ${strap.className}`} style={strap.style}>
              Become who you <em>said</em> you’d be.
            </h1>
            <p className={`new-home-path new-home-display ${path.className}`} style={path.style}>
              <span>See it</span>
              <span aria-hidden>→</span>
              <span>Clear it</span>
              <span aria-hidden>→</span>
              <span className="nh2-path-break" aria-hidden />
              <span>Believe it</span>
              <span aria-hidden>→</span>
              <i>Become it.</i>
            </p>
            <div className={`new-home-prompt-slot ${input.className}`} style={input.style}>
              {/* Same prompt as the previous homepage: types its examples in, and you can type over them. */}
              <HeroPrompt
                tone="line"
                onLineIntent={
                  waitlist
                    ? (brief) => waitlist.open({ source: "hero", brief })
                    : undefined
                }
              />
            </div>
            {/* Store badges moved out of the hero (closing strip, Look around inside, footer). */}
          </div>
          <div className={`new-home-dock ${cards.className}`} style={cards.style}>
            <nav className="new-home-tiles new-home-swipe" aria-label="Features">
              {TILES.map(([id, label, target]) => (
                <a
                  key={id}
                  className="new-home-tile"
                  href={`#${target}`}
                  onClick={(event) => {
                    event.preventDefault();
                    scrollToSection(target);
                  }}
                >
                  {id === "heal" ? (
                    <Heart aria-hidden width={20} height={20} strokeWidth={1.7} />
                  ) : id === "chat" ? (
                    <ChatIcon />
                  ) : (
                    <HomeV2ToolIcon tool={id} size={20} />
                  )}
                  <strong className="new-home-display">{label}</strong>
                </a>
              ))}
            </nav>
          </div>
          <p className="new-home-swipe-hint">
            <span aria-hidden>
              <i />
              <i />
              <i />
            </span>
            Swipe for more →
          </p>
        </div>
      </div>
    </header>
  );
}
