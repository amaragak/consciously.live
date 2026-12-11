import {
  HOME_V2_CONNECT_HREF,
  HOME_V2_INSTAGRAM_HREF,
  HOME_V2_LISTEN_HREF,
  HOME_V2_READ_HREF,
} from "@/components/home-v2/constants";
import { appHref } from "@/lib/app-origins";
import { LEGAL_PLACEHOLDERS } from "@/lib/legal";

/** Same destination as the Dashboard button: signed-out visitors land in the guest account. */
export const NH2_LOOK_AROUND_HREF = appHref("/");

export const NH2_TOOL_LINKS = [
  { id: "meditate", label: "Meditate", href: appHref("/meditate") },
  { id: "manifest", label: "Manifest", href: appHref("/manifest") },
  { id: "journal", label: "Journal", href: appHref("/journal") },
  { id: "heal", label: "Heal", href: appHref("/heal") },
  { id: "chat", label: "Chat", href: appHref("/chat") },
] as const;

export const NH2_MORE_LINKS = [
  { id: "listen", label: "Listen", href: HOME_V2_LISTEN_HREF },
  { id: "read", label: "Read", href: HOME_V2_READ_HREF },
  { id: "connect", label: "Connect", href: HOME_V2_CONNECT_HREF },
] as const;

export const NH2_COMPANY_LINKS = [
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
  { label: "Contact", href: `mailto:${LEGAL_PLACEHOLDERS.contactEmail}` },
  { label: "Instagram", href: HOME_V2_INSTAGRAM_HREF },
] as const;
