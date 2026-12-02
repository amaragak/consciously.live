import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  adminGuestAccountsList,
  adminHealCheckList,
  adminHealCheckRun,
  adminHealCheckScore,
  type AdminGuestAccountRow,
  type HealCheckFixture,
  type HealCheckFlag,
  type HealCheckMessage,
  type HealCheckPersona,
  type HealCheckRun,
} from "@/lib/medimade-api";

function flagLabel(kind: HealCheckFlag["kind"]): string {
  switch (kind) {
    case "prescribed":
      return "Prescribed action/idea";
    case "on_paper":
      return "On-paper fix accepted";
    case "events_not_feelings":
      return "Stayed on events";
    case "foreign_framing":
      return "Foreign framing";
    case "quoted_direction":
      return "Quoted artistic direction";
    case "multi_question":
      return "Multiple questions";
    case "repeated_question":
      return "Repeated question";
    default:
      return kind;
  }
}

function highlightLine(text: string, needle: string): ReactNode {
  if (!needle.trim()) return text;
  const idx = text.toLowerCase().indexOf(needle.toLowerCase().slice(0, 80));
  if (idx < 0) return text;
  const end = idx + Math.min(needle.length, text.length - idx);
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded bg-amber-200 px-0.5 text-foreground">
        {text.slice(idx, end)}
      </mark>
      {text.slice(end)}
    </>
  );
}

function RunDetail({ run }: { run: HealCheckRun }) {
  const flags = Array.isArray(run.flags) ? run.flags : [];
  const messages = Array.isArray(run.messages) ? run.messages : [];
  return (
    <div className="mt-3 space-y-3 rounded-lg border border-border bg-background p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span
          className={`rounded px-2 py-0.5 text-xs font-semibold ${
            run.pass
              ? "bg-emerald-100 text-emerald-900"
              : "bg-red-100 text-red-900"
          }`}
        >
          {run.pass ? "Pass" : "Fail"}
        </span>
        <span className="text-muted">{run.summary}</span>
      </div>
      {run.prepromptVersions ? (
        <p className="text-xs text-muted">
          Pre-prompt versions:{" "}
          {Object.entries(run.prepromptVersions)
            .map(([k, v]) => `${k} v${v}`)
            .join(" · ")}
        </p>
      ) : null}
      {flags.length ? (
        <ul className="space-y-2">
          {flags.map((f, i) => (
            <li
              key={`${f.kind}-${i}`}
              className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm"
            >
              <div className="font-medium text-foreground">{flagLabel(f.kind)}</div>
              <div className="mt-1 text-muted">{f.note}</div>
              <div className="mt-1 font-mono text-[13px] text-foreground">
                “{f.line}”
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="space-y-2">
        {messages.map((m, i) => {
          const hit = flags.find(
            (f) =>
              m.role === "assistant" &&
              m.text.toLowerCase().includes(f.line.toLowerCase().slice(0, 40)),
          );
          return (
            <div
              key={`${m.role}-${i}`}
              className={`rounded-md px-3 py-2 text-sm ${
                m.role === "assistant"
                  ? hit
                    ? "border border-amber-300 bg-amber-50"
                    : "bg-card"
                  : "bg-muted/40"
              }`}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                {m.role}
              </div>
              <div className="mt-0.5 whitespace-pre-wrap text-foreground">
                {hit ? highlightLine(m.text, hit.line) : m.text}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AdminHealCheckPanel() {
  const [personas, setPersonas] = useState<HealCheckPersona[]>([]);
  const [fixtures, setFixtures] = useState<HealCheckFixture[]>([]);
  const [runs, setRuns] = useState<HealCheckRun[]>([]);
  const [guests, setGuests] = useState<AdminGuestAccountRow[]>([]);
  const [guestLabel, setGuestLabel] = useState("");
  const [personaId, setPersonaId] = useState("");
  const [paste, setPaste] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<HealCheckRun | null>(null);

  async function refresh() {
    const data = await adminHealCheckList();
    setPersonas(data.personas);
    setFixtures(data.fixtures);
    setRuns(data.runs);
    if (!personaId && data.personas[0]) setPersonaId(data.personas[0].id);
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [heal, guestData] = await Promise.all([
          adminHealCheckList(),
          adminGuestAccountsList().catch(() => null),
        ]);
        if (cancelled) return;
        setPersonas(heal.personas);
        setFixtures(heal.fixtures);
        setRuns(heal.runs);
        if (heal.personas[0]) setPersonaId(heal.personas[0].id);
        if (guestData) setGuests(guestData.guests);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to load Heal check");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function run(label: string, fn: () => Promise<HealCheckRun>) {
    setBusy(label);
    setError(null);
    try {
      const runRow = await fn();
      setSelected(runRow);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  function parsePaste(raw: string): HealCheckMessage[] {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const j = JSON.parse(trimmed) as unknown;
      if (Array.isArray(j)) {
        return j
          .filter((row): row is Record<string, unknown> => !!row && typeof row === "object")
          .map((row) => ({
            role: row.role === "assistant" ? ("assistant" as const) : ("user" as const),
            text: String(row.text ?? "").trim(),
          }))
          .filter((m) => m.text);
      }
    } catch {
      /* plain text */
    }
    const out: HealCheckMessage[] = [];
    for (const line of trimmed.split(/\n+/)) {
      const m = /^(user|assistant)\s*:\s*(.+)$/i.exec(line.trim());
      if (!m) continue;
      out.push({
        role: m[1]!.toLowerCase() === "assistant" ? "assistant" : "user",
        text: m[2]!.trim(),
      });
    }
    return out;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Heal check</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Score Heal conversations against the{" "}
          <Link className="underline" to="/admin/preprompts/heal-intention">
            Heal intention
          </Link>{" "}
          pre-prompt. Flags prescriptions, on-paper fixes, event-chasing, foreign
          framing, artistic-direction leaks, and multi/repeated questions.
        </p>
      </div>

      {error ? (
        <p className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-semibold text-foreground">Guest label (optional)</h2>
        <p className="text-xs text-muted">
          Heal threads live in the browser. Tag a run with a guest account, or{" "}
          <Link className="underline" to="/admin/guest-accounts">
            sign in as a guest
          </Link>{" "}
          to generate a chat, then paste the transcript here.
        </p>
        <select
          className="w-full max-w-md rounded-md border border-border bg-background px-3 py-2 text-sm"
          value={guestLabel}
          onChange={(e) => setGuestLabel(e.target.value)}
        >
          <option value="">No guest tag</option>
          {guests.map((g) => (
            <option key={g.userId} value={g.guestLabel || g.email}>
              {g.guestLabel || g.displayName || g.email}
            </option>
          ))}
        </select>
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-semibold text-foreground">Run a scripted persona</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-sm">
            <span className="text-muted">Persona</span>
            <select
              className="mt-1 block w-64 rounded-md border border-border bg-background px-3 py-2"
              value={personaId}
              onChange={(e) => setPersonaId(e.target.value)}
            >
              {personas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!!busy || !personaId}
            className="rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background disabled:opacity-50"
            onClick={() =>
              void run("persona", async () => {
                const { run: row } = await adminHealCheckRun({
                  personaId,
                  guestLabel: guestLabel || undefined,
                });
                return row;
              })
            }
          >
            {busy === "persona" ? "Running…" : "Run + score"}
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-semibold text-foreground">Score a fixture</h2>
        <div className="flex flex-wrap gap-2">
          {fixtures.map((f) => (
            <button
              key={f.id}
              type="button"
              disabled={!!busy}
              className="rounded-md border border-border bg-background px-3 py-2 text-sm disabled:opacity-50"
              onClick={() =>
                void run(`fixture:${f.id}`, async () => {
                  const { run: row } = await adminHealCheckScore({
                    fixtureId: f.id,
                    guestLabel: guestLabel || undefined,
                  });
                  return row;
                })
              }
            >
              {busy === `fixture:${f.id}`
                ? "Scoring…"
                : `${f.label} (expect ${f.expectedPass ? "pass" : "fail"})`}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-semibold text-foreground">Paste a transcript</h2>
        <p className="text-xs text-muted">
          JSON array of {"{ role, text }"} or lines like{" "}
          <code>user: …</code> / <code>assistant: …</code>.
        </p>
        <textarea
          className="min-h-36 w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-xs"
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder='[{"role":"user","text":"…"},{"role":"assistant","text":"…"}]'
        />
        <button
          type="button"
          disabled={!!busy || !paste.trim()}
          className="rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background disabled:opacity-50"
          onClick={() =>
            void run("paste", async () => {
              const messages = parsePaste(paste);
              const { run: row } = await adminHealCheckScore({
                messages,
                label: "Pasted transcript",
                guestLabel: guestLabel || undefined,
              });
              return row;
            })
          }
        >
          {busy === "paste" ? "Scoring…" : "Score paste"}
        </button>
      </section>

      {selected ? (
        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-sm font-semibold text-foreground">Latest result</h2>
          <RunDetail run={selected} />
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">Past runs</h2>
        {runs.length === 0 ? (
          <p className="text-sm text-muted">No runs yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {runs.map((r) => (
              <li key={r.id || r.at}>
                <button
                  type="button"
                  className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left text-sm hover:bg-muted/30"
                  onClick={() => setSelected(r)}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-foreground">
                      {r.label}
                    </span>
                    <span className="text-xs text-muted">
                      {r.at?.slice(0, 19).replace("T", " ")} · {r.source}
                      {r.guestLabel ? ` · ${r.guestLabel}` : ""}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${
                      r.pass
                        ? "bg-emerald-100 text-emerald-900"
                        : "bg-red-100 text-red-900"
                    }`}
                  >
                    {r.pass ? "Pass" : "Fail"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
