/**
 * Admin › Users — look up an account and switch Free / Paid.
 */

import { useState } from "react";
import {
  adminUsersGet,
  adminUsersSetPlan,
  type AdminUserDetail,
} from "@/lib/medimade-api";

export function AdminUsersPanel() {
  const [emailInput, setEmailInput] = useState("");
  const [user, setUser] = useState<AdminUserDetail | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function lookup(email = emailInput) {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setError("Enter an email");
      return;
    }
    setBusy("lookup");
    setError(null);
    setMessage(null);
    try {
      const row = await adminUsersGet(trimmed);
      setUser(row);
      setEmailInput(trimmed);
    } catch (e) {
      setUser(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function setPlan(tier: "free" | "paid") {
    if (!user) return;
    setBusy("plan");
    setError(null);
    setMessage(null);
    try {
      const row = await adminUsersSetPlan(user.email, tier);
      setUser(row);
      setMessage(
        `Plan set to ${tier === "paid" ? "Paid" : "Free"} for ${row.email}.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Users</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Look up an account and switch Free / Paid. There is no billing flow yet —
          plan is set here or server-side only.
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

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void lookup();
        }}
      >
        <label className="flex min-w-[240px] flex-1 flex-col gap-1 text-sm">
          <span className="text-muted">Email</span>
          <input
            type="email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            className="rounded-md border border-border bg-card px-3 py-2"
            placeholder="user@example.com"
            autoComplete="off"
          />
        </label>
        <button
          type="submit"
          disabled={Boolean(busy)}
          className="rounded-full bg-selected px-4 py-2 text-sm font-medium text-on-selected disabled:opacity-50"
        >
          {busy === "lookup" ? "Looking up…" : "Look up"}
        </button>
      </form>

      {user ? (
        <section className="rounded-lg border border-border p-4">
          <h2 className="text-sm font-semibold text-foreground">
            {user.displayName?.trim() || user.email}
          </h2>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted">Email</dt>
              <dd className="font-medium">{user.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">User id</dt>
              <dd className="break-all font-mono text-xs">
                {user.userId || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Role</dt>
              <dd>{user.role}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Created</dt>
              <dd>
                {user.createdAt
                  ? new Date(user.createdAt).toLocaleString()
                  : "—"}
              </dd>
            </div>
            {user.isGuestAccount || user.isAlwaysNewAccount ? (
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted">Flags</dt>
                <dd className="text-muted">
                  {user.isAlwaysNewAccount
                    ? "Always-new test account"
                    : "Guest / test account"}
                </dd>
              </div>
            ) : null}
            {user.allowance ? (
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted">Vision pictures</dt>
                <dd className="text-muted">{user.allowance.label}</dd>
              </div>
            ) : null}
          </dl>

          <div className="mt-5 border-t border-border pt-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">
              Plan
            </p>
            <p className="mt-1 text-sm text-foreground">
              Current:{" "}
              <span className="font-semibold">
                {user.planTier === "paid" ? "Paid" : "Free"}
              </span>
              {user.plan !== user.planTier ? (
                <span className="text-muted"> ({user.plan})</span>
              ) : null}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={Boolean(busy) || user.planTier === "free"}
                className="rounded-full border border-border px-3 py-1.5 text-sm disabled:opacity-50"
                onClick={() => void setPlan("free")}
              >
                {busy === "plan" && user.planTier !== "free"
                  ? "Saving…"
                  : "Set Free"}
              </button>
              <button
                type="button"
                disabled={Boolean(busy) || user.planTier === "paid"}
                className="rounded-full bg-selected px-3 py-1.5 text-sm font-medium text-on-selected disabled:opacity-50"
                onClick={() => void setPlan("paid")}
              >
                {busy === "plan" && user.planTier !== "paid"
                  ? "Saving…"
                  : "Set Paid"}
              </button>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
