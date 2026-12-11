"use client";

import { usePathname } from "next/navigation";
import { useId, useState } from "react";
import { HomeV2MobileMenu } from "@/components/home-v2/home-v2-mobile-menu";
import { Lockup } from "@/components/home-v2/lockup";
import { pageScroller, scrollToTop } from "@/components/new-home/new-home-scroll";
import { useWaitlist } from "@/components/new-home/waitlist-modal";
import { Nh2AccountButton } from "./nh2-account-button";
import { NH2_LOOK_AROUND_HREF, NH2_MORE_LINKS, NH2_TOOL_LINKS } from "./nh2-links";

export function Nh2Nav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTriggerId = useId();
  const menuPanelId = useId();
  const waitlist = useWaitlist();
  const pathname = usePathname();

  return (
    <div className="new-home-nav-bar">
      <div className="home-v2-site-header-hero-plate" aria-hidden />
      <div
        className="home-v2-site-header-soft-sun pointer-events-none absolute inset-x-0 top-0"
        aria-hidden
      >
        <div className="relative mx-auto h-full max-w-[1200px]">
          <span className="home-v2-hero-chrome-glow-sun absolute left-[20px] top-[28px] size-[56px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-xl md:top-[36px] md:size-[64px]" />
        </div>
      </div>
      <nav className="new-home-nav" aria-label="Primary">
        <div className="new-home-nav-brand">
          <Lockup
            size="nav"
            withMark
            onHero
            homeHref={pathname || "/"}
            onHomeClick={(event) => {
              setMenuOpen(false);
              const scroller = pageScroller();
              if (scroller.scrollTop < 2) return;
              event.preventDefault();
              scrollToTop();
            }}
          />
        </div>
        <div className="new-home-links">
          {NH2_TOOL_LINKS.map(({ id, label, href }) => (
            <a key={id} href={href}>
              {label}
            </a>
          ))}
          <span className="new-home-sep" aria-hidden />
          {NH2_MORE_LINKS.map(({ id, label, href }) => (
            <a key={id} href={href}>
              {label}
            </a>
          ))}
        </div>
        <div className="new-home-nav-end">
          <a href={NH2_LOOK_AROUND_HREF} className="new-home-mist nh2-nav-look">
            <span className="nh2-only-desk">Look around inside</span>
            <span className="nh2-only-mob">Look around</span>
          </a>
          <Nh2AccountButton />
          <button
            id={menuTriggerId}
            type="button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls={menuPanelId}
            onClick={() => setMenuOpen((open) => !open)}
            className={`new-home-menu-btn home-v2-site-header-menu-btn${menuOpen ? " is-open" : ""}`}
          >
            <span className="home-v2-site-header-menu-icon" aria-hidden>
              <span />
              <span />
            </span>
          </button>
        </div>
      </nav>
      <HomeV2MobileMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        toolLinks={NH2_TOOL_LINKS}
        secondaryLinks={NH2_MORE_LINKS}
        triggerId={menuTriggerId}
        panelId={menuPanelId}
        joinWaitlist={
          waitlist
            ? () => {
                setMenuOpen(false);
                waitlist.open({ source: "header" });
              }
            : undefined
        }
      />
    </div>
  );
}
