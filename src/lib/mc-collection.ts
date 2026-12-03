/**
 * Pure helpers shared by the My Collection feature (sessions, board,
 * discover, stats). Kept framework-free so they can be unit tested.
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

export const TRACKED_STATUSES: readonly TrackedStatus[] = [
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

/** Statuses that can only be reached after an application was submitted. */
const POST_APPLY_STATUSES = new Set<string>(["applied", "viewed", "interview", "take_home", "offer"]);
/** Statuses that mean the employer engaged beyond an automated receipt. */
const INTERVIEW_STATUSES = new Set<string>(["interview", "take_home", "offer"]);

export interface FunnelRow {
  status: string;
  applied_at?: string | null;
}

export interface SessionFunnel {
  total: number;
  saved: number;
  /** Every card that has been applied to, including ones that later moved on. */
  applied: number;
  /** Cards that reached interview / take-home / offer. */
  interviews: number;
  offers: number;
  rejected: number;
  /** Percent of applications that reached an interview or better, or null when nothing was applied to. */
  responseRate: number | null;
}

/**
 * Counts a session's pipeline as a funnel. A card that moved from Applied to
 * Interview (or to Rejected after applying) still counts as an application,
 * which keeps the response rate between 0 and 100%.
 */
export function computeSessionFunnel(rows: FunnelRow[]): SessionFunnel {
  let saved = 0;
  let applied = 0;
  let interviews = 0;
  let offers = 0;
  let rejected = 0;
  for (const row of rows) {
    const status = row.status;
    if (status === "saved") saved++;
    if (status === "offer") offers++;
    if (status === "rejected") rejected++;
    if (INTERVIEW_STATUSES.has(status)) interviews++;
    if (POST_APPLY_STATUSES.has(status) || row.applied_at) applied++;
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
 * Returns a safe http(s) URL for use in an `href`, or null. Blocks
 * `javascript:`/`data:` and other schemes (AI-scraped job results and
 * user-entered URLs both land in anchors). Bare domains get `https://`.
 */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  let candidate = trimmed;
  if (!hasScheme) {
    if (trimmed.startsWith("//")) candidate = `https:${trimmed}`;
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

/** Stable key used to detect the same job across Discover results and Board cards. */
export function jobKey(company: string, title: string): string {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  return `${norm(company)}::${norm(title)}`;
}

/** Coerces an AI-provided fit score ("3", 2.6, "strong") into 1-3 or undefined. */
export function parseFitScore(raw: unknown): number | undefined {
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw.trim()) : NaN;
  if (!Number.isFinite(n)) return undefined;
  const rounded = Math.round(n);
  if (rounded < 1) return 1;
  if (rounded > 3) return 3;
  return rounded;
}

/** Sorts by fit score (strongest first), keeping the AI's order for ties and unscored jobs last. */
export function sortByFit<T extends { fit_score?: number }>(jobs: T[]): T[] {
  return jobs
    .map((job, index) => ({ job, index }))
    .sort((a, b) => {
      const fa = a.job.fit_score ?? 0;
      const fb = b.job.fit_score ?? 0;
      return fb - fa || a.index - b.index;
    })
    .map(({ job }) => job);
}

/** Drops duplicate jobs (same company + title), keeping the first occurrence. */
export function dedupeJobs<T extends { company: string; title: string }>(jobs: T[]): T[] {
  const seen = new Set<string>();
  return jobs.filter((job) => {
    const key = jobKey(job.company, job.title);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Splits a comma-separated input into trimmed, de-duplicated (case-insensitive) values. */
export function parseCommaList(text: string): string[] {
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

/** Parses a compensation input ("120,000", "$150k") into a positive whole number, or null. */
export function parseCompTarget(text: string): number | null {
  const cleaned = text.trim().toLowerCase().replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const match = cleaned.match(/^(\d+(?:\.\d+)?)(k)?$/);
  if (!match) return null;
  const value = Number(match[1]) * (match[2] ? 1000 : 1);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value);
}

/** Matches a board card against a free-text query (title, company, location, notes). */
export function matchesJobQuery(
  job: { job_title: string; company: string; location?: string | null; notes?: string | null },
  query: string,
): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = [job.job_title, job.company, job.location ?? "", job.notes ?? ""].join(" ").toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

/** Makes a string safe to use as a download filename on all major OSes. */
export function safeFileName(name: string, fallback = "resume"): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 120)
    .trim();
  return cleaned || fallback;
}

/**
 * When an AI rewrite replaces a markdown line, keep the original line's
 * indentation and list/heading marker if the suggestion dropped it, so a
 * bullet doesn't silently turn into a paragraph.
 */
export function preserveLinePrefix(originalLine: string, replacement: string): string {
  const prefix = originalLine.match(/^(\s*(?:[-*+]\s+|\d+[.)]\s+|#{1,6}\s+)?)/)?.[1] ?? "";
  const text = replacement.trim();
  if (!prefix.trim()) return prefix + text;
  if (/^(?:[-*+]\s+|\d+[.)]\s+|#{1,6}\s+)/.test(text)) return prefix.match(/^\s*/)![0] + text;
  return prefix + text;
}
