/**
 * Pure helpers shared by the My Collection feature (sessions, Discover,
 * Board, Stats). Kept free of React / Supabase so they can be unit tested.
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

/** Statuses that can only be reached after the user actually applied. */
export const POST_APPLY_STATUSES: ReadonlySet<string> = new Set([
  "applied",
  "viewed",
  "interview",
  "take_home",
  "offer",
  "rejected",
]);

/** Statuses that mean the employer engaged beyond an automated view. */
const INTERVIEW_STATUSES: ReadonlySet<string> = new Set(["interview", "take_home", "offer"]);

/**
 * Normalizes a user- or AI-supplied URL into something safe to put in an
 * `href`. Only http(s) URLs are allowed, so `javascript:` / `data:` links
 * scraped from the web (or typed by mistake) can never execute. Bare
 * domains like `stripe.com/jobs/1` get an `https://` prefix.
 */
export function normalizeHttpUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Anything with an explicit non-http scheme (javascript:, data:, mailto:...)
  // is rejected outright. "host:port/path" is not a scheme, so allow digits after ":".
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed.replace(/^\/+/, "")}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".") && url.hostname !== "localhost") return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Case/whitespace-insensitive key used to detect the same job twice. */
export function jobDedupKey(company: string, title: string): string {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  return `${norm(company)}::${norm(title)}`;
}

export interface PipelineRow {
  status: string;
  applied_at?: string | null;
}

export interface PipelineStats {
  total: number;
  saved: number;
  /** Every card the user has applied to, including ones that later advanced or were rejected. */
  applied: number;
  /** Cards that reached interview, take-home, or offer. */
  interviews: number;
  offers: number;
  rejected: number;
  /** Interviews ÷ applied, as a whole percentage, or null when nothing was applied. */
  responseRate: number | null;
}

/**
 * Funnel stats for a set of tracked jobs. "Applied" is cumulative: a card that
 * moved from Applied to Interview still counts as applied, so the response
 * rate can never exceed 100%.
 */
export function computePipelineStats(rows: PipelineRow[]): PipelineStats {
  let saved = 0;
  let applied = 0;
  let interviews = 0;
  let offers = 0;
  let rejected = 0;
  for (const r of rows) {
    if (r.status === "saved" || r.status === "discovered") saved++;
    if (POST_APPLY_STATUSES.has(r.status) || !!r.applied_at) applied++;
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
 * Field updates to apply when a card moves to `next`. Stamps `applied_at`
 * the first time a card lands in any post-apply column, so jobs dragged
 * straight from Saved to Interview still record when they were applied.
 */
export function statusMoveUpdates(
  job: { applied_at: string | null },
  next: string,
  now: Date = new Date(),
): Record<string, unknown> {
  const updates: Record<string, unknown> = { status: next };
  if (POST_APPLY_STATUSES.has(next) && !job.applied_at) updates.applied_at = now.toISOString();
  return updates;
}

export interface TailorPromptInput {
  company: string;
  title: string;
  location?: string | null;
  jobDescription: string;
  resumeMd: string;
}

/** Shared anti-fabrication tailor prompt used by both Board and Discover. */
export function buildTailorPrompt({ company, title, location, jobDescription, resumeMd }: TailorPromptInput): string {
  return [
    "You are an expert resume tailor. Rewrite the candidate's resume below to maximize fit for the target job, ATS-aligned.",
    "STRICT RULES:",
    "- Do NOT invent any companies, employers, dates, metrics, certifications, or skills the candidate doesn't have.",
    "- Keep all original employment dates and titles unchanged.",
    "- Pull keywords from the JD into the resume's bullet points only where the candidate's experience genuinely supports them.",
    "- Output ONLY the tailored resume in markdown. No commentary before or after.",
    "",
    "──────── TARGET JOB ────────",
    `Company: ${company}`,
    `Title: ${title}`,
    location ? `Location: ${location}` : "",
    "",
    "Job description:",
    jobDescription,
    "",
    "──────── CANDIDATE'S MASTER RESUME ────────",
    resumeMd,
    "",
    "Tailored resume in markdown:",
  ]
    .filter(Boolean)
    .join("\n");
}

export interface FoundJob {
  title: string;
  company: string;
  location?: string;
  apply_url?: string;
  summary?: string;
  fit_score?: number;
  fit_reason?: string;
}

/**
 * Cleans the `jobs` array an AI search returned: coerces fields to strings,
 * accepts numeric-string fit scores, drops unsafe URLs, removes duplicates,
 * and sorts strongest fit first (stable for equal scores).
 */
export function normalizeFoundJobs(raw: unknown): FoundJob[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: { job: FoundJob; idx: number }[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== "object") return;
    const j = item as Record<string, unknown>;
    const title = String(j.title ?? "").trim();
    const company = String(j.company ?? "").trim();
    if (!title || !company) return;
    const key = jobDedupKey(company, title);
    if (seen.has(key)) return;
    seen.add(key);
    const scoreNum = typeof j.fit_score === "number" ? j.fit_score : Number(j.fit_score);
    const str = (v: unknown) => (v == null || v === "" ? undefined : String(v).trim() || undefined);
    out.push({
      idx,
      job: {
        title,
        company,
        location: str(j.location),
        apply_url: normalizeHttpUrl(str(j.apply_url)) ?? undefined,
        summary: str(j.summary),
        fit_score: Number.isFinite(scoreNum) && j.fit_score !== null && j.fit_score !== "" ? scoreNum : undefined,
        fit_reason: str(j.fit_reason),
      },
    });
  });
  return out
    .sort((a, b) => (b.job.fit_score ?? 0) - (a.job.fit_score ?? 0) || a.idx - b.idx)
    .map((x) => x.job);
}

/** Case-insensitive filter over a card's title, company, location and notes. */
export function matchesJobQuery(
  job: { job_title: string; company: string; location?: string | null; notes?: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [job.job_title, job.company, job.location ?? "", job.notes ?? ""].some((f) => f.toLowerCase().includes(q));
}

/** Strips characters that are invalid in file names on Windows/macOS. */
export function safeFileName(name: string, fallback = "resume"): string {
  // eslint-disable-next-line no-control-regex -- stripping control characters is the point
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim().replace(/^[-.]+|[-.]+$/g, "");
  return (cleaned || fallback).slice(0, 120);
}
