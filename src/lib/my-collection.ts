/**
 * Shared, pure helpers for the My Collection feature (sessions, board,
 * stats). Kept framework-free so they can be unit tested directly.
 */

export const ACTIVE_SESSION_LIMIT = 5;

export const SESSION_TABS = ["discover", "resumes", "board", "inbox", "stats"] as const;
export type SessionTab = (typeof SESSION_TABS)[number];

export function isSessionTab(value: unknown): value is SessionTab {
  return typeof value === "string" && (SESSION_TABS as readonly string[]).includes(value);
}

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

/** Statuses that can only be reached after an application was sent. */
const POST_APPLY_STATUSES = new Set<string>(["applied", "viewed", "interview", "take_home", "offer"]);
const INTERVIEW_STATUSES = new Set<string>(["interview", "take_home"]);

export interface PipelineRow {
  status: string;
  applied_at?: string | null;
}

export interface PipelineStats {
  total: number;
  saved: number;
  /** Every card that has been applied to, including ones that moved further down the pipeline. */
  applied: number;
  /** Cards currently in an interview stage (interview + take-home). */
  interviewing: number;
  offers: number;
  rejected: number;
  /** Applied cards that got any employer response (interview, offer). Null when nothing was applied. */
  responseRate: number | null;
  byStatus: Record<string, number>;
}

/**
 * Compute funnel stats for a set of tracked jobs.
 *
 * "Applied" counts every card that has ever been applied to, not just cards
 * currently sitting in the Applied column. Otherwise moving a card to
 * Interview would make the applied count drop and the response rate could
 * exceed 100%.
 */
export function computePipelineStats(rows: PipelineRow[]): PipelineStats {
  const byStatus: Record<string, number> = {};
  let applied = 0;
  let interviewing = 0;
  let offers = 0;
  let responded = 0;

  for (const row of rows) {
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
    const wasApplied = POST_APPLY_STATUSES.has(row.status) || !!row.applied_at;
    if (wasApplied) applied += 1;
    if (INTERVIEW_STATUSES.has(row.status)) interviewing += 1;
    if (row.status === "offer") offers += 1;
    if (INTERVIEW_STATUSES.has(row.status) || row.status === "offer") responded += 1;
  }

  return {
    total: rows.length,
    saved: byStatus.saved ?? 0,
    applied,
    interviewing,
    offers,
    rejected: byStatus.rejected ?? 0,
    responseRate: applied > 0 ? Math.min(100, Math.round((responded / applied) * 100)) : null,
    byStatus,
  };
}

/**
 * Parse a comma- or newline-separated list typed by the user. Trims entries,
 * drops blanks, and removes case-insensitive duplicates (first spelling wins).
 */
export function parseListInput(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[,\n;]/)) {
    const item = raw.trim().replace(/\s+/g, " ");
    if (!item) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** Parse a compensation target. Accepts "120000", "$120,000", "120k". Returns null when invalid. */
export function parseCompTarget(text: string): number | null {
  const cleaned = text.trim().toLowerCase().replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const match = /^(\d+(?:\.\d+)?)(k)?$/.exec(cleaned);
  if (!match) return null;
  const value = Number(match[1]) * (match[2] ? 1000 : 1);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

/** Normalized identity for a job card, used to detect duplicates on a board. */
export function jobKey(company: string | null | undefined, title: string | null | undefined): string {
  const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return `${norm(company)}::${norm(title)}`;
}

/** Case-insensitive match of a board card against a free-text query. */
export function matchesJobQuery(
  job: { job_title?: string | null; company?: string | null; location?: string | null; notes?: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [job.job_title, job.company, job.location, job.notes].some((field) =>
    (field ?? "").toLowerCase().includes(q),
  );
}

/**
 * Normalize a user- or AI-supplied application link into a safe http(s) URL.
 * Bare domains get https:// prepended; anything else (javascript:, data:,
 * mailto:, garbage) returns null so it is never rendered as a clickable href.
 */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed.replace(/^\/+/, "")}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".") && url.hostname !== "localhost") return null;
    return url.toString();
  } catch {
    return null;
  }
}
