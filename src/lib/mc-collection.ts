/**
 * Shared helpers for the My Collection feature (session cards, Board, Stats,
 * Discover). Kept framework-free so they can be unit-tested directly.
 */

/**
 * Returns the URL only if it is an absolute http(s) URL, otherwise null.
 *
 * Apply links come from user input and from AI output, so they must never be
 * rendered into an href unchecked: a `javascript:` or `data:` URL in an
 * anchor runs script in the app's origin when clicked.
 */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Normalizes a URL a person typed into a form. Bare hosts such as
 * "linkedin.com/jobs/123" get an https:// prefix; anything that still isn't
 * a valid http(s) URL returns null so the caller can show a validation error.
 * An empty input returns "" (the field is optional).
 */
export function normalizeUserUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  // "localhost:3000" style host:port inputs look like a scheme; treat a
  // "scheme" followed by digits as a port instead.
  const looksLikeHostPort = /^[^/:]+:\d+(\/|$)/.test(trimmed);
  const candidate = hasScheme && !looksLikeHostPort ? trimmed : `https://${trimmed}`;
  const safe = safeExternalUrl(candidate);
  if (!safe) return null;
  // Require a dotted host (or localhost) so "foo" doesn't become https://foo/.
  const host = new URL(safe).hostname;
  if (!host.includes(".") && host !== "localhost") return null;
  return safe;
}

/** Board statuses that mean the application has been submitted. */
const POST_APPLY_STATUSES = new Set(["applied", "viewed", "interview", "take_home", "offer"]);
/** Board statuses that mean the candidate reached an interview stage. */
const INTERVIEW_STATUSES = new Set(["interview", "take_home", "offer"]);

/** True when moving a card to this status implies it was applied to. */
export function impliesApplied(status: string): boolean {
  return POST_APPLY_STATUSES.has(status);
}

export interface FunnelRow {
  status: string;
  applied_at?: string | null;
}

export interface FunnelCounts {
  /** Every live card on the board. */
  total: number;
  /** Cards still in the Saved column. */
  saved: number;
  /** Cards that were applied to, wherever they are now. */
  applied: number;
  /** Cards that reached an interview or take-home (or an offer). */
  interviews: number;
  offers: number;
  rejected: number;
  /** interviews / applied as a whole percentage, or null with no applications. */
  responseRate: number | null;
}

/**
 * Cumulative funnel counts for a set of board cards.
 *
 * A card's status is where it is *now*, so counting "applied" as
 * `status === "applied"` makes the number drop every time an application
 * moves forward to Interview or Offer (and lets the response rate go past
 * 100%). Instead a card counts as applied when it sits in any post-apply
 * column, or it has an applied_at timestamp (e.g. it was later rejected).
 */
export function computeFunnel(rows: FunnelRow[]): FunnelCounts {
  let saved = 0;
  let applied = 0;
  let interviews = 0;
  let offers = 0;
  let rejected = 0;
  for (const r of rows) {
    if (r.status === "saved") saved++;
    if (r.status === "offer") offers++;
    if (r.status === "rejected") rejected++;
    if (INTERVIEW_STATUSES.has(r.status)) interviews++;
    if (POST_APPLY_STATUSES.has(r.status) || r.applied_at) applied++;
  }
  // A card can only be in an interview column after being applied to, but a
  // card dragged straight from Discovered to Interview has no applied_at.
  // POST_APPLY_STATUSES already covers that, so interviews <= applied holds.
  return {
    total: rows.length,
    saved,
    applied,
    interviews,
    offers,
    rejected,
    responseRate: applied > 0 ? Math.round((interviews / applied) * 100) : null,
  };
}

/** Case-insensitive match of a board card against a free-text query. */
export function matchesJobQuery(
  job: { job_title: string; company: string; location: string | null; notes?: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [job.job_title, job.company, job.location ?? "", job.notes ?? ""].some((field) =>
    field.toLowerCase().includes(q),
  );
}

/** Key used to de-duplicate jobs within a session (company + title). */
export function jobDedupKey(company: string, title: string): string {
  return `${company.trim().toLowerCase()}::${title.trim().toLowerCase()}`;
}
