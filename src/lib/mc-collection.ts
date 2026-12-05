/**
 * Shared helpers for the My Collection feature (sessions, board, stats).
 *
 * Kept framework-free so the pipeline math and URL handling can be unit
 * tested and reused across the collection list, the Board and Stats tabs.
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

/** Statuses that can only be reached after an application was submitted. */
const POST_APPLY_STATUSES = new Set<string>(["applied", "viewed", "interview", "take_home", "offer"]);
/** Statuses that mean the candidate reached the interview loop. */
const INTERVIEW_STATUSES = new Set<string>(["interview", "take_home", "offer"]);

export interface PipelineRow {
  status: string;
  applied_at?: string | null;
}

export interface PipelineStats {
  /** Every live card on the board. */
  total: number;
  /** Cards still being considered (not yet applied). */
  saved: number;
  /** Cards that were applied to at any point, including ones that moved on. */
  applied: number;
  /** Cards that reached an interview, take-home or offer. */
  interviews: number;
  offers: number;
  rejected: number;
  /** interviews / applied as a whole percentage, or null with no applications. */
  interviewRate: number | null;
}

/**
 * Funnel-style stats. A card that moved Applied → Interview → Offer still
 * counts as applied, so rates can never exceed 100%.
 */
export function computePipelineStats(rows: PipelineRow[]): PipelineStats {
  let saved = 0;
  let applied = 0;
  let interviews = 0;
  let offers = 0;
  let rejected = 0;
  for (const r of rows) {
    const reachedApply = POST_APPLY_STATUSES.has(r.status) || !!r.applied_at;
    if (reachedApply) applied++;
    if (INTERVIEW_STATUSES.has(r.status)) interviews++;
    if (r.status === "offer") offers++;
    if (r.status === "rejected") rejected++;
    if ((r.status === "saved" || r.status === "discovered") && !reachedApply) saved++;
  }
  return {
    total: rows.length,
    saved,
    applied,
    interviews,
    offers,
    rejected,
    interviewRate: applied > 0 ? Math.round((interviews / applied) * 100) : null,
  };
}

/**
 * Normalises a user- or AI-supplied URL into something safe to put in an
 * href. Adds https:// to bare domains ("stripe.com/jobs/1") and rejects any
 * non-http(s) scheme (javascript:, data:, file:, ...). Returns null when the
 * input can't be turned into a safe absolute URL.
 */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value) return null;
  // Strip whitespace/control chars browsers ignore inside schemes.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\s]/.test(value)) value = value.replace(/[\u0000-\u001f\s]+/g, "");
  if (value.startsWith("//")) value = `https:${value}`;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(value);
  if (!hasScheme) {
    // Only treat it as a bare host if it looks like one (has a dot).
    if (!/^[^/?#]+\.[^/?#]+/.test(value)) return null;
    value = `https://${value}`;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname || !url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Stable de-dupe key for a job (case/whitespace-insensitive). */
export function jobKey(company: string | null | undefined, title: string | null | undefined): string {
  const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  return `${norm(company)}::${norm(title)}`;
}

/** Case-insensitive match of a board card against a free-text query. */
export function matchesJobQuery(
  job: { job_title?: string | null; company?: string | null; location?: string | null; notes?: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [job.job_title, job.company, job.location, job.notes]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return q.split(/\s+/).every((term) => haystack.includes(term));
}
