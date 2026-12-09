/**
 * Pipeline math for My Collection sessions.
 *
 * Board cards only store their *current* status, so a job that moved from
 * "applied" to "interview" no longer counts as "applied" if you tally by
 * exact status. These helpers count each stage cumulatively (a job in
 * "offer" has also been applied to and interviewed), which keeps the
 * funnel monotonic and the interview rate between 0% and 100%.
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

/** Statuses that imply an application was submitted. */
export const APPLIED_OR_LATER: ReadonlySet<string> = new Set([
  "applied",
  "viewed",
  "interview",
  "take_home",
  "offer",
  "hold",
  "rejected",
  "withdrawn",
]);

/** Statuses that imply the employer engaged (interview loop or beyond). */
export const INTERVIEW_OR_LATER: ReadonlySet<string> = new Set(["interview", "take_home", "offer"]);

/** Still-open applications awaiting a decision. */
export const ACTIVE_PIPELINE: ReadonlySet<string> = new Set(["applied", "viewed", "interview", "take_home", "hold"]);

export interface McFunnelRow {
  status: string;
  applied_at?: string | null;
  company?: string | null;
}

export interface McFunnel {
  total: number;
  saved: number;
  applied: number;
  interviews: number;
  offers: number;
  rejected: number;
  active: number;
  byStatus: Record<McTrackedStatus, number>;
  /** interviews / applied, rounded percent; null when nothing applied yet. */
  interviewRate: number | null;
  /** Applications submitted in the last 7 days (by applied_at). */
  appliedLast7Days: number;
}

export function computeFunnel(rows: McFunnelRow[], now: Date = new Date()): McFunnel {
  const byStatus = Object.fromEntries(MC_TRACKED_STATUSES.map((s) => [s, 0])) as Record<McTrackedStatus, number>;
  let applied = 0;
  let interviews = 0;
  let active = 0;
  let appliedLast7Days = 0;
  const weekAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;

  for (const row of rows) {
    if (row.status in byStatus) byStatus[row.status as McTrackedStatus] += 1;
    if (APPLIED_OR_LATER.has(row.status)) applied += 1;
    if (INTERVIEW_OR_LATER.has(row.status)) interviews += 1;
    if (ACTIVE_PIPELINE.has(row.status)) active += 1;
    if (row.applied_at) {
      const t = Date.parse(row.applied_at);
      if (Number.isFinite(t) && t >= weekAgo && t <= now.getTime()) appliedLast7Days += 1;
    }
  }

  return {
    total: rows.length,
    saved: byStatus.saved,
    applied,
    interviews,
    offers: byStatus.offer,
    rejected: byStatus.rejected,
    active,
    byStatus,
    interviewRate: applied > 0 ? Math.round((interviews / applied) * 100) : null,
    appliedLast7Days,
  };
}

/** Top companies by number of tracked jobs, case-insensitive, ties broken alphabetically. */
export function topCompanies(rows: McFunnelRow[], limit = 5): { company: string; count: number }[] {
  const counts = new Map<string, { company: string; count: number }>();
  for (const row of rows) {
    const name = (row.company ?? "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const cur = counts.get(key);
    if (cur) cur.count += 1;
    else counts.set(key, { company: name, count: 1 });
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.company.localeCompare(b.company))
    .slice(0, limit);
}

/**
 * When a card jumps straight past "applied" (e.g. Saved → Interview), the
 * application clearly happened, so stamp applied_at if it's missing.
 */
export function shouldStampAppliedAt(nextStatus: string, currentAppliedAt: string | null | undefined): boolean {
  return !currentAppliedAt && APPLIED_OR_LATER.has(nextStatus) && nextStatus !== "withdrawn";
}
