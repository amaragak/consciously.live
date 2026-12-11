/**
 * Raw-request smoke: a guest session must be refused on every write / AI
 * endpoint (403 guest_readonly) and the guest's data must not change.
 *
 *   AWS_PROFILE=mm npx tsx backend/scripts/guest-write-smoke.ts [apiBase]
 *
 * Needs no AWS calls itself — only POST /auth/guest and the endpoints below.
 * Prints one line per endpoint; exits 1 if any write is NOT refused or the
 * guest's Ideate / Journal stores changed.
 */
import { createHash } from "node:crypto";

const API = (
  process.argv[2] ??
  process.env.VITE_MEDIMADE_API_URL ??
  "https://el8ez5rdrj.execute-api.eu-west-2.amazonaws.com"
).replace(/\/$/, "");

type Case = {
  method: "POST" | "PUT" | "PATCH";
  path: string;
  body?: unknown;
  /** Not guest-aware by design (no session): reported, not failed. */
  unauthenticated?: boolean;
};

const CASES: Case[] = [
  // Stores (autosave / drafts)
  { method: "PUT", path: "/ideate/store", body: { store: { version: 1, updatedAt: new Date().toISOString() } } },
  { method: "PUT", path: "/journal/store", body: { store: { v: 2, entries: [], folders: [] } } },
  { method: "PUT", path: "/assistant-chat/store", body: { store: { v: 1, threads: [] } } },
  { method: "PUT", path: "/dashboard/daily-status", body: { date: "2026-01-01", manual: {} } },
  { method: "POST", path: "/dashboard/play-events", body: { meditationId: "x" } },
  // Story (text update, intake, compose, raise…)
  { method: "POST", path: "/manifest/story/raise", body: { draft: "x" } },
  { method: "POST", path: "/manifest/story/raise-another", body: { draft: "x" } },
  { method: "POST", path: "/manifest/story/compose", body: { sections: [] } },
  { method: "POST", path: "/manifest/story/summarize", body: { text: "x" } },
  { method: "POST", path: "/manifest/story/intake", body: { message: "x" } },
  { method: "POST", path: "/manifest/story/intake-write", body: { messages: [] } },
  { method: "POST", path: "/manifest/story/topics", body: { op: "positive", lines: [] } },
  // Vision board
  { method: "POST", path: "/ideate/vision/generate", body: { prompt: "me on a beach" } },
  { method: "POST", path: "/ideate/vision/media", body: { contentType: "image/png" } },
  { method: "POST", path: "/ideate/famous-quotes", body: { query: "stoic" }, unauthenticated: true },
  // Create meditation + library
  { method: "POST", path: "/meditation/audio/jobs", body: { transcript: "x", reference_id: "x" } },
  { method: "POST", path: "/library/meditations/draft", body: { draft: {} } },
  { method: "PATCH", path: "/library/meditations/favourite", body: { id: "x", favourite: true } },
  { method: "PATCH", path: "/library/meditations/rating", body: { id: "x", rating: 5 } },
  { method: "PATCH", path: "/library/meditations/archive", body: { id: "x", archived: true } },
  { method: "PATCH", path: "/library/meditations/title", body: { id: "x", title: "x" } },
  { method: "PATCH", path: "/library/meditations/public", body: { id: "x", public: true } },
  { method: "PATCH", path: "/library/meditations/share", body: { id: "x", share: true } },
  { method: "PATCH", path: "/library/meditations/mix", body: { id: "x" } },
  { method: "PATCH", path: "/library/meditations/dev-refresh", body: { id: "x" } },
  // AI
  { method: "POST", path: "/heal/ai", body: { prompt: "x" } },
  { method: "POST", path: "/heal/screen", body: { text: "x" } },
  { method: "POST", path: "/affirmations/generate", body: {} },
  { method: "POST", path: "/affirmations/speak", body: { text: "x" } },
  { method: "POST", path: "/journal/insights", body: {} },
  { method: "POST", path: "/journal/weekly-reflection", body: {} },
  { method: "POST", path: "/journal/transcribe", body: { audioBase64: "AAAA" } },
  { method: "POST", path: "/journal/voice", body: { contentType: "audio/webm" } },
  { method: "POST", path: "/journal/import/pdf", body: { units: [] } },
  { method: "POST", path: "/journal/import/ocr", body: { imageBase64: "AAAA" } },
  // Account
  { method: "PATCH", path: "/settings", body: { meditate: { showCreateHint: false } } },
  { method: "PATCH", path: "/me/username", body: { username: "guestsmoketest" } },
  { method: "POST", path: "/auth/profile/display-name", body: { displayName: "Smoke" } },
  { method: "POST", path: "/billing/checkout-session", body: { priceId: "x" } },
  { method: "POST", path: "/auth/account/delete", body: {} },
  // Public Function URL / unauthenticated gateways (no session to refuse on)
  { method: "POST", path: "/fish/tts", body: { text: "x" }, unauthenticated: true },
  { method: "POST", path: "/orpheus/tts", body: { text: "x" }, unauthenticated: true },
  { method: "POST", path: "/audio/voice-fx", body: {}, unauthenticated: true },
];

function sha(s: string): string {
  return createHash("sha256").update(s).digest("hex").slice(0, 12);
}

async function main() {
  const login = await fetch(`${API}/auth/guest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  const loginJson = (await login.json()) as { accessToken?: string; token?: string; jwt?: string };
  const jwt = loginJson.accessToken ?? loginJson.token ?? loginJson.jwt;
  console.log(`POST /auth/guest → ${login.status} ${jwt ? "(token ok)" : "(NO TOKEN)"}`);
  if (!jwt) {
    console.log(JSON.stringify(loginJson).slice(0, 300));
    process.exit(2);
  }
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${jwt}`,
    "X-Medimade-Authorization": `Bearer ${jwt}`,
    "X-Guest-First-Launch": "2026-12-10",
  };

  async function snapshot(): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    for (const p of ["/ideate/store", "/journal/store", "/assistant-chat/store", "/settings"]) {
      const r = await fetch(`${API}${p}`, { headers });
      // serverTime is stamped on every GET — not data.
      const t = (await r.text()).replace(/"serverTime":"[^"]*"/g, "");
      out[p] = `${r.status}:${sha(t)}`;
    }
    return out;
  }

  const before = await snapshot();
  let bad = 0;
  for (const c of CASES) {
    const res = await fetch(`${API}${c.path}`, {
      method: c.method,
      headers,
      body: JSON.stringify(c.body ?? {}),
    });
    const text = await res.text();
    let code = "";
    try {
      code = (JSON.parse(text) as { code?: string }).code ?? "";
    } catch {
      /* not json */
    }
    const refused = res.status === 403 && code === "guest_readonly";
    const tag = refused ? "REFUSED" : c.unauthenticated ? "n/a (unauthenticated gateway)" : "!! NOT REFUSED";
    if (!refused && !c.unauthenticated) bad += 1;
    console.log(
      `${c.method.padEnd(5)} ${c.path.padEnd(38)} → ${res.status} ${code || text.slice(0, 60).replace(/\s+/g, " ")}  ${tag}`,
    );
  }
  const after = await snapshot();
  const changed = Object.keys(before).filter((k) => before[k] !== after[k]);
  console.log("\nGET snapshots before/after:");
  for (const k of Object.keys(before)) {
    console.log(`  ${k.padEnd(24)} ${before[k]}  ${after[k]}  ${before[k] === after[k] ? "unchanged" : "!! CHANGED"}`);
  }
  if (changed.length) bad += changed.length;
  console.log(bad ? `\nFAIL: ${bad} problem(s)` : "\nOK: every write refused, data unchanged");
  process.exit(bad ? 1 : 0);
}

void main();
