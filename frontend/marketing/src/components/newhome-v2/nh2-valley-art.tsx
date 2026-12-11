import {
  HERO_WIDE_AVIF,
  HERO_WIDE_JPG,
  HERO_WIDE_SRC,
  HERO_WIDE_WEBP,
} from "@/components/new-home/new-home-hero-art";

/** The hero valley, lazy-loaded for bands further down the page. */
export function Nh2ValleyArt({ sizes }: { sizes: string }) {
  return (
    <picture>
      <source type="image/avif" srcSet={HERO_WIDE_AVIF} sizes={sizes} />
      <source type="image/webp" srcSet={HERO_WIDE_WEBP} sizes={sizes} />
      <img
        className="nh2-valley"
        src={HERO_WIDE_SRC}
        srcSet={HERO_WIDE_JPG}
        sizes={sizes}
        alt=""
        loading="lazy"
        decoding="async"
      />
    </picture>
  );
}
