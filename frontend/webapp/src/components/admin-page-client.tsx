import { Link, useLocation } from "react-router-dom";
import type { ReactNode } from "react";

const SECTIONS = [
  { href: "/admin/sounds", label: "Sounds" },
  { href: "/admin/sound-mixes", label: "Sound mixes" },
  { href: "/admin/voice", label: "Voices" },
  { href: "/admin/delivery", label: "Script generation" },
  { href: "/admin/styles", label: "Styles" },
  { href: "/admin/fx", label: "FX" },
  { href: "/admin/programs", label: "Programs" },
  { href: "/admin/read", label: "Read" },
  { href: "/admin/listen", label: "Listen" },
  { href: "/admin/guides", label: "Guides" },
  { href: "/admin/waitlist", label: "Waitlist" },
  { href: "/admin/email", label: "Email" },
  { href: "/admin/analytics", label: "Analytics" },
  { href: "/admin/ai-costs", label: "AI costs" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/guest-accounts", label: "Guest accounts" },
  { href: "/admin/script-lab", label: "Script Lab" },
  { href: "/admin/stress-test", label: "Stress Test" },
  { href: "/admin/heal-check", label: "Heal check" },
  { href: "/admin/dev-ui", label: "Dev UI" },
  { href: "/admin/preprompts", label: "Pre-prompts" },
  { href: "/admin/journal-themes", label: "Journal themes" },
  { href: "/admin/category-images", label: "Category images" },
  { href: "/admin/composition-covers", label: "Compositions" },
  {
    href: "/meditate/create?as=consciously",
    label: "Create as Consciously",
  },
  {
    href: "/meditate/library/creations?as=consciously",
    label: "Consciously library",
  },
] as const;

function AdminSectionTabs({ pathname }: { pathname: string }) {
  return (
    <>
      {SECTIONS.map((s) => {
        const active = pathname === s.href || pathname.startsWith(`${s.href}/`);
        return (
          <Link
            key={s.href}
            to={s.href}
            className={`shrink-0 rounded-full px-3 py-1.5 text-sm whitespace-nowrap ${
              active
                ? "bg-selected font-medium text-on-selected"
                : "border border-border text-muted hover:bg-card"
            }`}
          >
            {s.label}
          </Link>
        );
      })}
    </>
  );
}

export function AdminPageClient({ children }: { children: ReactNode }) {
  const pathname = useLocation().pathname || "";
  const fillViewport = pathname.startsWith("/admin/sound-mixes");

  return (
    <div
      className={
        fillViewport
          ? "mx-auto flex h-full min-h-0 w-full max-w-6xl flex-1 flex-col overflow-hidden px-4 pt-2 pb-5 sm:px-6 sm:py-5"
          : "mx-auto w-full max-w-6xl px-4 pt-3 pb-8 sm:px-6 sm:pt-4 sm:pb-8"
      }
    >
      {/* SPA shell has no top-bar portal — always show section tabs inline. */}
      <div className="flex max-w-full items-center gap-1.5 overflow-x-auto">
        <AdminSectionTabs pathname={pathname} />
      </div>

      <div
        className={
          fillViewport
            ? "mt-4 flex min-h-0 flex-1 flex-col overflow-hidden md:mt-3"
            : "mt-6 md:mt-3"
        }
      >
        {children}
      </div>
    </div>
  );
}
