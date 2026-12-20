/**
 * Pure helpers shared by the My Collection feature (sessions, board, stats,
 * discover). Kept free of React/Supabase so they can be unit-tested.
 */

export const SESSION_TABS = ["discover", "resumes", "board", "inbox", "stats"] as const;
export type SessionTab = (typeof SESSION_TABS)[number];

export function isSessionTab(value: unknown): value is SessionTab {
  return typeof value === "string" && (SESSION_TABS as readonly string[]).includes(value);
}

/** Max simultaneously active sessions per user. */
export const MAX_ACTIVE_SESSIONS = 5;

/** Placeholder rendered when a number isn't available yet. */
export const EMPTY_VALUE = "—";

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

/**
 * Statuses that can only be reached after the user has applied. A card that
 * moves from Applied → Interview is still an application, so funnel counts
 * must include every later stage, not just the "applied" column.
 */
export const POST_APPLY_STATUSES: ReadonlySet<string> = new Set([
  "applied",
  "viewed",
  "interview",
  "take_home",
  "offer",
]);

/** Statuses that mean the employer engaged (interview loop or beyond). */
export const INTERVIEW_STAGE_STATUSES: ReadonlySet<string> = new Set(["interview", "take_home", "offer"]);

export interface FunnelRow {
  status: string;
  applied_at?: string | null;
}

export interface Funnel {
  total: number;
  saved: number;
  applied: number;
  interviews: number;
  offers: number;
  rejected: number;
  /** Interviews-or-better as a % of applications, or null with no applications. */
  responseRate: number | null;
}

/**
 * Computes funnel counts for a set of tracked jobs. A job counts as "applied"
 * when it has an applied_at timestamp or sits in any post-apply column, so
 * rejected/withdrawn applications still count toward the applied total and
 * the response rate can never exceed 100%.
 */
export function computeFunnel(rows: readonly FunnelRow[]): Funnel {
  let saved = 0;
  let applied = 0;
  let interviews = 0;
  let offers = 0;
  let rejected = 0;
  for (const r of rows) {
    const reachedInterview = INTERVIEW_STAGE_STATUSES.has(r.status);
    if (r.status === "saved") saved++;
    if (r.applied_at || POST_APPLY_STATUSES.has(r.status)) applied++;
    if (reachedInterview) interviews++;
    if (r.status === "offer") offers++;
    if (r.status === "rejected") rejected++;
  }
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

/**
 * Returns a safe, absolute http(s) URL for use in an href, or null when the
 * input can't be made safe. Bare domains ("stripe.com/jobs/1") get https://
 * so they don't resolve as a relative link inside the app; javascript:,
 * data: and other schemes are rejected because these URLs come from user
 * input and AI/web-scraped results.
 */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed.replace(/^\/+/, "")}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname || !url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Case/whitespace-insensitive identity for a company + title pair. */
export function jobKey(company: string, title: string): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  return `${norm(company)}::${norm(title)}`;
}

/** Splits a comma/newline separated list, trimming and de-duplicating (case-insensitive). */
export function splitList(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/[,\n]/)) {
    const v = part.trim();
    if (!v) continue;
    const k = v.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return out;
}

/** Parses a compensation input; returns null for blank, non-numeric or non-positive values. */
export function parseCompTarget(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n);
}

/** Makes a string safe to use as a download filename. */
export function safeFilename(name: string, fallback = "resume"): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  return cleaned || fallback;
}
