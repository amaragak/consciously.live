/**
 * Three-way "latest change wins" merge (Apple Notes style — no forks).
 *
 * base   = last copy both sides agreed on (last successful fetch / push)
 * local  = device copy with unsent edits
 * remote = fresh cloud copy
 *
 * Per item: a side that did not change it since base yields to the side that
 * did. If both changed it, the newer timestamp wins. Adds on either side are
 * kept; a delete on one side wins unless the other side edited it later.
 */

type WithId = { id: string };

/** Key-order independent (DynamoDB maps do not keep key order). */
export function stableJson(v: unknown): string {
  return JSON.stringify(v, (_k, val: unknown) =>
    val && typeof val === "object" && !Array.isArray(val)
      ? Object.fromEntries(
          Object.keys(val as Record<string, unknown>)
            .sort()
            .map((k) => [k, (val as Record<string, unknown>)[k]]),
        )
      : val,
  );
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try {
    return stableJson(a) === stableJson(b);
  } catch {
    return false;
  }
}

function ms(iso: unknown): number {
  if (typeof iso !== "string") return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

export type MergeClock = {
  /** When the local side last changed (pending write time). */
  localAt: string;
  /** When the remote side last changed (cloud updatedAt). */
  remoteAt: string;
};

function localWins(
  localItem: unknown,
  remoteItem: unknown,
  stamp: ((x: never) => unknown) | undefined,
  clock: MergeClock,
): boolean {
  const l = stamp && localItem ? ms(stamp(localItem as never)) : 0;
  const r = stamp && remoteItem ? ms(stamp(remoteItem as never)) : 0;
  if (l && r && l !== r) return l > r;
  return ms(clock.localAt) >= ms(clock.remoteAt);
}

export function mergeScalar3<T>(
  base: T | undefined,
  local: T,
  remote: T,
  clock: MergeClock,
): T {
  const localChanged = !same(base, local);
  const remoteChanged = !same(base, remote);
  if (!localChanged) return remote;
  if (!remoteChanged) return local;
  return ms(clock.localAt) >= ms(clock.remoteAt) ? local : remote;
}

export function mergeById3<T extends WithId>(
  base: readonly T[] | undefined,
  local: readonly T[],
  remote: readonly T[],
  clock: MergeClock,
  stamp?: (item: T) => unknown,
): T[] {
  const baseMap = new Map((base ?? []).map((x) => [x.id, x] as const));
  const localMap = new Map(local.map((x) => [x.id, x] as const));
  const remoteMap = new Map(remote.map((x) => [x.id, x] as const));
  const out: T[] = [];
  const seen = new Set<string>();

  const decide = (id: string): T | null => {
    const b = baseMap.get(id);
    const l = localMap.get(id);
    const r = remoteMap.get(id);
    const inBase = baseMap.has(id);
    const localChanged = inBase ? !same(b, l) : l !== undefined;
    const remoteChanged = inBase ? !same(b, r) : r !== undefined;

    if (!localChanged) return r ?? null;
    if (!remoteChanged) return l ?? null;
    // Both sides touched it.
    if (l === undefined) {
      // Local deleted, remote edited → newer wins.
      return localWins(undefined, r, stamp as never, clock) ? null : (r ?? null);
    }
    if (r === undefined) {
      return localWins(l, undefined, stamp as never, clock) ? l : null;
    }
    return localWins(l, r, stamp as never, clock) ? l : r;
  };

  // Keep remote order first, then local-only adds in local order.
  for (const item of remote) {
    seen.add(item.id);
    const v = decide(item.id);
    if (v) out.push(v);
  }
  for (const item of local) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const v = decide(item.id);
    if (v) out.push(v);
  }
  for (const item of base ?? []) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const v = decide(item.id);
    if (v) out.push(v);
  }
  return out;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function isoAfter(a: string | null | undefined, b: string | null | undefined): boolean {
  return ms(a) > ms(b);
}
