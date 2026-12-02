/**
 * Shift fixture relative dayOffsets so newest content lands on "yesterday",
 * keeping weekday alignment when possible.
 */

export function shiftAnchorYesterday(now = new Date()): Date {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - 1);
  return d;
}

/** ISO for (anchor - dayOffset) at given hour. */
export function isoFromDayOffset(
  dayOffset: number,
  hour = 9,
  minute = 15,
  anchor = shiftAnchorYesterday(),
): string {
  const d = new Date(anchor);
  d.setDate(d.getDate() - Math.max(0, Math.floor(dayOffset)));
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

/**
 * Walk a JSON-like value and rewrite string fields that look like fixture
 * absolute ISO timestamps when a sibling `dayOffset` is present on objects,
 * or when keys end with `At` / equal `createdAt`/`updatedAt` and a dayOffset
 * was already applied via map helpers. Prefer explicit helpers for stores.
 */
export function mapWithDayOffsetIso<T extends { dayOffset?: number }>(
  rows: T[] | undefined,
  mapRow: (row: T, iso: string) => T,
  defaultHour = 10,
): T[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    const offset = typeof row.dayOffset === "number" ? row.dayOffset : 0;
    const iso = isoFromDayOffset(offset, defaultHour);
    return mapRow(row, iso);
  });
}
