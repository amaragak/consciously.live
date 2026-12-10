/**
 * Overview › The dream as a picture (consciously-life-area-overview).
 * Empty tile: create from the moment (consciously-manifest-positive-moment-goals).
 */

import { ImageIcon, Plus, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import {
  fetchVisionPictureAllowance,
  type VisionPictureAllowance,
} from "@/lib/medimade-api";
import {
  getVisionMedia,
  visionMediaToObjectUrl,
} from "@/lib/ideate-vision-media";
import {
  boardVisionItems,
  loadIdeateVisionBoardStore,
  type VisionBoardItem,
} from "@/lib/ideate-vision-board";
import type { PlanDream } from "@/lib/plan-dreams";
import { visionPicturesForLifeArea } from "@/lib/story-slideshow";
import { useIdeateCloud } from "@/components/plan/ideate-cloud-provider";

/** Same membership as the vision board — on-board tiles only, not library/old takes. */
function areaPictures(dreamId: string): VisionBoardItem[] {
  return visionPicturesForLifeArea(
    dreamId,
    boardVisionItems(loadIdeateVisionBoardStore().items),
  );
}

function createHref(dream: PlanDream, prompt?: string, auto = false): string {
  const q = new URLSearchParams();
  q.set("create", "1");
  if (auto) q.set("auto", "1");
  q.set("area", dream.id);
  const moment = prompt?.trim() || dream.visionText.trim();
  if (moment) q.set("prompt", moment.slice(0, 500));
  return `/manifest/vision-board?${q.toString()}`;
}

function uploadHref(dream: PlanDream): string {
  const q = new URLSearchParams();
  q.set("add", "1");
  q.set("area", dream.id);
  return `/manifest/vision-board?${q.toString()}`;
}

export function OverviewDreamPictureCard({ dream }: { dream: PlanDream }) {
  const { revision, signedIn } = useIdeateCloud();
  const navigate = useNavigate();
  const [pics, setPics] = useState(() => areaPictures(dream.id));
  const [index, setIndex] = useState(0);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [full, setFull] = useState(false);
  const [allowance, setAllowance] = useState<VisionPictureAllowance | null>(
    null,
  );
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPics(areaPictures(dream.id));
    setIndex(0);
  }, [dream.id, revision]);

  useEffect(() => {
    if (pics.length > 0 || !signedIn) {
      if (!signedIn) setAllowance(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const next = await fetchVisionPictureAllowance();
        if (!cancelled) setAllowance(next);
      } catch {
        if (!cancelled) setAllowance(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pics.length, signedIn, revision]);

  useEffect(() => {
    let cancelled = false;
    const next: Record<string, string> = {};
    void (async () => {
      for (const item of pics) {
        const remote = item.imageUrl?.trim();
        if (remote) {
          next[item.id] = remote;
          continue;
        }
        if (!item.mediaId) continue;
        const rec = await getVisionMedia(item.mediaId);
        if (rec) next[item.id] = visionMediaToObjectUrl(rec);
      }
      if (!cancelled) setUrls(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [pics]);

  const item = pics[index] ?? null;
  const moment = dream.visionText.trim();
  const canCreate = allowance?.canCreate !== false;
  const allowanceLine = !allowance
    ? null
    : allowance.canCreate
      ? `Uses 1 of your ${allowance.remaining} this month`
      : "None left this month";

  if (!pics.length) {
    return (
      <section className="rounded-2xl border border-border bg-card p-2.5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        {/* Was: quote + “Add a picture of it ›” (consciously-manifest-positive-moment-goals). */}
        <div className="flex aspect-square w-full flex-col items-center justify-center gap-3 rounded-xl bg-accent-soft px-5 text-center">
          <ImageIcon
            className="size-[26px] text-accent-link"
            strokeWidth={1.75}
            aria-hidden
          />
          <p className="text-[16px] font-semibold leading-snug text-foreground">
            See your moment as a picture
          </p>
          <button
            type="button"
            disabled={!canCreate || !moment}
            onClick={() => navigate(createHref(dream, moment, true))}
            className="inline-flex h-11 w-full max-w-[240px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-accent-button px-4 text-[15px] font-semibold text-on-accent disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Sparkles className="size-4" strokeWidth={2} aria-hidden />
            Create picture
          </button>
          {allowanceLine ? (
            <p className="text-[12.5px] text-muted">{allowanceLine}</p>
          ) : null}
          <Link
            to={uploadHref(dream)}
            className="text-[14px] font-semibold text-accent-link"
          >
            Upload instead
          </Link>
        </div>
      </section>
    );
  }

  const caption = item?.caption?.trim() || moment || "";

  return (
    <>
      <section className="rounded-2xl border border-border bg-card p-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:p-5">
        <div className="relative overflow-hidden rounded-[10px] bg-accent-soft">
          <div
            ref={scrollerRef}
            className="flex snap-x snap-mandatory overflow-x-auto [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            onScroll={(e) => {
              const el = e.currentTarget;
              const w = el.clientWidth || 1;
              const next = Math.round(el.scrollLeft / w);
              if (next !== index && next >= 0 && next < pics.length) {
                setIndex(next);
              }
            }}
          >
            {pics.map((pic) => {
              const src = urls[pic.id] || pic.imageUrl || "";
              return (
                <button
                  key={pic.id}
                  type="button"
                  className="relative aspect-square w-full min-w-full shrink-0 snap-center"
                  onClick={() => setFull(true)}
                >
                  {src ? (
                    <img
                      src={src}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  ) : (
                    <span className="absolute inset-0 bg-accent-soft" />
                  )}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            aria-label="Create image"
            onClick={() => navigate(createHref(dream))}
            className="absolute right-2.5 top-2.5 inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-border bg-card/95 text-foreground shadow-sm"
          >
            <Plus className="size-4" strokeWidth={2} />
          </button>
        </div>
        {caption ? (
          <p className="mt-3 text-[15px] font-semibold text-foreground">
            {caption}
          </p>
        ) : null}
        {pics.length > 1 ? (
          <div className="mt-3 flex items-center justify-center gap-1.5">
            {pics.map((pic, i) => (
              <button
                key={pic.id}
                type="button"
                aria-label={`Picture ${i + 1}`}
                className={`size-1.5 rounded-full ${
                  i === index ? "bg-foreground" : "bg-border"
                }`}
                onClick={() => {
                  setIndex(i);
                  const el = scrollerRef.current;
                  if (el) {
                    el.scrollTo({
                      left: i * el.clientWidth,
                      behavior: "smooth",
                    });
                  }
                }}
              />
            ))}
          </div>
        ) : null}
      </section>
      {full
        ? createPortal(
            <OverviewPictureFullscreen
              pics={pics}
              urls={urls}
              startIndex={index}
              onClose={() => setFull(false)}
              areaTitle={dream.title}
            />,
            document.body,
          )
        : null}
    </>
  );
}

function OverviewPictureFullscreen({
  pics,
  urls,
  startIndex,
  onClose,
  areaTitle,
}: {
  pics: VisionBoardItem[];
  urls: Record<string, string>;
  startIndex: number;
  onClose: () => void;
  areaTitle: string;
}) {
  const [index, setIndex] = useState(startIndex);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const item = pics[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({ left: startIndex * el.clientWidth });
  }, [startIndex]);

  if (!item || typeof document === "undefined") return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-[var(--app-header-h)] z-[220] flex bg-[rgba(10,14,24,0.5)] p-3 backdrop-blur-[2px] md:px-16 md:py-14"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal
        className="relative flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[20px] bg-[#0E1626] text-[#F6F1E7] shadow-[0_30px_80px_rgba(0,0,0,0.5)]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute right-3 top-3 z-20 inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-white/[0.08]"
        >
          ×
        </button>
        <div
          ref={scrollerRef}
          className="relative flex min-h-[200px] min-w-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden"
          onScroll={(e) => {
            const el = e.currentTarget;
            const w = el.clientWidth || 1;
            const next = Math.round(el.scrollLeft / w);
            if (next !== index && next >= 0 && next < pics.length) setIndex(next);
          }}
        >
          {pics.map((pic) => {
            const src = urls[pic.id] || pic.imageUrl || "";
            return (
              <div
                key={pic.id}
                className="relative flex h-full w-full min-w-full shrink-0 basis-full snap-center items-center justify-center p-4"
              >
                {src ? (
                  <img
                    src={src}
                    alt=""
                    className="max-h-full max-w-full object-contain"
                  />
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="border-t border-white/[0.08] bg-[#121C30] px-5 py-4">
          <p className="text-[11px] font-bold uppercase tracking-[1.4px] text-accent">
            {areaTitle || "Vision"}
            <span className="font-medium normal-case tracking-normal text-[#F6F1E7]/45">
              {" "}
              · {index + 1} of {pics.length}
            </span>
          </p>
          {item.caption ? (
            <p className="mt-1.5 text-[13px] text-[#F6F1E7]/65">{item.caption}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
