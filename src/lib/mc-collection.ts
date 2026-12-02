/**
 * Shared, pure helpers for the My Collection feature (sessions, board,
 * stats). Kept framework-free so they can be unit tested directly.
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
const INTERVIEW_STATUSES = new Set<string>(["interview", "take_home"]);

export interface StatsRow {
  status: string;
  applied_at?: string | null;
}

export interface CollectionStats {
  /** Every live card on the board. */
  total: number;
  saved: number;
  /**
   * Cards that have been applied to at any point, not just the ones that
   * are still sitting in the "Applied" column. A card that moved on to
   * Interview or Offer still counts as an application.
   */
  applied: number;
  /** Cards currently in an interview stage (interview or take-home). */
  interviews: number;
  offers: number;
  rejected: number;
  /**
   * Percentage of applications that progressed to an interview or offer.
   * null when nothing has been applied to yet. Always within 0..100.
   */
  responseRate: number | null;
}

export function computeCollectionStats(rows: StatsRow[]): CollectionStats {
  let saved = 0;
  let applied = 0;
  let interviews = 0;
  let offers = 0;
  let rejected = 0;
  let responded = 0;

  for (const row of rows) {
    const status = row.status;
    const hasApplied = Boolean(row.applied_at) || POST_APPLY_STATUSES.has(status);
    if (status === "saved") saved++;
    if (INTERVIEW_STATUSES.has(status)) interviews++;
    if (status === "offer") offers++;
    if (status === "rejected") rejected++;
    if (hasApplied) {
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

/**
 * Returns a safe, absolute http(s) URL for use in an `href`, or null.
 *
 * Apply URLs come from user input and from AI output, so they must never be
 * rendered verbatim: a `javascript:` or `data:` URL in an anchor is an XSS
 * vector. Bare domains like "jobs.example.com/123" are upgraded to https.
 */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  let candidate = trimmed;
  if (!hasScheme) {
    if (trimmed.startsWith("//")) candidate = `https:${trimmed}`;
    // Only upgrade things that look like a host (contain a dot, no spaces).
    else if (/^[^\s/]+\.[^\s/]+/.test(trimmed)) candidate = `https://${trimmed}`;
    else return null;
  }

  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Splits a comma/newline separated list, trimming and de-duplicating (case-insensitive). */
export function parseList(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/[,\n]/)) {
    const value = part.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

export interface SearchableJob {
  job_title: string;
  company: string;
  location?: string | null;
  notes?: string | null;
}

/** Case-insensitive match of every whitespace-separated term against title/company/location/notes. */
export function matchesJobQuery(job: SearchableJob, query: string): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = [job.job_title, job.company, job.location ?? "", job.notes ?? ""].join(" ").toLowerCase();
  return terms.every((t) => haystack.includes(t));
}

/** Stable identity for a job within a session, used to avoid duplicate cards. */
export function jobKey(company: string, title: string): string {
  return `${company.trim().toLowerCase()}::${title.trim().toLowerCase()}`;
}
