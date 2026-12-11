import "@/components/home-v2/home-v2.css";
import "@/components/new-home/new-home.css";
import "./newhome-v2.css";
import "./newhome-v2-showpieces.css";
import { WaitlistProvider } from "@/components/new-home/waitlist-modal";
import { Nh2Hero } from "./nh2-hero";
import { Nh2Nav } from "./nh2-nav";
import { Nh2Reveal } from "./nh2-reveal";
import { Nh2ScrollCue } from "./nh2-scroll-cue";
import {
  Nh2Closing,
  Nh2FaqBand,
  Nh2Footer,
  Nh2Founder,
  Nh2LookAround,
  Nh2Pillars,
  Nh2Privacy,
} from "./nh2-sections";
import { Nh2Showpiece } from "./nh2-showpiece";
import { Nh2ValleyArt } from "./nh2-valley-art";
import { Nh2EverythingPanel } from "./panels/everything-panel";
import { Nh2HealChatPanel } from "./panels/heal-chat-panel";
import { Nh2JournalPanel } from "./panels/journal-panel";
import { Nh2ManifestPanel } from "./panels/manifest-panel";
import { Nh2MeditatePanel } from "./panels/meditate-panel";
import { NH2_SHOWPIECES } from "./showpieces-data";

export function NewhomeV2Page({ phone = false }: { phone?: boolean }) {
  return (
    <WaitlistProvider>
      <div className={`home-v2 new-home nh2${phone ? " is-phone" : ""}`}>
        <Nh2Nav />
        <Nh2Hero phone={phone} />
        <Nh2Pillars />
        <Nh2Showpiece data={NH2_SHOWPIECES.meditate}>
          <Nh2ValleyArt sizes="(min-width: 1024px) 1320px, 1600px" />
          <Nh2MeditatePanel />
        </Nh2Showpiece>
        <Nh2Showpiece data={NH2_SHOWPIECES.manifest}>
          <Nh2ManifestPanel />
        </Nh2Showpiece>
        <Nh2Showpiece data={NH2_SHOWPIECES.journal}>
          <Nh2JournalPanel />
        </Nh2Showpiece>
        <Nh2Showpiece data={NH2_SHOWPIECES.heal}>
          <Nh2HealChatPanel />
        </Nh2Showpiece>
        <Nh2Showpiece data={NH2_SHOWPIECES.everything}>
          <Nh2EverythingPanel />
        </Nh2Showpiece>
        <Nh2Founder />
        <Nh2LookAround />
        <Nh2Privacy />
        <Nh2FaqBand />
        <Nh2Closing />
        <Nh2Footer />
      </div>
      <Nh2ScrollCue />
      <Nh2Reveal />
    </WaitlistProvider>
  );
}
