import type { Metadata } from "next";
import { headers } from "next/headers";
import {
  HERO_PORTRAIT_AVIF,
  HERO_PORTRAIT_SIZES,
  HERO_WIDE_AVIF,
  HERO_WIDE_SIZES,
  isPhoneUserAgent,
} from "@/components/new-home/new-home-hero-art";
import { NewHomePage } from "@/components/new-home/new-home-page";
import { HOME_FAQ_ITEMS } from "@/components/new-home/new-home-faq-data";

export const metadata: Metadata = {
  title: {
    absolute: "Consciously — become who you said you'd be",
  },
  description:
    "Get clear on the life you want, quiet the doubt in the way, and spend your days building it.",
  // Previous homepage, kept for comparison at /__oldhome. Out of search.
  robots: { index: false, follow: false },
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: HOME_FAQ_ITEMS.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: {
      "@type": "Answer",
      text: item.a,
    },
  })),
};

export default async function OldHomePage() {
  const phone = isPhoneUserAgent((await headers()).get("user-agent"));
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      {phone ? (
        <link
          rel="preload"
          as="image"
          type="image/avif"
          media="(max-width: 767.98px)"
          imageSrcSet={HERO_PORTRAIT_AVIF}
          imageSizes={HERO_PORTRAIT_SIZES}
          fetchPriority="high"
        />
      ) : null}
      <link
        rel="preload"
        as="image"
        type="image/avif"
        media={phone ? "(min-width: 768px)" : undefined}
        imageSrcSet={HERO_WIDE_AVIF}
        imageSizes={HERO_WIDE_SIZES}
        fetchPriority="high"
      />
      <NewHomePage phone={phone} />
    </>
  );
}
