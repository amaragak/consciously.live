import { useEffect, useState } from "react";
import {
  adminAlwaysNewEnsure,
  adminAlwaysNewWipe,
  adminGuestAccountsCreate,
  adminGuestAccountsDelete,
  adminGuestAccountsList,
  adminGuestAccountsReset,
  adminGuestAccountsRotatePassword,
  adminGuestAccountsSignInAs,
  type AdminAlwaysNewAccountRow,
  type AdminGuestAccountRow,
} from "@/lib/medimade-api";

export function AdminGuestAccountsPanel() {
  const [guests, setGuests] = useState<AdminGuestAccountRow[]>([]);
  const [alwaysNew, setAlwaysNew] = useState<AdminAlwaysNewAccountRow | null>(
    null,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rotatedPassword, setRotatedPassword] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function refresh() {
    const data = await adminGuestAccountsList();
    setGuests(data.guests);
    setAlwaysNew(data.alwaysNew);
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await adminGuestAccountsList();
        if (cancelled) return;
        setGuests(data.guests);
        setAlwaysNew(data.alwaysNew);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to load guests");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError(null);
    setMessage(null);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Guest accounts</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Sam demo accounts for screenshots and testing, plus{" "}
          <code className="text-xs">new@consciously.live</code> which always
          wipes to a brand-new signup.
        </p>
      </div>

      {error ? (
        <p className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="rounded-md border border-border bg-card px-3 py-2 text-sm">
          {message}
        </p>
      ) : null}
      {rotatedPassword ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          New guest password (shown once):{" "}
          <code className="select-all font-mono">{rotatedPassword}</code>
        </p>
      ) : null}

      <section className="rounded-lg border border-border p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              new@consciously.live · always new
            </h2>
            <p className="mt-1 text-xs text-muted">
              Same password as guest accounts. Never seeded. Wipes on every
              sign-in and sign-out.
            </p>
            {alwaysNew ? (
              <p className="mt-2 text-xs text-muted">
                Session:{" "}
                {alwaysNew.activeSession ? (
                  <span className="font-medium text-foreground">active</span>
                ) : (
                  "idle"
                )}
                {alwaysNew.lastWipeAt
                  ? ` · last wipe ${new Date(alwaysNew.lastWipeAt).toLocaleString()}`
                  : " · never wiped"}
                {" · "}AI $
                {Number(alwaysNew.aiSpendSinceResetUsd || 0).toFixed(2)} / $
                {Number(alwaysNew.aiSpendLimitUsd || 0).toFixed(2)}
              </p>
            ) : (
              <p className="mt-2 text-xs text-muted">
                Not provisioned yet — Ensure creates Cognito + empty Users row.
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={Boolean(busy)}
              className="rounded-full border border-border px-3 py-1.5 text-sm disabled:opacity-50"
              onClick={() =>
                run("ensure-new", async () => {
                  await adminAlwaysNewEnsure();
                  setMessage("Ensured new@consciously.live (wiped empty).");
                })
              }
            >
              {busy === "ensure-new" ? "Ensuring…" : "Ensure account"}
            </button>
            <button
              type="button"
              disabled={Boolean(busy)}
              className="rounded-full bg-selected px-3 py-1.5 text-sm font-medium text-on-selected disabled:opacity-50"
              onClick={() =>
                run("wipe-new", async () => {
                  await adminAlwaysNewWipe();
                  setMessage("Wiped new@consciously.live.");
                })
              }
            >
              {busy === "wipe-new" ? "Wiping…" : "Wipe now"}
            </button>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={Boolean(busy)}
          className="rounded-full bg-selected px-3 py-1.5 text-sm font-medium text-on-selected disabled:opacity-50"
          onClick={() =>
            run("create", async () => {
              await adminGuestAccountsCreate();
              setMessage("Created and seeded a guest account.");
            })
          }
        >
          {busy === "create" ? "Creating…" : "Create guest account"}
        </button>
        <button
          type="button"
          disabled={Boolean(busy)}
          className="rounded-full border border-border px-3 py-1.5 text-sm disabled:opacity-50"
          onClick={() =>
            run("rotate", async () => {
              const r = await adminGuestAccountsRotatePassword();
              setRotatedPassword(r.password);
              setMessage(`Password applied to ${r.appliedTo.length} account(s).`);
            })
          }
        >
          {busy === "rotate" ? "Rotating…" : "Rotate password"}
        </button>
        <span className="rounded-full border border-dashed border-border px-3 py-1.5 text-sm text-muted">
          Regenerate data (disabled — hand fixture)
        </span>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-card/60 text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">Account</th>
              <th className="px-3 py-2 font-medium">Last reset</th>
              <th className="px-3 py-2 font-medium">AI spend</th>
              <th className="px-3 py-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {guests.length === 0 ? (
              <tr>
                <td className="px-3 py-4 text-muted" colSpan={4}>
                  No Sam guest accounts yet. Create Guest 01 to start.
                </td>
              </tr>
            ) : (
              guests.map((g) => (
                <tr key={g.email} className="border-b border-border last:border-0">
                  <td className="px-3 py-3 align-top">
                    <div className="font-medium">{g.guestLabel}</div>
                    <div className="text-muted">{g.email}</div>
                    <div className="text-xs text-muted">Sam · test account</div>
                  </td>
                  <td className="px-3 py-3 align-top text-muted">
                    {g.lastResetAt
                      ? new Date(g.lastResetAt).toLocaleString()
                      : "Never"}
                  </td>
                  <td className="px-3 py-3 align-top text-muted">
                    ${Number(g.aiSpendSinceResetUsd || 0).toFixed(2)} / $
                    {Number(g.aiSpendLimitUsd || 0).toFixed(2)}
                  </td>
                  <td className="px-3 py-3 align-top">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        className="rounded-full border border-border px-2.5 py-1 text-xs"
                        disabled={Boolean(busy)}
                        onClick={() =>
                          run(`signin-${g.email}`, async () => {
                            await adminGuestAccountsSignInAs(g.email);
                            window.location.assign("/");
                          })
                        }
                      >
                        Sign in as
                      </button>
                      <button
                        type="button"
                        className="rounded-full border border-border px-2.5 py-1 text-xs"
                        disabled={Boolean(busy)}
                        onClick={() => {
                          if (
                            !window.confirm(
                              `Reset ${g.guestLabel}? All edits will be wiped and reseeded.`,
                            )
                          ) {
                            return;
                          }
                          void run(`reset-${g.email}`, async () => {
                            await adminGuestAccountsReset(g.email);
                            setMessage(
                              `Reset ${g.guestLabel}. Sign in as to load the seed on this device.`,
                            );
                          });
                        }}
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        className="rounded-full border border-border px-2.5 py-1 text-xs text-red-700"
                        disabled={Boolean(busy)}
                        onClick={() => {
                          if (
                            !window.confirm(`Delete ${g.guestLabel} permanently?`)
                          ) {
                            return;
                          }
                          void run(`del-${g.email}`, async () => {
                            await adminGuestAccountsDelete(g.email);
                            setMessage(`Deleted ${g.guestLabel}.`);
                          });
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
