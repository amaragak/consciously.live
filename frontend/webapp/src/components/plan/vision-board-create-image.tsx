/**
 * Create image sub-page (consciously-vision-board-start-flow).
 * Moment offer + you-in-picture + already on board
 * (consciously-vision-board-create-from-life-area).
 */

// import { guestBlocks } from "@/lib/shared-guest"; // moved to the parent final tap (consciously-guest-create-flows)
import { Loader2, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  VisionBoardLifeAreaChips,
  type VisionBoardLifeAreaOption,
} from "@/components/plan/vision-board-life-area-chips";
import { SelectChevron } from "@/components/select-chevron";
import { requireOnline } from "@/lib/app-online";
import type { VisionPictureAllowance } from "@/lib/medimade-api";
import { visionDescriptionMentionsYou } from "@/lib/vision-you-in-picture";

export type VisionBoardCreateAreaPicture = {
  id: string;
  url: string | null;
  color: string;
  caption: string;
  userIdea?: string;
};

function CreateSwipeHintRow({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollWidth > el.clientWidth + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    const mo = new MutationObserver(check);
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [children]);

  return (
    <>
      <div
        ref={ref}
        className="-mx-1 flex gap-2.5 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      {overflows ? (
        <p className="mt-2 flex items-center gap-1 text-[11.5px] text-muted">
          Swipe for more
          <SelectChevron direction="right" />
        </p>
      ) : null}
    </>
  );
}

export function VisionBoardCreateImage({
  lifeAreas,
  selectedAreaId,
  onSelectArea,
  prompt,
  onPrompt,
  onCreate,
  busy,
  error,
  allowance,
  areaPictures = [],
  selfPreviewUrl = null,
  userInitial = "Y",
  onAddPhoto,
}: {
  lifeAreas: VisionBoardLifeAreaOption[];
  selectedAreaId: string | null;
  onSelectArea: (id: string | null) => void;
  prompt: string;
  onPrompt: (value: string) => void;
  onCreate: () => void;
  busy: boolean;
  error?: string | null;
  allowance?: VisionPictureAllowance | null;
  areaPictures?: VisionBoardCreateAreaPicture[];
  selfPreviewUrl?: string | null;
  userInitial?: string;
  onAddPhoto?: () => void;
}) {
  const allowanceBlocks = allowance != null && !allowance.canCreate;
  const canCreate =
    prompt.trim().length >= 3 && !busy && !allowanceBlocks;

  const selectedArea = selectedAreaId
    ? lifeAreas.find((area) => area.id === selectedAreaId) ?? null
    : null;
  const moment = selectedArea?.visionText?.trim() ?? "";
  const momentNorm = moment.replace(/\s+/g, " ").trim().toLowerCase();
  const momentAlreadyPictured =
    Boolean(momentNorm) &&
    areaPictures.some((pic) => {
      const cap = pic.caption.replace(/\s+/g, " ").trim().toLowerCase();
      const idea = (pic.userIdea ?? "").replace(/\s+/g, " ").trim().toLowerCase();
      return cap === momentNorm || idea === momentNorm;
    });
  const showMoment =
    Boolean(selectedAreaId) &&
    Boolean(moment) &&
    !momentAlreadyPictured &&
    !prompt.trim();
  const showAlready =
    Boolean(selectedAreaId) && areaPictures.length > 0;
  const mentionsYou = visionDescriptionMentionsYou(prompt);
  const hasSelfPhoto = Boolean(selfPreviewUrl?.trim());
  const initial = (userInitial.trim().charAt(0) || "Y").toUpperCase();

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-36 pt-4 sm:px-6">
      <div className="flex flex-col gap-3.5">
        {lifeAreas.length > 0 ? (
          <section className="rounded-[20px] border border-border bg-card px-5 py-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:px-6">
            <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-muted">
              Life area · optional
            </p>
            <div className="mt-3">
              <VisionBoardLifeAreaChips
                areas={lifeAreas}
                selectedId={selectedAreaId}
                onSelect={onSelectArea}
              />
            </div>
          </section>
        ) : null}

        <section className="flex flex-col gap-3 rounded-[20px] border border-border bg-card px-5 py-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:px-6">
          <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-muted">
            What do you want to see?
          </p>

          {showMoment ? (
            <div className="flex flex-col gap-1.5 rounded-[14px] bg-[color:var(--surface)] px-3.5 py-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[1.3px] text-accent">
                <Sparkles className="size-[13px] shrink-0" strokeWidth={2} />
                Your moment
              </p>
              <p className="text-[14.5px] leading-[1.45] text-foreground">
                {moment}
              </p>
              <button
                type="button"
                onClick={() => onPrompt(moment)}
                className="accent-fill-gradient mt-0.5 flex h-8 w-fit cursor-pointer items-center justify-center rounded-full px-[13px] text-[13.5px] font-semibold text-on-accent"
              >
                Use this
              </button>
            </div>
          ) : null}

          <textarea
            value={prompt}
            onChange={(e) => onPrompt(e.target.value)}
            rows={5}
            placeholder="e.g. Me on stage giving a talk to a full room"
            className="min-h-[120px] w-full resize-none rounded-xl border border-border bg-card px-3.5 py-3 text-base leading-normal outline-none"
          />

          {/* Was: no you-in-picture line — description is the only switch
              (consciously-vision-board-create-from-life-area). Include me toggle
              removed if present.
          {includeMe ? … : null}
          */}
          {!mentionsYou || !prompt.trim() ? (
            <p className="text-[13px] text-muted/55">
              Write “me” to be in the picture
            </p>
          ) : hasSelfPhoto ? (
            <div className="flex items-center gap-2">
              <span
                className="size-[22px] shrink-0 overflow-hidden rounded-full bg-[color:var(--surface)]"
                aria-hidden
              >
                <img
                  src={selfPreviewUrl!}
                  alt=""
                  className="size-full object-cover"
                />
              </span>
              <p className="text-[13px] text-muted">You’ll be in this picture</p>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span
                className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-[color:var(--surface)] text-[11px] font-semibold text-foreground"
                aria-hidden
              >
                {initial}
              </span>
              <p className="text-[13px] text-muted">
                Add a photo so this looks like you ·{" "}
                <button
                  type="button"
                  onClick={() => onAddPhoto?.()}
                  className="cursor-pointer font-semibold text-accent"
                >
                  Add photo
                </button>
              </p>
            </div>
          )}
        </section>

        {showAlready ? (
          <section className="flex flex-col gap-3 rounded-[20px] border border-border bg-card p-[18px] shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
            <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-muted">
              Already on your board · {areaPictures.length}
            </p>
            <CreateSwipeHintRow>
              {areaPictures.map((pic) => (
                <button
                  key={pic.id}
                  type="button"
                  onClick={() => {
                    if (pic.caption.trim()) onPrompt(pic.caption.trim());
                  }}
                  className="flex w-24 shrink-0 cursor-pointer flex-col gap-1.5 text-left"
                >
                  <span
                    className="block size-24 overflow-hidden rounded-[10px]"
                    style={{ background: pic.color || "var(--accent-soft)" }}
                  >
                    {pic.url ? (
                      <img
                        src={pic.url}
                        alt=""
                        className="size-full object-cover"
                      />
                    ) : null}
                  </span>
                  <span className="line-clamp-2 w-24 text-[12px] leading-snug text-muted">
                    {pic.caption || "Picture"}
                  </span>
                </button>
              ))}
            </CreateSwipeHintRow>
            <p className="text-[12.5px] text-muted">
              Tap one to start from its words.
            </p>
          </section>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
      </div>

      <div className="fixed bottom-[calc(58px+env(safe-area-inset-bottom,0px)+12px)] left-1/2 z-30 w-[calc(100%-28px)] max-w-md -translate-x-1/2 md:bottom-6">
        {allowance?.label ? (
          <p className="mb-2 text-left text-xs text-muted">
            {allowance.label}
            {/* Plans screen not shipped yet — keep Upgrade ready.
            {allowance.plan === "free" && !allowance.canCreate ? (
              <>
                {" "}
                <Link
                  to="/pricing"
                  className="font-medium text-[color:var(--accent,#c4a574)] underline-offset-2 hover:underline"
                >
                  Upgrade
                </Link>
              </>
            ) : null}
            */}
          </p>
        ) : null}
        <button
          type="button"
          disabled={!canCreate}
          onClick={() => {
            // Was: if (guestBlocks("picture")) return;  (parent opens the sheet for guests)
            if (!requireOnline("create an image")) return;
            onCreate();
          }}
          className="accent-fill-gradient flex h-12 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full text-sm font-semibold text-on-accent disabled:opacity-40"
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin" strokeWidth={1.8} />
          ) : (
            <Sparkles className="size-4" strokeWidth={1.8} />
          )}
          {busy ? "Creating…" : "Create image"}
        </button>
      </div>
    </div>
  );
}
