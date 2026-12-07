/**
 * Pure helpers for My Collection pipeline metrics.
 *
 * A tracked job's `status` is its *current* column on the board, so counting
 * `status === "applied"` undercounts applications: a card that moved on to
 * Interview or Offer was still applied to. These helpers count each card at
 * every stage it has reached, which keeps the funnel monotonic
 * (on board >= applied >= interviews >= offers) and the response rate <= 100%.
 */

export type TrackedStatus =
  | "discovered"
  | "saved"
  | "applied"
  | "viewed"
  | "interview"
  | "take_home"
  | "offer"
  | "hold"
  | "rejected"
  | "withdrawn";

/** Statuses that imply the candidate has already submitted an application. */
export const POST_APPLY_STATUSES: ReadonlySet<string> = new Set([
  "applied",
  "viewed",
  "interview",
  "take_home",
  "offer",
  "rejected",
  "withdrawn",
]);

/** Statuses that imply the employer engaged beyond the application (interview stage or later). */
export const INTERVIEW_STAGE_STATUSES: ReadonlySet<string> = new Set(["interview", "take_home", "offer"]);

export interface TrackedJobLike {
  status: string;
  applied_at?: string | null;
  company?: string | null;
}

export interface PipelineStats {
  total: number;
  saved: number;
  applied: number;
  interviews: number;
  offers: number;
  rejected: number;
  /** Interviews / applied, as a whole percentage, or null when nothing was applied to. */
  responseRate: number | null;
  byStatus: Record<string, number>;
  topCompanies: { company: string; count: number }[];
}

export function hasApplied(job: TrackedJobLike): boolean {
  return POST_APPLY_STATUSES.has(job.status) || Boolean(job.applied_at);
}

export function reachedInterview(job: TrackedJobLike): boolean {
  return INTERVIEW_STAGE_STATUSES.has(job.status);
}

/**
 * Whether moving a card to `status` should stamp `applied_at` now.
 * Any post-apply column implies an application exists, so jumping straight
 * from Saved to Interview still records when the user applied.
 */
export function shouldStampAppliedAt(status: string, currentAppliedAt: string | null | undefined): boolean {
  return !currentAppliedAt && POST_APPLY_STATUSES.has(status);
}

export function computePipelineStats(jobs: TrackedJobLike[], topN = 5): PipelineStats {
  const byStatus: Record<string, number> = {};
  const companyCounts = new Map<string, { company: string; count: number }>();
  let applied = 0;
  let interviews = 0;

  for (const job of jobs) {
    byStatus[job.status] = (byStatus[job.status] ?? 0) + 1;
    // Interview implies applied even if the row predates applied_at stamping.
    if (hasApplied(job) || reachedInterview(job)) applied++;
    if (reachedInterview(job)) interviews++;

    const name = (job.company ?? "").trim();
    if (name) {
      const key = name.toLowerCase();
      const entry = companyCounts.get(key);
      if (entry) entry.count++;
      else companyCounts.set(key, { company: name, count: 1 });
    }
  }

  const topCompanies = [...companyCounts.values()]
    .sort((a, b) => b.count - a.count || a.company.localeCompare(b.company))
    .slice(0, topN);

  return {
    total: jobs.length,
    saved: byStatus.saved ?? 0,
    applied,
    interviews,
    offers: byStatus.offer ?? 0,
    rejected: byStatus.rejected ?? 0,
    responseRate: applied > 0 ? Math.round((interviews / applied) * 100) : null,
    byStatus,
    topCompanies,
  };
}

/** Groups rows by session_id and computes stats for each requested session (empty sessions get zeros). */
export function computeStatsBySession<T extends TrackedJobLike & { session_id: string }>(
  rows: T[],
  sessionIds: string[],
): Record<string, PipelineStats> {
  const grouped = new Map<string, T[]>();
  for (const id of sessionIds) grouped.set(id, []);
  for (const row of rows) grouped.get(row.session_id)?.push(row);
  const out: Record<string, PipelineStats> = {};
  for (const [id, list] of grouped) out[id] = computePipelineStats(list);
  return out;
}

/** Case-insensitive match of a board card against a free-text filter. */
export function matchesJobQuery(
  job: { job_title?: string | null; company?: string | null; location?: string | null; notes?: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [job.job_title, job.company, job.location, job.notes].some((v) => (v ?? "").toLowerCase().includes(q));
}
