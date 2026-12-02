/**
 * Admin: per-message token / cache cost for Consciously Chat threads
 * (consciously-chat-suggest-items-cost-v2).
 */

import { useMemo, useState } from "react";
import {
  loadAssistantChatStore,
  type AssistantChatThread,
} from "@/lib/assistant-chat-storage";

function usdGuess(input = 0, output = 0, cacheRead = 0, cacheWrite = 0): number {
  // Haiku 5.5 list rates (approx)
  const inRate = 0.1 / 1_000_000;
  const outRate = 0.5 / 1_000_000;
  const cacheR = 0.01 / 1_000_000;
  const cacheW = 0.125 / 1_000_000;
  return input * inRate + output * outRate + cacheRead * cacheR + cacheWrite * cacheW;
}

export function AdminAssistantChatCosts() {
  const [tick, setTick] = useState(0);
  const threads = useMemo(() => {
    void tick;
    return loadAssistantChatStore()
      .threads.slice()
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [tick]);
  const [openId, setOpenId] = useState<string | null>(threads[0]?.id ?? null);
  const open = threads.find((t) => t.id === openId) ?? null;

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg text-foreground">Chat costs</h2>
        <button
          type="button"
          className="text-[12px] font-semibold text-accent-link"
          onClick={() => setTick((n) => n + 1)}
        >
          Refresh
        </button>
      </div>
      <p className="mt-1 text-[13px] text-muted">
        Tokens recorded on each assistant message (input, output, cached). Haiku by
        default.
      </p>
      <div className="mt-4 grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <ul className="max-h-80 space-y-1 overflow-y-auto">
          {threads.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => setOpenId(t.id)}
                className={`w-full rounded-lg px-2.5 py-2 text-left text-[13px] ${
                  openId === t.id
                    ? "bg-accent-soft font-semibold text-foreground"
                    : "text-muted hover:bg-background"
                }`}
              >
                <span className="block truncate">{t.title || "Untitled"}</span>
                <span className="text-[11px] tabular-nums">
                  {threadTotals(t)}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="min-h-0 max-h-80 overflow-y-auto rounded-xl border border-border">
          {!open ? (
            <p className="p-3 text-[13px] text-muted">Pick a chat.</p>
          ) : (
            <ul className="divide-y divide-border">
              {open.messages
                .map((m, i) => ({ m, i }))
                .filter(({ m }) => m.role === "assistant" && m.usage)
                .map(({ m, i }) => {
                  const u = m.usage!;
                  const cost = usdGuess(
                    u.inputTokens,
                    u.outputTokens,
                    u.cacheReadTokens,
                    u.cacheCreationTokens,
                  );
                  return (
                    <li key={i} className="px-3 py-2.5 text-[12px]">
                      <p className="line-clamp-2 text-foreground">
                        {m.text.slice(0, 140) || "(card only)"}
                      </p>
                      <p className="mt-1 tabular-nums text-muted">
                        in {u.inputTokens ?? 0} · out {u.outputTokens ?? 0}
                        {u.cacheReadTokens
                          ? ` · cache read ${u.cacheReadTokens}`
                          : ""}
                        {u.cacheCreationTokens
                          ? ` · cache write ${u.cacheCreationTokens}`
                          : ""}
                        {" · "}~${cost.toFixed(5)}
                        {u.model ? ` · ${u.model}` : ""}
                      </p>
                    </li>
                  );
                })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function threadTotals(t: AssistantChatThread): string {
  let inn = 0;
  let out = 0;
  let cache = 0;
  for (const m of t.messages) {
    if (!m.usage) continue;
    inn += m.usage.inputTokens ?? 0;
    out += m.usage.outputTokens ?? 0;
    cache += m.usage.cacheReadTokens ?? 0;
  }
  if (!inn && !out) return "no usage yet";
  return `${inn + out} tok${cache ? ` · ${cache} cached` : ""}`;
}
