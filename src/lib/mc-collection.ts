/**
 * Pure helpers for the My Collection feature (sessions, board, stats).
 * Kept framework-free so they can be unit tested without Supabase/React.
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

/** Statuses that imply an application was submitted at some point. */
export const POST_APPLIED_STATUSES: ReadonlySet<string> = new Set([
  "applied",
  "viewed",
  "interview",
  "take_home",
  "offer",
]);

/** Statuses that imply the candidate got a response past the application. */
export const INTERVIEW_STATUSES: ReadonlySet<string> = new Set(["interview", "take_home", "offer"]);

export interface FunnelRow {
  status: string;
  applied_at?: string | null;
}

export interface SessionFunnel {
  /** Every non-deleted card on the board. */
  total: number;
  saved: number;
  /** Cards that reached the applied stage (including ones that moved further). */
  applied: number;
  /** Cards that reached an interview stage (interview, take-home, or offer). */
  interviews: number;
  offers: number;
  rejected: number;
  /** interviews / applied, as a whole percentage, or null when nothing was applied. */
  responseRate: number | null;
}

/**
 * Builds funnel stats for a session. A card that moved from Applied to
 * Interview still counts as applied, otherwise the "Applied" count drops
 * every time things go well and the response rate can exceed 100%.
 * Rejected/withdrawn/hold cards count as applied only if they have an
 * applied_at timestamp (they may have been rejected before applying).
 */
export function computeSessionFunnel(rows: readonly FunnelRow[]): SessionFunnel {
  let saved = 0;
  let applied = 0;
  let interviews = 0;
  let offers = 0;
  let rejected = 0;
  for (const r of rows) {
    if (r.status === "saved") saved++;
    if (POST_APPLIED_STATUSES.has(r.status) || (r.applied_at && r.status !== "saved" && r.status !== "discovered")) {
      applied++;
    }
    if (INTERVIEW_STATUSES.has(r.status)) interviews++;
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
 * Returns an http(s) URL safe to put in an href, or null. Job URLs come from
 * AI search results and user input, so a `javascript:` or `data:` URL must
 * never reach an anchor tag. Bare domains ("stripe.com/jobs/1") get https://.
 */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    // No scheme. Only accept things that look like a host (contain a dot, no spaces).
    if (/\s/.test(value) || !/^[^/]+\.[^/]+/.test(value)) return null;
    value = `https://${value.replace(/^\/+/, "")}`;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Stable de-dupe key for a job: same company + title is the same card. */
export function jobKey(company: string | null | undefined, title: string | null | undefined): string {
  const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return `${norm(company)}::${norm(title)}`;
}

export interface SearchableJob {
  job_title: string;
  company: string;
  location?: string | null;
  notes?: string | null;
}

/** Case-insensitive filter across title, company, location and notes. */
export function filterJobs<T extends SearchableJob>(jobs: readonly T[], query: string): T[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...jobs];
  return jobs.filter((j) => {
    const hay = [j.job_title, j.company, j.location ?? "", j.notes ?? ""].join(" ").toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

/** Splits a comma/newline separated list, trimming and de-duplicating (case-insensitive). */
export function parseList(text: string): string[] {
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

/** Parses a comp target like "120000", "120,000" or "$120k". Returns null if blank or invalid. */
export function parseCompTarget(text: string): number | null {
  const cleaned = text.trim().toLowerCase().replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const m = /^(\d+(?:\.\d+)?)(k)?$/.exec(cleaned);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] ? 1000 : 1);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n);
}

/** Reads a string[] field out of an untyped target_profile JSON blob. */
export function profileList(profile: unknown, key: string): string[] {
  if (!profile || typeof profile !== "object") return [];
  const v = (profile as Record<string, unknown>)[key];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}
