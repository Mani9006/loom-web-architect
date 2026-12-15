/**
 * Pure helpers for My Collection pipeline stats, shared by the collection
 * overview cards and the per-session Stats tab so both always agree.
 */

export const MC_TRACKED_STATUSES = [
  "discovered",
  "saved",
  "applied",
  "viewed",
  "interview",
  "take_home",
  "offer",
  "hold",
  "rejected",
  "withdrawn",
] as const;

export type McTrackedStatus = (typeof MC_TRACKED_STATUSES)[number];

/** Statuses that can only be reached after an application was submitted. */
export const MC_POST_APPLY_STATUSES: ReadonlySet<string> = new Set([
  "applied",
  "viewed",
  "interview",
  "take_home",
  "offer",
]);

/** Statuses that mean the employer engaged beyond a passive view. */
export const MC_INTERVIEW_STATUSES: ReadonlySet<string> = new Set(["interview", "take_home"]);

export interface McStatRow {
  status: string | null;
  applied_at?: string | null;
}

export interface McPipelineStats {
  total: number;
  saved: number;
  /** Every card that has been applied to, including ones that later progressed or were rejected. */
  applied: number;
  /** Cards currently in interview / take-home. */
  interviewing: number;
  /** Cards that reached interview, take-home or offer at some point we can infer. */
  responded: number;
  offer: number;
  rejected: number;
  /** responded / applied as a whole-number percent, or null when nothing was applied to yet. */
  responseRate: number | null;
}

export function isAppliedRow(row: McStatRow): boolean {
  return Boolean(row.applied_at) || MC_POST_APPLY_STATUSES.has(row.status ?? "");
}

export function computePipelineStats(rows: readonly McStatRow[]): McPipelineStats {
  let saved = 0;
  let applied = 0;
  let interviewing = 0;
  let offer = 0;
  let rejected = 0;

  for (const row of rows) {
    const status = row.status ?? "";
    if (status === "saved") saved++;
    if (MC_INTERVIEW_STATUSES.has(status)) interviewing++;
    if (status === "offer") offer++;
    if (status === "rejected") rejected++;
    if (isAppliedRow(row)) applied++;
  }

  const responded = interviewing + offer;
  // An offer or interview implies an application even if applied_at was never
  // stamped, so `applied` already includes them and the rate can't exceed 100%.
  const responseRate = applied > 0 ? Math.round((responded / applied) * 100) : null;

  return {
    total: rows.length,
    saved,
    applied,
    interviewing,
    responded,
    offer,
    rejected,
    responseRate,
  };
}

/** Group rows by session_id and compute stats for each requested session. */
export function computeStatsBySession<T extends McStatRow & { session_id: string }>(
  sessionIds: readonly string[],
  rows: readonly T[],
): Record<string, McPipelineStats> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const list = grouped.get(row.session_id);
    if (list) list.push(row);
    else grouped.set(row.session_id, [row]);
  }
  const out: Record<string, McPipelineStats> = {};
  for (const id of sessionIds) out[id] = computePipelineStats(grouped.get(id) ?? []);
  return out;
}

/** Make a string safe to use as a downloaded file name. */
export function toSafeFileName(name: string, fallback = "resume"): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 120)
    .trim();
  return cleaned || fallback;
}
