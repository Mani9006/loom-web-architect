/**
 * Shared, pure helpers for the My Collection feature (sessions, board,
 * discover, stats). Kept free of React/Supabase so they are unit-testable.
 */

/** Board statuses, in pipeline order. */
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

/** Statuses that can only be reached after an application was submitted. */
const POST_APPLY_STATUSES = new Set<string>(["applied", "viewed", "interview", "take_home", "offer"]);
const INTERVIEW_STATUSES = new Set<string>(["interview", "take_home"]);

export interface FunnelRow {
  status: string;
  applied_at?: string | null;
}

export interface SessionFunnel {
  /** Every live card on the board. */
  total: number;
  /** Cards sitting in Saved. */
  saved: number;
  /**
   * Cards that were applied to, at any later stage. A card that moved from
   * Applied to Interview still counts as an application, otherwise the
   * Applied number would shrink as the search goes well.
   */
  applied: number;
  /** Cards currently at interview or take-home stage. */
  interviews: number;
  offers: number;
  rejected: number;
  /** Share of applications that reached interview or offer, 0-100, or null if nothing was applied to. */
  responseRate: number | null;
}

export function computeSessionFunnel(rows: readonly FunnelRow[]): SessionFunnel {
  let saved = 0;
  let applied = 0;
  let interviews = 0;
  let offers = 0;
  let rejected = 0;
  for (const r of rows) {
    const s = r.status;
    if (s === "saved") saved++;
    if (POST_APPLY_STATUSES.has(s) || (r.applied_at && s !== "saved" && s !== "discovered")) applied++;
    if (INTERVIEW_STATUSES.has(s)) interviews++;
    if (s === "offer") offers++;
    if (s === "rejected") rejected++;
  }
  const responseRate = applied > 0 ? Math.min(100, Math.round(((interviews + offers) / applied) * 100)) : null;
  return { total: rows.length, saved, applied, interviews, offers, rejected, responseRate };
}

/**
 * Turns user- or AI-supplied text into a safe external link, or null.
 * Only http(s) is allowed, so a `javascript:` or `data:` URL coming back
 * from the AI search (or pasted by mistake) can never land in an href.
 * Bare domains like `stripe.com/jobs/1` get `https://` prepended.
 */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let candidate = String(raw).trim();
  if (!candidate) return null;
  // No scheme at all: treat it as a bare host/path.
  if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
    if (candidate.startsWith("//")) candidate = candidate.slice(2);
    candidate = `https://${candidate}`;
  }
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname || !url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Case/whitespace-insensitive key used to detect the same job saved twice. */
export function jobDedupKey(company: string, title: string): string {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  return `${norm(company)}::${norm(title)}`;
}

export const SESSION_TABS = ["discover", "resumes", "board", "inbox", "stats"] as const;
export type SessionTab = (typeof SESSION_TABS)[number];

export function isSessionTab(value: string | null | undefined): value is SessionTab {
  return !!value && (SESSION_TABS as readonly string[]).includes(value);
}

/** Matches a board card against a free-text filter (title, company, location, notes). */
export function matchesJobQuery(
  job: { job_title: string; company: string; location?: string | null; notes?: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [job.job_title, job.company, job.location ?? "", job.notes ?? ""].join(" ").toLowerCase();
  return q.split(/\s+/).every((term) => haystack.includes(term));
}

/** Splits comma/newline-separated input, trims, and drops case-insensitive duplicates. */
export function parseListInput(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/[,\n]/)) {
    const v = part.trim();
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out;
}

/** Parses a target-comp field ("120000", "120,000", "$150k") into whole dollars, or null. */
export function parseCompTarget(text: string): number | null {
  const cleaned = text.trim().toLowerCase().replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const m = /^(\d+(?:\.\d+)?)(k)?$/.exec(cleaned);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] ? 1000 : 1);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}
