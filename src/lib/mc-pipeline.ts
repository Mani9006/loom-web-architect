/**
 * Shared pipeline math for My Collection sessions.
 *
 * A tracked job moves through statuses on the board. Counting "applied" as
 * only the cards currently sitting in the Applied column under-reports
 * progress: once a card moves to Interview or Offer it was obviously applied
 * to. These helpers count each stage as "reached at least this far" so the
 * session cards, the Stats tab and the response rate stay consistent.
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

export const TRACKED_STATUSES: TrackedStatus[] = [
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
];

export const STATUS_LABELS: Record<TrackedStatus, string> = {
  discovered: "Discovered",
  saved: "Saved",
  applied: "Applied",
  viewed: "Viewed",
  interview: "Interview",
  take_home: "Take-home",
  offer: "Offer",
  hold: "Hold",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

/** Statuses that only make sense after an application went out. */
const POST_APPLY: ReadonlySet<string> = new Set(["applied", "viewed", "interview", "take_home", "offer"]);
/** Statuses that mean the candidate reached a conversation with the employer. */
const INTERVIEW_STAGE: ReadonlySet<string> = new Set(["interview", "take_home", "offer"]);

export interface PipelineRow {
  status: string;
  applied_at?: string | null;
}

export interface PipelineSummary {
  total: number;
  byStatus: Record<TrackedStatus, number>;
  /** Jobs that were applied to (current status past "applied", or applied_at set). */
  applied: number;
  /** Jobs that reached interview, take-home, or offer. */
  interviews: number;
  offers: number;
  rejected: number;
  /** interviews / applied as a whole percent, or null when nothing was applied to yet. */
  responseRate: number | null;
}

export function wasApplied(row: PipelineRow): boolean {
  return POST_APPLY.has(row.status) || !!row.applied_at;
}

export function summarizePipeline(rows: PipelineRow[]): PipelineSummary {
  const byStatus = Object.fromEntries(TRACKED_STATUSES.map((s) => [s, 0])) as Record<TrackedStatus, number>;
  let applied = 0;
  let interviews = 0;
  for (const row of rows) {
    if (row.status in byStatus) byStatus[row.status as TrackedStatus] += 1;
    // An interview implies an application even if applied_at was never set
    // (e.g. a card dragged straight from Saved to Interview).
    if (wasApplied(row) || INTERVIEW_STAGE.has(row.status)) applied += 1;
    if (INTERVIEW_STAGE.has(row.status)) interviews += 1;
  }
  return {
    total: rows.length,
    byStatus,
    applied,
    interviews,
    offers: byStatus.offer,
    rejected: byStatus.rejected,
    responseRate: applied > 0 ? Math.round((interviews / applied) * 100) : null,
  };
}

export interface JobSearchFields {
  job_title?: string | null;
  company?: string | null;
  location?: string | null;
  notes?: string | null;
}

/** Case-insensitive match of every whitespace-separated term against a job's visible fields. */
export function matchesJobQuery(job: JobSearchFields, query: string): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = [job.job_title, job.company, job.location, job.notes]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return terms.every((t) => haystack.includes(t));
}

/** Only allow http(s) links in hrefs built from user- or scraper-supplied URLs. */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}
