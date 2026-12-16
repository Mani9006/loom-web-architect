/**
 * Pipeline math for My Collection sessions.
 *
 * A tracked job only ever has ONE current status, so a naive
 * `status === "applied"` count drops every card that has since moved on to
 * Viewed / Interview / Offer / Rejected. That under-counts applications and
 * makes the response rate exceed 100%. These helpers count a card as
 * "applied" once it has reached any post-application stage (or has an
 * applied_at timestamp), which matches how users read the numbers.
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

export interface PipelineRow {
  status: string | null;
  applied_at?: string | null;
}

export interface PipelineSummary {
  total: number;
  saved: number;
  applied: number;
  interviews: number;
  offers: number;
  rejected: number;
  /** % of applications that reached interview or offer; null when nothing applied. */
  responseRate: number | null;
}

/** Statuses that can only be reached after applying. */
const POST_APPLY_STATUSES = new Set(["applied", "viewed", "interview", "take_home", "offer"]);
const INTERVIEW_STATUSES = new Set(["interview", "take_home"]);

export function hasApplied(row: PipelineRow): boolean {
  if (row.applied_at) return true;
  return !!row.status && POST_APPLY_STATUSES.has(row.status);
}

export function summarizePipeline(rows: PipelineRow[]): PipelineSummary {
  let saved = 0;
  let applied = 0;
  let interviews = 0;
  let offers = 0;
  let rejected = 0;
  let responded = 0;

  for (const row of rows) {
    const status = row.status ?? "";
    if (status === "saved") saved++;
    if (status === "rejected") rejected++;
    if (INTERVIEW_STATUSES.has(status)) interviews++;
    if (status === "offer") offers++;
    if (hasApplied(row)) {
      applied++;
      if (INTERVIEW_STATUSES.has(status) || status === "offer") responded++;
    }
  }

  return {
    total: rows.length,
    saved,
    applied,
    interviews,
    offers,
    rejected,
    responseRate: applied > 0 ? Math.round((responded / applied) * 100) : null,
  };
}

/** Stable de-dup key for a job inside one session. */
export function jobKey(company: string | null | undefined, title: string | null | undefined): string {
  const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return `${norm(company)}::${norm(title)}`;
}

/** Case-insensitive match of a board card against a free-text filter. */
export function matchesJobFilter(
  job: { job_title?: string | null; company?: string | null; location?: string | null; notes?: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [job.job_title, job.company, job.location, job.notes].some((v) => (v ?? "").toLowerCase().includes(q));
}
