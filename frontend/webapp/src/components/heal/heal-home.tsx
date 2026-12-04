import { Heart, Mic } from "lucide-react";
// Was: Leaf — Laid to rest rows (consciously-heal-let-it-rest → Resting card).
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useRouter, useSearchParams } from "@/lib/spa-nav";
import { DictationMicButton } from "@/components/dictation-mic-button";
import { appendSpokenText } from "@/hooks/use-whisper-dictation";
import { healTypeLabel } from "@/lib/heal-copy";
import { healItemHref } from "@/lib/entity-href";
import { SelectChevron } from "@/components/select-chevron";
import {
  activeHealItems,
  addHealUpdate,
  createHealItem,
  formatHealMonth,
  loadHealStore,
  patchHealItem,
  qualityLabel,
  archiveHealItem,
  archivedHealItems,
  restingOverviewHealItems,
  saveHealStore,
  setHealItemStatus,
  unarchiveHealItem,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";
import { itemEyebrow, listOpenHealJournalThemes } from "@/lib/heal-deeper";
import {
  HEAL_OUTLINE,
  HEAL_PAGE,
  HEAL_PRIMARY,
  HealOverlay,
  HealTypeIcon,
  useHealStore,
} from "@/components/heal/heal-bits";
import { HealRestingOverviewCard } from "@/components/heal/heal-let-it-rest";
import { HealSupportFooter } from "@/components/heal/heal-support-footer";
import { MeditateGuidesGrid } from "@/components/meditate-guide-cards";
import { useGuides, type Guide } from "@/content/guides";
import { HEAL_SETUP_GOLD } from "@/lib/heal-setup-kinds";
import { useOverviewEntrance } from "@/hooks/use-overview-entrance";
import { useTabScrollRestore } from "@/hooks/use-tab-scroll-restore";
/* Was: OverviewSection around guides — double card with MeditateGuidesGrid
   list chrome (consciously-lifearea-colours-heal-guides-v2). Match Manifest:
   eyebrow + All pill + list card only. */

const HOW_IT_WORKS = [
  { title: "Name it", body: "Find the thought behind it." },
  { title: "Exercises", body: "Short guided practices." },
  { title: "See it change", body: "Track how it shifts over weeks." },
] as const;

export function HealHome() {
  const rootRef = useOverviewEntrance("heal");
  useTabScrollRestore();
  const { guides: healGuides, loading: healGuidesLoading } = useGuides("heal");
  const showHealGuides = healGuidesLoading || healGuides.length > 0;
  const [store, setStore] = useHealStore();
  const params = useSearchParams();
  const router = useRouter();
  const active = activeHealItems(store);
  const resting = useMemo(() => restingOverviewHealItems(store), [store]);
  const archived = useMemo(() => archivedHealItems(store), [store]);
  const isEmpty =
    active.length === 0 && resting.length === 0 && archived.length === 0;
  const [describe, setDescribe] = useState<{
    name: string;
    areaId: string | null;
    obstacleId: string | null;
    nameLocked: boolean;
    journalThemeKey: string | null;
  } | null>(null);
  const [heroDraft, setHeroDraft] = useState("");
  const openedDescribe = useRef(false);
  const journalSuggest = useMemo(() => listOpenHealJournalThemes()[0] ?? null, [store]);

  useEffect(() => {
    if (openedDescribe.current || params.get("describe") !== "1") return;
    openedDescribe.current = true;
    const name = params.get("name") ?? "";
    const theme = params.get("theme");
    // Deep links from Insights open the new Name-it chat (not the old describe sheet).
    const q = new URLSearchParams();
    if (name.trim()) q.set("seed", name.trim());
    if (theme) q.set("theme", theme);
    const qs = q.toString();
    router.replace(qs ? `/heal/new?${qs}` : "/heal/new");
  }, [params, router]);

  function startIntake(seedText = "", journalThemeKey: string | null = null) {
    const q = new URLSearchParams();
    const seed = seedText.trim();
    if (seed) q.set("seed", seed);
    if (journalThemeKey) q.set("theme", journalThemeKey);
    const qs = q.toString();
    router.push(qs ? `/heal/new?${qs}` : "/heal/new");
  }

  return (
    <div
      ref={rootRef}
      className="overview-entrance mx-auto w-full min-w-0 max-w-6xl px-4 pb-[calc(58px+env(safe-area-inset-bottom,0px)+16px)] pt-3 sm:px-6 sm:pb-10 sm:pt-4"
    >
      {isEmpty ? (
        <>
          <section
            data-dash-reveal
            className="relative flex flex-col overflow-hidden rounded-[22px] px-5 pb-4 pt-4 shadow-[0_12px_34px_rgba(15,27,45,0.18)] md:px-7 md:pb-6 md:pt-7"
            style={{ backgroundColor: "#0F1B2D" }}
          >
            <div className="navy-paisley-plate" aria-hidden />
            <div className="relative flex flex-col gap-2.5 md:gap-3">
              <h2 className="text-balance font-display text-[22px] leading-[1.2] tracking-[-0.01em] text-[#F6F1E7] md:text-[30px]">
                What&apos;s weighing on you?
              </h2>
              <p className="max-w-xl text-pretty text-[14px] leading-[1.45] text-[rgb(246_241_231_/_0.82)] md:text-[15px] md:leading-[1.55]">
                Work through a break-up, a loss, or a thought that keeps coming
                back.
              </p>
              {/* Mobile: Start only. Desktop: one-line field + Start. */}
              <form
                className="mt-2 flex flex-col gap-2.5 md:mt-2.5 md:flex-row md:items-center md:gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  startIntake(heroDraft);
                }}
              >
                <input
                  value={heroDraft}
                  onChange={(event) => setHeroDraft(event.target.value)}
                  placeholder="In a few words"
                  className="hidden h-12 min-w-0 flex-1 rounded-xl border border-[rgb(246_241_231_/_0.28)] bg-[rgb(246_241_231_/_0.08)] px-3.5 text-base text-[#F6F1E7] outline-none placeholder:text-[rgb(246_241_231_/_0.5)] md:block"
                />
                <button
                  type="submit"
                  className={`${HEAL_PRIMARY} h-11 w-full text-[15px] md:h-12 md:w-auto md:shrink-0 md:px-6 md:text-[15.5px]`}
                >
                  Start
                </button>
              </form>
            </div>
          </section>

          {journalSuggest ? (
            <button
              type="button"
              data-dash-reveal
              onClick={() =>
                startIntake(journalSuggest.name, journalSuggest.key)
              }
              className="mt-2.5 flex w-full cursor-pointer flex-col gap-0.5 rounded-2xl border border-dashed border-[color-mix(in_srgb,var(--heal-accent)_55%,transparent)] bg-[color-mix(in_srgb,var(--heal-tint)_55%,transparent)] px-4 py-3 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--heal-tint)_75%,transparent)] sm:mt-4 sm:gap-1 sm:py-3.5"
            >
              <span className="text-[11px] font-semibold uppercase tracking-[1.4px] text-accent-strong">
                From your journal
              </span>
              <span className="text-[14px] leading-snug text-foreground sm:text-[15px]">
                <strong className="font-semibold">{journalSuggest.name}</strong> has
                come up in {journalSuggest.entryCount} entries. Start with that?
              </span>
            </button>
          ) : null}

          <section data-dash-reveal className="mt-4 sm:mt-8">
            <p className="text-[11px] font-semibold uppercase tracking-[1.6px] text-accent-strong">
              How it works
            </p>
            {/* Mobile: one card, three compact rows. Desktop: three cards. */}
            <ul className="mt-2 hidden gap-3 md:mt-3 md:grid md:grid-cols-3">
              {HOW_IT_WORKS.map((step, index) => (
                <li
                  key={step.title}
                  className="rounded-2xl border border-border bg-card px-4 py-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
                >
                  <p className="text-[15px] font-semibold leading-snug text-foreground">
                    <span className="text-gold">{index + 1}. </span>
                    {step.title}
                  </p>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-muted">
                    {step.body}
                  </p>
                </li>
              ))}
            </ul>
            <div className="mt-2 overflow-hidden rounded-2xl border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] md:hidden">
              {HOW_IT_WORKS.map((step, index) => (
                <div
                  key={step.title}
                  className={`flex items-start gap-3 px-3.5 py-3 ${
                    index > 0 ? "border-t border-border" : ""
                  }`}
                >
                  <span
                    className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--gold)_18%,white)] text-[11px] font-semibold text-gold"
                    aria-hidden
                  >
                    {index + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold leading-snug text-foreground">
                      {step.title}
                    </span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-muted">
                      {step.body}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </section>

          <p
            data-dash-reveal
            className="mt-3 text-[12px] leading-relaxed text-muted sm:mt-4 sm:text-[12.5px]"
          >
            Most of it happens out there. Heal helps you notice it and take the next
            step.
          </p>
          {showHealGuides ? (
            <HealGuidesBlock
              guides={healGuides.slice(0, 4)}
              loading={healGuidesLoading && healGuides.length === 0}
            />
          ) : null}
          <HealSupportFooter
            className="mt-2 sm:mt-6 sm:text-[12.5px]"
          />
        </>
      ) : (
        <>
          <section
            data-dash-reveal
            className="relative flex flex-col overflow-hidden rounded-[22px] px-5 pb-4 pt-4 shadow-[0_12px_34px_rgba(15,27,45,0.18)] md:px-7 md:pb-6 md:pt-7"
            style={{ backgroundColor: "#1E232E" }}
          >
            <div className="navy-paisley-plate" aria-hidden />
            <div className="relative flex flex-col gap-2.5 md:gap-3">
              <h2 className="text-balance font-display text-[22px] leading-[1.2] tracking-[-0.01em] text-[#F6F1E7] md:text-[30px]">
                What you&apos;re carrying
              </h2>
              <p className="text-[14px] leading-[1.45] text-[rgb(246_241_231_/_0.82)] md:text-[15px]">
                {active.length === 1
                  ? "1 thing you\u2019re working through"
                  : `${active.length} things you\u2019re working through`}
              </p>
              <button
                type="button"
                className={`${HEAL_PRIMARY} mt-1 inline-flex h-11 w-full items-center justify-center gap-2 text-[15px] md:h-12 md:text-[15.5px]`}
                onClick={() => startIntake()}
              >
                <Heart className="size-4 shrink-0" strokeWidth={1.85} aria-hidden />
                New Heal item
              </button>
              {/* Was: small "+ New" link (heal-overview-v5). */}
            </div>
          </section>

          <ul
            data-dash-reveal
            className="mt-3 grid grid-cols-1 gap-2 md:mt-4 md:grid-cols-3 md:gap-3"
          >
            {active.map((item) => (
              <CarryCard key={item.id} item={item} />
            ))}
          </ul>

          {/* Was full-width journal suggest; now one column beside Resolved (navy-header-v2). */}
        </>
      )}

      {/* Previous empty-state paisley navy hero — replaced by consciously-heal-first-visit.
      <section
        data-dash-reveal
        className="relative flex flex-col overflow-hidden rounded-[22px] px-5 py-[22px] shadow-[0_12px_34px_rgba(15,27,45,0.18)] md:px-7 md:py-6"
        style={{ backgroundColor: "#0F1B2D" }}
      >
        <div className="navy-paisley-plate" aria-hidden />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "radial-gradient(circle at 88% 18%, rgba(217,184,124,0.22) 0, rgba(217,184,124,0) 38%)",
          }}
          aria-hidden
        />
        <div className="relative flex flex-col gap-3">
          <h2 className="font-display text-[22px] leading-[1.2] tracking-[-0.01em] text-[#F6F1E7] md:text-[30px]">
            What&apos;s hurting or holding you back?
          </h2>
          <p className="max-w-xl text-[15px] leading-[1.55] text-[rgb(246_241_231_/_0.82)]">
            A breakup, a loss, a regret, a thought you can&apos;t shake. Write it how you&apos;d say
            it, negative included. It&apos;s private.
          </p>
          <form
            className="mt-1 flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!name.trim()) return;
              setDescribe({
                name: name.trim(),
                areaId: null,
                obstacleId: null,
                nameLocked: true,
                journalThemeKey: null,
              });
            }}
          >
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. A recent breakup"
              className="h-12 min-w-0 w-full rounded-xl border border-[rgb(246_241_231_/_0.28)] bg-[rgb(246_241_231_/_0.08)] px-3.5 text-base text-[#F6F1E7] outline-none backdrop-blur-[8px] placeholder:text-[rgb(246_241_231_/_0.5)]"
            />
            <button type="submit" className={`${HEAL_PRIMARY} h-12 w-full text-[15.5px]`}>
              Start
            </button>
          </form>
          <p className="text-[13.5px] leading-[1.5] text-[rgb(246_241_231_/_0.65)]">
            Next you&apos;ll describe what happened. Day-to-day thoughts belong in{" "}
            <Link href="/journal" className="font-semibold text-[#F6F1E7]">
              Journal
            </Link>
            .
          </p>
        </div>
      </section>
      */}

      {/* Previous empty-state white card — replaced by paisley navy hero.
      <section
        data-dash-reveal
        className="rounded-2xl border border-border bg-card p-4 md:p-8"
      >
        ...
      </section>
      */}

      {/* Short blocks sit on the 3-col grid — one column each, never full bleed. */}
      {!isEmpty && journalSuggest ? (
        <div
          data-dash-reveal
          className="mt-[18px] grid grid-cols-1 gap-2 sm:mt-8 md:grid-cols-3 md:gap-3"
        >
          <button
            type="button"
            onClick={() =>
              startIntake(journalSuggest.name, journalSuggest.key)
            }
            className="flex w-full cursor-pointer flex-col gap-0.5 rounded-2xl border border-dashed border-[color-mix(in_srgb,#C8A46A_55%,transparent)] bg-[color-mix(in_srgb,#C8A46A_10%,transparent)] px-4 py-3 text-left transition-colors hover:bg-[color-mix(in_srgb,#C8A46A_16%,transparent)] sm:gap-1 sm:py-3.5"
          >
            <span className="text-[11px] font-semibold uppercase tracking-[1.4px] text-accent-strong">
              From your journal
            </span>
            <span className="text-[14px] leading-snug text-foreground sm:text-[15px]">
              <strong className="font-semibold">{journalSuggest.name}</strong> has
              come up in {journalSuggest.entryCount} entries. Start with that?
            </span>
          </button>
          {/* Was: Resolved link beside journal suggest — Resting card below instead. */}
        </div>
      ) : null}
      {/* Was: Resolved overview link (collapsed row). Resting card is preferred.
      {!journalSuggest && resolved.length > 0 && !isEmpty ? (
        <Link href="/heal/resolved">…Resolved…</Link>
      ) : null}
      */}

      {!isEmpty ? (
        <HealRestingOverviewCard
          items={resting}
          archivedCount={archived.length}
          onReopen={(itemId) =>
            setStore(setHealItemStatus(loadHealStore(), itemId, "active"))
          }
        />
      ) : null}

      {!isEmpty && showHealGuides ? (
        <HealGuidesBlock
          guides={healGuides.slice(0, 4)}
          loading={healGuidesLoading && healGuides.length === 0}
        />
      ) : null}

      {/* Previous support card — first-visit uses muted line under How it works; list view keeps a compact line. */}
      {!isEmpty ? (
        <HealSupportFooter className="mt-6 sm:mt-8 sm:text-[12.5px]" />
      ) : null}

      {/* Previous support card with Heart icon:
      <section
        data-dash-reveal
        className="mt-3 flex items-start gap-2 rounded-2xl border border-border bg-card px-4 py-3 text-[13px] text-muted sm:mt-8"
      >
        <Heart className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>
          Heal is support, not therapy. If you&apos;re struggling, talk to someone: Samaritans 116 123,
          free, any time.{" "}
          <Link href="/heal/support" className="font-semibold text-accent-link">
            More support
          </Link>
        </p>
      </section>
      */}

      {describe ? (
        <DescribeDialog
          initialName={describe.name}
          nameLocked={describe.nameLocked}
          areaId={describe.areaId}
          obstacleId={describe.obstacleId}
          journalThemeKey={describe.journalThemeKey}
          onClose={() => setDescribe(null)}
          onSaved={(id) => {
            const next = loadHealStore();
            setStore(next);
            setDescribe(null);
            const item = next.items.find((x) => x.id === id);
            router.push(item ? healItemHref(item) : `/heal/${encodeURIComponent(id)}`);
          }}
        />
      ) : null}
    </div>
  );
}

/** Eyebrow + All + list card — no outer OverviewSection card. */
function HealGuidesBlock({
  guides,
  loading,
}: {
  guides: Guide[];
  loading: boolean;
}) {
  return (
    <section
      data-dash-reveal
      className="mt-6 flex flex-col gap-2.5 sm:mt-8"
      aria-labelledby="heal-guides-heading"
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id="heal-guides-heading"
          className="text-[11px] font-semibold uppercase tracking-[1.6px] text-[#8A6424]"
        >
          Guides
        </h2>
        <Link
          href="/heal/guides"
          className="inline-flex h-[34px] shrink-0 items-center gap-1 rounded-full border border-border bg-card pl-3.5 pr-2 text-[13px] font-semibold text-foreground"
        >
          All
          <SelectChevron direction="right" />
        </Link>
      </div>
      {loading ? (
        <div className="overflow-hidden rounded-2xl border border-border bg-card md:grid md:grid-cols-4 md:gap-3 md:border-0 md:bg-transparent">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="mm-skeleton h-[72px] border-b border-border last:border-0 md:h-[160px] md:rounded-[14px] md:border-0"
            />
          ))}
        </div>
      ) : (
        <MeditateGuidesGrid guides={guides} area="heal" />
      )}
    </section>
  );
}

function CarryCard({ item }: { item: HealItem }) {
  // Was: state dots, status line, Next/check-in footer (heal-overview-cards).
  const feelings = item.qualities;

  return (
    <li>
      <Link
        href={healItemHref(item)}
        className="block rounded-2xl border border-border bg-card px-3.5 py-3.5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:px-4"
      >
        <span className="flex items-start justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[1.6px] text-accent-strong">
            {itemEyebrow(item)}
          </span>
          <SelectChevron direction="right" />
        </span>
        <span className="mt-2.5 flex items-center gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full accent-fill-gradient text-foreground">
            <HealTypeIcon type={item.type} size={17} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-[20px] leading-tight text-foreground">
              {item.title}
            </span>
          </span>
        </span>
        {item.sensitive ? (
          <span className="mt-3 block">
            {/* Outlined label — not a filled feeling chip (heal-kinds-chip). */}
            <span className="inline-flex rounded-full border border-border bg-transparent px-2.5 py-1 text-[12px] font-semibold text-muted">
              Sensitive
            </span>
          </span>
        ) : feelings.length ? (
          <span className="mt-3 block">
            <span className="block text-[13px] text-muted">
              The feelings to find again
            </span>
            <span className="mt-2 flex flex-wrap gap-1.5">
              {feelings.map((quality) => (
                <span
                  key={quality.id}
                  className="rounded-full border border-border bg-background px-2.5 py-1 text-[12px] font-medium text-foreground"
                >
                  {qualityLabel(item, quality)}
                </span>
              ))}
            </span>
          </span>
        ) : null}
      </Link>
    </li>
  );
}

function DescribeDialog({
  initialName,
  nameLocked,
  areaId,
  obstacleId,
  journalThemeKey,
  onClose,
  onSaved,
}: {
  initialName: string;
  nameLocked: boolean;
  areaId: string | null;
  obstacleId: string | null;
  journalThemeKey: string | null;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [name, setName] = useState(initialName);
  const [text, setText] = useState("");
  const [ai, setAi] = useState(true);

  function save() {
    const title = (nameLocked ? initialName : name).trim();
    if (!title || !text.trim()) return;
    let next = createHealItem(loadHealStore(), {
      type: "other",
      title,
      since: null,
      aboutText: "",
      lifeAreaId: areaId,
      photoDataUrl: null,
      journalThemeKey,
    });
    const item = next.items[0];
    if (!item) return;
    const split = obstacleId?.indexOf("::") ?? -1;
    const obstacleLink =
      obstacleId && split > 0
        ? { lifeAreaId: obstacleId.slice(0, split), label: obstacleId.slice(split + 2) }
        : null;
    next = patchHealItem(next, item.id, {
      aiEnabled: ai,
      sourceObstacleId: obstacleId,
      linkedObstacles: obstacleLink ? [obstacleLink] : item.linkedObstacles,
      linkedLifeAreaIds: areaId ? [areaId] : item.linkedLifeAreaIds,
    });
    next = addHealUpdate(next, item.id, text);
    saveHealStore(next);
    onSaved(item.id);
  }

  return (
    <HealOverlay title="Describe it" onClose={onClose} wide>
      <div className="flex min-h-[70dvh] flex-col overflow-y-auto px-5 py-5 sm:min-h-0">
        {nameLocked ? (
          <p className="text-[13px] font-semibold text-muted">{initialName}</p>
        ) : (
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. A recent breakup"
            className="h-11 rounded-xl border border-border bg-background px-3 font-display text-[17px] italic outline-none placeholder:text-muted"
          />
        )}
        <h2 className="mt-3 font-display text-[26px] leading-tight text-foreground">
          What happened, and what&apos;s still on your mind?
        </h2>
        <p className="mt-1 text-[13px] text-muted">Type or speak. A few sentences is enough.</p>
        <div className="relative mt-3">
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={8}
            className="w-full resize-none rounded-xl border border-border bg-background px-3 py-3 pr-14 font-display text-[17px] leading-relaxed outline-none"
          />
          <span className="absolute bottom-2 right-2">
            <DictationMicButton
              variant="inset"
              onTranscript={(spoken) => setText((current) => appendSpokenText(current, spoken))}
            />
          </span>
        </div>
        <label className="mt-3 flex items-start gap-2 text-[13px] text-foreground">
          <input type="checkbox" checked={ai} onChange={(event) => setAi(event.target.checked)} className="mt-0.5" />
          <span>Let AI read this to suggest exercises. Only this item&apos;s writing is used.</span>
        </label>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <button type="button" className={HEAL_PRIMARY} disabled={!text.trim() || !(nameLocked ? initialName : name).trim()} onClick={save}>
            Save
          </button>
          <button type="button" className={HEAL_OUTLINE} onClick={onClose}>
            Back
          </button>
          <p className="hidden text-[12px] text-muted sm:ml-auto sm:block">Opens with your exercises ready</p>
        </div>
        <Mic className="sr-only" aria-hidden />
      </div>
    </HealOverlay>
  );
}

/** Full Resting + Archived lists. Items are not openable from here. */
export function HealRested() {
  const [store, setStore] = useHealStore();
  const resting = restingOverviewHealItems(store);
  const archived = archivedHealItems(store);

  function reopen(itemId: string) {
    setStore(setHealItemStatus(loadHealStore(), itemId, "active"));
  }

  return (
    <div className={HEAL_PAGE}>
      <p className="text-[11px] font-semibold uppercase tracking-[1.6px] text-accent-strong">
        Resting
      </p>
      {resting.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Nothing resting yet.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {resting.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5"
            >
              <span
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full"
                style={{
                  backgroundColor: "color-mix(in srgb, #C8A46A 18%, white)",
                  color: HEAL_SETUP_GOLD,
                }}
              >
                <HealTypeIcon type={item.type} size={15} />
              </span>
              <div className="min-w-0 flex-1">
                <span className="block text-[11px] font-semibold uppercase tracking-[1.2px] text-accent-strong">
                  {healTypeLabel(item.type)}
                </span>
                <span className="block font-display text-[18px] text-foreground">
                  {item.title}
                </span>
                <span className="text-[12px] text-muted">
                  Resting since {formatHealMonth(item.restedAt)}
                </span>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
                <button
                  type="button"
                  className="cursor-pointer text-[13px] font-semibold text-muted"
                  onClick={() =>
                    setStore(archiveHealItem(loadHealStore(), item.id))
                  }
                >
                  Archive
                </button>
                <button
                  type="button"
                  className="cursor-pointer text-[13px] font-semibold text-accent-link"
                  onClick={() => reopen(item.id)}
                >
                  Reopen
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-8 text-[11px] font-semibold uppercase tracking-[1.6px] text-accent-strong">
        Archived
      </p>
      {archived.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Nothing archived yet.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {archived.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5"
            >
              <span
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full"
                style={{
                  backgroundColor: "color-mix(in srgb, #C8A46A 18%, white)",
                  color: HEAL_SETUP_GOLD,
                }}
              >
                <HealTypeIcon type={item.type} size={15} />
              </span>
              <div className="min-w-0 flex-1">
                <span className="block text-[11px] font-semibold uppercase tracking-[1.2px] text-accent-strong">
                  {healTypeLabel(item.type)}
                </span>
                <span className="block font-display text-[18px] text-foreground">
                  {item.title}
                </span>
                <span className="text-[12px] text-muted">
                  Archived {formatHealMonth(item.archivedAt)}
                </span>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
                <button
                  type="button"
                  className="cursor-pointer text-[13px] font-semibold text-muted"
                  onClick={() =>
                    setStore(unarchiveHealItem(loadHealStore(), item.id))
                  }
                >
                  Unarchive
                </button>
                <button
                  type="button"
                  className="cursor-pointer text-[13px] font-semibold text-accent-link"
                  onClick={() => reopen(item.id)}
                >
                  Reopen
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** @deprecated Archived lives under /heal/rested — keep route as alias. */
export function HealResolved() {
  return <HealRested />;
}
