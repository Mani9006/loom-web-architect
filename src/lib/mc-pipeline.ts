/**
 * Shared pipeline math for My Collection sessions.
 *
 * A tracked job moves through statuses on the Board. Earlier versions counted
 * "applied" as only the cards currently sitting in the Applied column, so a
 * card that progressed to Interview/Offer/Rejected silently stopped counting
 * as an application — which made the response rate exceed 100% and the
 * session cards under-report progress. Everything here treats "applied" as
 * "has been applied to at some point".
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
export const POST_APPLICATION_STATUSES: ReadonlySet<string> = new Set([
  "applied",
  "viewed",
  "interview",
  "take_home",
  "offer",
]);

export const INTERVIEW_STATUSES: ReadonlySet<string> = new Set(["interview", "take_home", "offer"]);

export const VALID_SESSION_TABS = ["discover", "resumes", "board", "inbox", "stats"] as const;
export type SessionTab = (typeof VALID_SESSION_TABS)[number];

export function normalizeSessionTab(value: string | null | undefined): SessionTab {
  return (VALID_SESSION_TABS as readonly string[]).includes(value ?? "")
    ? (value as SessionTab)
    : "discover";
}

export interface PipelineRow {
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
  /** % of applications that reached interview or later; null when nothing applied. */
  responseRate: number | null;
  byStatus: Record<string, number>;
}

/** True when the card represents a submitted application. */
export function hasApplied(row: PipelineRow): boolean {
  if (POST_APPLICATION_STATUSES.has(row.status)) return true;
  // Rejected / withdrawn / hold cards only count when we know they were applied to.
  return !!row.applied_at;
}

export function computePipelineStats(rows: PipelineRow[]): PipelineStats {
  const byStatus: Record<string, number> = {};
  let applied = 0;
  let interviews = 0;
  for (const r of rows) {
    byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    if (hasApplied(r)) applied += 1;
    if (INTERVIEW_STATUSES.has(r.status)) interviews += 1;
  }
  return {
    total: rows.length,
    saved: (byStatus.saved ?? 0) + (byStatus.discovered ?? 0),
    applied,
    interviews,
    offers: byStatus.offer ?? 0,
    rejected: byStatus.rejected ?? 0,
    responseRate: applied > 0 ? Math.min(100, Math.round((interviews / applied) * 100)) : null,
    byStatus,
  };
}

/** Top companies by number of cards, most first (ties broken alphabetically). */
export function topCompanies(rows: PipelineRow[], limit = 5): { company: string; count: number }[] {
  const counts = new Map<string, { company: string; count: number }>();
  for (const r of rows) {
    const name = (r.company ?? "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const cur = counts.get(key);
    if (cur) cur.count += 1;
    else counts.set(key, { company: name, count: 1 });
  }
  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.company.localeCompare(b.company))
    .slice(0, limit);
}

/** Case-insensitive match of a board card against a free-text query. */
export function matchesJobQuery(
  job: { job_title?: string | null; company?: string | null; location?: string | null; notes?: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [job.job_title, job.company, job.location, job.notes].some((f) => (f ?? "").toLowerCase().includes(q));
}

/** Identity key used to detect the same posting being saved twice in a session. */
export function jobIdentityKey(company: string | null | undefined, title: string | null | undefined): string {
  const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return `${norm(company)}::${norm(title)}`;
}
