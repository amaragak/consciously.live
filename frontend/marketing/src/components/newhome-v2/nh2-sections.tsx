import Image from "next/image";
import type { ReactNode } from "react";
import { LogoMark } from "@/components/logo-mark";
import { LEGAL_PLACEHOLDERS } from "@/lib/legal";
import { Nh2Faq } from "./nh2-faq";
import {
  NH2_COMPANY_LINKS,
  NH2_LOOK_AROUND_HREF,
  NH2_MORE_LINKS,
  NH2_TOOL_LINKS,
} from "./nh2-links";
import { Nh2StoreBadges } from "./nh2-store-badges";
import { Nh2SwipeRow } from "./nh2-swipe-row";
import { Nh2LookAroundPanel } from "./panels/look-around-panel";

function CardIcon({ children }: { children: ReactNode }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function LookAroundButton() {
  return (
    <a href={NH2_LOOK_AROUND_HREF} className="new-home-mist nh2-cta">
      <span>Look around inside</span>
      <ArrowIcon />
    </a>
  );
}

const PILLARS = [
  {
    title: "Shift your mindset",
    text: "Generated vision boards, nightly narrations of your ideal life, affirmations and goals.",
    icon: (
      <>
        <path d="M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z" />
        <path d="M18 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
      </>
    ),
  },
  {
    title: "Heal what hurts",
    text: "Work through the regrets, heartbreak and patterns that keep coming back.",
    icon: <path d="M12 20s-7-4.3-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.7-7 10-7 10z" />,
  },
  {
    title: "Find your peace",
    text: "Meditations written for where you are today, from your own words.",
    icon: (
      <>
        <circle cx="12" cy="6" r="2.5" />
        <path d="M5 19c2-1 4-1.5 7-1.5s5 .5 7 1.5M8 15l4-5 4 5" />
      </>
    ),
  },
];

const PRIVACY = [
  {
    title: "AI reading is opt-in",
    text: "Patterns and moods in your journal are only picked out if you turn it on.",
    icon: (
      <>
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </>
    ),
  },
  {
    title: "Dictation on your device",
    text: "Talking turns into text right on your device. No recordings are saved.",
    icon: (
      <>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </>
    ),
  },
  {
    title: "Chat sees what you attach",
    text: "A chat only knows what you open it from or add to it. Nothing else.",
    icon: <path d="M4 5h16v11H9l-5 4z" />,
  },
];

const LOOK_TICKS = [
  "Play the meditations, read the journal, open the vision board",
  "Nothing to set up, no card needed to look",
  "Join when you’re ready. Monthly plan.",
];

export function Nh2Pillars() {
  return (
    <section className="nh2-band nh2-band--pillars nh2-cream">
      <div className="nh2-wrap nh2-stack nh2-stack--swipe">
        <div className="nh2-head">
          <h2 className="nh2-h2">
            You’ve carried this dream long enough.
            <br />
            <i>Time to live it.</i>
          </h2>
          <p className="nh2-intro">
            Clear what’s holding you back, see yourself living the life you want, and check in
            every day. All in your pocket, and something you’ll look forward to.
          </p>
        </div>
        <Nh2SwipeRow count={PILLARS.length}>
          {PILLARS.map((pillar, index) => (
            <article key={pillar.title} className="nh2-card">
              <div className="nh2-card-top">
                <span className="nh2-card-icon">
                  <CardIcon>{pillar.icon}</CardIcon>
                </span>
                <span className="nh2-card-num">{String(index + 1).padStart(2, "0")}</span>
              </div>
              <h3>{pillar.title}</h3>
              <p>{pillar.text}</p>
            </article>
          ))}
        </Nh2SwipeRow>
      </div>
    </section>
  );
}

export function Nh2Founder() {
  return (
    <section className="nh2-band nh2-cream">
      <div className="nh2-wrap nh2-founder">
        <div className="nh2-head">
          <p className="nh2-eyebrow">WHY I BUILT IT</p>
          <h2 className="nh2-h2">A note from the founder</h2>
        </div>
        <div className="nh2-founder-person">
          <div className="nh2-founder-photo">
            <Image
              src="/new-home/founder-alex.jpg"
              alt="Alex Maragakis, founder of Consciously"
              fill
              sizes="(max-width: 767px) 72px, 260px"
              className="nh2-founder-img"
            />
          </div>
          <p className="nh2-founder-name">
            <strong>Alex Maragakis</strong>
            <span>Founder, Consciously</span>
          </p>
        </div>
        <div className="nh2-founder-text">
          <p>
            For years I did things out of obligation. Meditation retreats, a monastery in Thailand
            and a lot of travel showed me that the change I wanted started on the inside.
          </p>
          <p>
            Back home, what helped was scattered across apps, notebooks and voice notes, and none
            of it knew me. Consciously is the app I wanted then: one place to see where you’re
            going, clear what’s in the way and check in every day.
          </p>
        </div>
        <p className="nh2-founder-sign">Alex</p>
      </div>
    </section>
  );
}

export function Nh2LookAround() {
  return (
    <section className="nh2-band nh2-dark nh2-pzn">
      <div className="nh2-wrap nh2-look">
        <div className="nh2-look-copy">
          <div className="nh2-head">
            <p className="nh2-eyebrow">BEFORE YOU SIGN UP</p>
            <h2 className="nh2-h2">Look around inside.</h2>
            <p className="nh2-intro">
              Open a full account that’s already lived in, and see how it all works before you
              join.
            </p>
          </div>
          <ul className="nh2-ticks">
            {LOOK_TICKS.map((tick) => (
              <li key={tick}>
                <span className="nh2-tick" aria-hidden>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                </span>
                {tick}
              </li>
            ))}
          </ul>
          <LookAroundButton />
          <p className="nh2-look-soon">Coming soon to iPhone and Android.</p>
        </div>
        <div className="nh2-look-panel">
          <Nh2LookAroundPanel />
        </div>
      </div>
    </section>
  );
}

export function Nh2Privacy() {
  return (
    <section className="nh2-band nh2-cream">
      <div className="nh2-wrap nh2-stack nh2-stack--swipe">
        <div className="nh2-head">
          <p className="nh2-eyebrow">PRIVACY</p>
          <h2 className="nh2-h2">Your words stay yours.</h2>
          <p className="nh2-intro">
            What you write and say here is personal. You decide what gets read and where it goes.
          </p>
        </div>
        <Nh2SwipeRow count={PRIVACY.length}>
          {PRIVACY.map((card) => (
            <article key={card.title} className="nh2-card">
              <span className="nh2-card-icon">
                <CardIcon>{card.icon}</CardIcon>
              </span>
              <h3>{card.title}</h3>
              <p>{card.text}</p>
            </article>
          ))}
        </Nh2SwipeRow>
      </div>
    </section>
  );
}

export function Nh2FaqBand() {
  return (
    <section className="nh2-band nh2-dark nh2-pzn">
      <div className="nh2-wrap nh2-faq">
        <div className="nh2-head">
          <p className="nh2-eyebrow">QUESTIONS</p>
          <h2 className="nh2-h2">Good to know.</h2>
        </div>
        <Nh2Faq />
      </div>
    </section>
  );
}

export function Nh2Closing() {
  return (
    <section className="nh2-close">
      <Image
        src="/new-home/hero-a-night.jpg"
        alt=""
        fill
        sizes="100vw"
        className="nh2-valley nh2-close-night"
      />
      <div className="nh2-wrap nh2-close-inner">
        <h2>
          Become who you <i>said</i> you’d be.
        </h2>
        <p className="nh2-close-line">Start with one honest ramble. The rest builds from there.</p>
        <LookAroundButton />
        <Nh2StoreBadges />
      </div>
    </section>
  );
}

export function Nh2Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="nh2-footer nh2-pzn">
      <div className="nh2-wrap nh2-stack">
        <div className="nh2-footer-top">
          <div className="nh2-footer-brand">
            <span className="nh2-footer-logo">
              <LogoMark size={28} />
              <span>consciously</span>
            </span>
            <p>A companion for your inner life.</p>
            <Nh2StoreBadges className="nh2-stores--footer" />
          </div>
          <div className="nh2-footer-links">
            <nav className="nh2-footer-col" aria-label="App">
              <h3>APP</h3>
              {NH2_TOOL_LINKS.map(({ id, label, href }) => (
                <a key={id} href={href}>
                  {label}
                </a>
              ))}
            </nav>
            <nav className="nh2-footer-col" aria-label="Explore">
              <h3>EXPLORE</h3>
              {NH2_MORE_LINKS.map(({ id, label, href }) => (
                <a key={id} href={href}>
                  {label}
                </a>
              ))}
              <a href={NH2_LOOK_AROUND_HREF}>Look around inside</a>
            </nav>
            <nav className="nh2-footer-col" aria-label="Company">
              <h3>COMPANY</h3>
              {NH2_COMPANY_LINKS.map(({ label, href }) => (
                <a
                  key={label}
                  href={href}
                  {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                >
                  {label}
                </a>
              ))}
            </nav>
          </div>
        </div>
        <div className="nh2-footer-bottom">
          <span>
            © {year} {LEGAL_PLACEHOLDERS.legalName}
          </span>
          <span>consciously.live</span>
        </div>
      </div>
    </footer>
  );
}
