/**
 * Shared helpers for the My Collection feature (sessions, board, stats).
 *
 * Kept framework-free so the pipeline math can be unit tested and reused by
 * both the sessions overview cards and the per-session Stats tab.
 */

export const TRACKED_STATUSES = [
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

export type TrackedStatus = (typeof TRACKED_STATUSES)[number];

/** Statuses that can only be reached after an application went out. */
export const POST_APPLY_STATUSES: ReadonlySet<string> = new Set([
  "applied",
  "viewed",
  "interview",
  "take_home",
  "offer",
  "rejected",
]);

export const INTERVIEW_STATUSES: ReadonlySet<string> = new Set(["interview", "take_home"]);

export const SESSION_TABS = ["discover", "resumes", "board", "inbox", "stats"] as const;
export type SessionTab = (typeof SESSION_TABS)[number];

export function isSessionTab(value: string | null | undefined): value is SessionTab {
  return !!value && (SESSION_TABS as readonly string[]).includes(value);
}

export interface PipelineRow {
  status: string;
  applied_at?: string | null;
}

export interface PipelineStats {
  /** Every live card on the board. */
  total: number;
  saved: number;
  /**
   * Cards that were actually applied to: anything currently in a
   * post-application stage, or anything with an applied_at timestamp
   * (e.g. later withdrawn or put on hold). Cards that progressed to
   * interview/offer still count as applied, so the funnel never shrinks
   * as the search advances.
   */
  applied: number;
  /** Cards currently at the interview / take-home stage. */
  interviewing: number;
  offers: number;
  rejected: number;
  /**
   * Applications that got a positive response (interview, take-home or
   * offer). Rejections are not counted as a "response" here, so the
   * response rate reflects traction, not noise.
   */
  positiveResponses: number;
  /** positiveResponses / applied, as a whole percent, or null if nothing applied. */
  responseRate: number | null;
  byStatus: Record<TrackedStatus, number>;
}

export function computePipelineStats(rows: readonly PipelineRow[]): PipelineStats {
  const byStatus = Object.fromEntries(TRACKED_STATUSES.map((s) => [s, 0])) as Record<TrackedStatus, number>;
  let applied = 0;
  for (const row of rows) {
    if (row.status in byStatus) byStatus[row.status as TrackedStatus] += 1;
    if (POST_APPLY_STATUSES.has(row.status) || !!row.applied_at) applied += 1;
  }
  const interviewing = byStatus.interview + byStatus.take_home;
  const positiveResponses = interviewing + byStatus.offer;
  return {
    total: rows.length,
    saved: byStatus.saved,
    applied,
    interviewing,
    offers: byStatus.offer,
    rejected: byStatus.rejected,
    positiveResponses,
    responseRate: applied > 0 ? Math.min(100, Math.round((positiveResponses / applied) * 100)) : null,
    byStatus,
  };
}

/**
 * Moving a card into any post-application stage implies it was applied to,
 * so stamp applied_at if it was never set (e.g. dragging straight from
 * "Saved" to "Interview"). Keeps the applied count and dates accurate.
 */
export function shouldStampAppliedAt(nextStatus: string, currentAppliedAt: string | null | undefined): boolean {
  return POST_APPLY_STATUSES.has(nextStatus) && !currentAppliedAt;
}

/** Splits a comma/newline separated list, trims, drops blanks and case-insensitive duplicates. */
export function parseList(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[,\n]/)) {
    const item = raw.trim();
    if (!item) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** Parses an optional positive comp target; returns null for blank/invalid input. */
export function parseCompTarget(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** Case-insensitive match of a board card against a free-text query. */
export function matchesJobQuery(
  job: { job_title?: string | null; company?: string | null; location?: string | null; notes?: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [job.job_title, job.company, job.location, job.notes].some((v) => (v ?? "").toLowerCase().includes(q));
}

/** Maximum number of concurrently active My Collection sessions per user. */
export const ACTIVE_SESSION_LIMIT = 5;
