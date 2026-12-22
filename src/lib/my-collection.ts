/**
 * Pure helpers shared by the My Collection feature (sessions, board, discover,
 * resumes, stats). Kept free of React and Supabase so they are unit-testable.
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

/** Statuses that can only be reached after the user has applied. */
const POST_APPLY_STATUSES = new Set<string>(["applied", "viewed", "interview", "take_home", "offer"]);
/** Statuses where the user has not applied (or moved the card back). */
const PRE_APPLY_STATUSES = new Set<string>(["discovered", "saved"]);
/** Statuses that mean the application reached an interview stage or beyond. */
const INTERVIEW_STATUSES = new Set<string>(["interview", "take_home", "offer"]);

export interface StatRow {
  status: string;
  applied_at?: string | null;
}

export interface CollectionStats {
  /** Every (non-deleted) card on the board. */
  total: number;
  saved: number;
  /** Cards the user has applied to, including ones that have since moved on
   *  to interview/offer/rejected. Counting only the "applied" column would make
   *  the number drop every time a card advances. */
  applied: number;
  /** Cards that reached an interview, take-home or offer. */
  interviews: number;
  offers: number;
  rejected: number;
  /** interviews / applied as a whole percentage, or null when nothing applied. */
  responseRate: number | null;
}

/** True when a card represents a submitted application. A card moved back to
 *  Discovered/Saved doesn't count, even though it keeps its applied date. */
export function countsAsApplied(row: StatRow): boolean {
  if (POST_APPLY_STATUSES.has(row.status)) return true;
  return !!row.applied_at && !PRE_APPLY_STATUSES.has(row.status);
}

/** Fields to write when a card moves to `status`. Moving straight to Viewed,
 *  Interview, etc. implies an application, so the applied date is stamped. */
export function statusUpdates(
  current: StatRow,
  status: TrackedStatus,
  now: Date = new Date(),
): { status: TrackedStatus; applied_at?: string } {
  if (POST_APPLY_STATUSES.has(status) && !current.applied_at) {
    return { status, applied_at: now.toISOString() };
  }
  return { status };
}

/** Escapes LIKE wildcards so an ilike filter matches the text literally. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export function computeCollectionStats(rows: readonly StatRow[]): CollectionStats {
  let saved = 0;
  let applied = 0;
  let interviews = 0;
  let offers = 0;
  let rejected = 0;
  for (const row of rows) {
    const status = row.status;
    if (status === "saved") saved++;
    if (countsAsApplied(row)) applied++;
    if (INTERVIEW_STATUSES.has(status)) interviews++;
    if (status === "offer") offers++;
    if (status === "rejected") rejected++;
  }
  return {
    total: rows.length,
    saved,
    applied,
    interviews,
    offers,
    rejected,
    responseRate: applied > 0 ? Math.min(100, Math.round((interviews / applied) * 100)) : null,
  };
}

/**
 * Returns an http(s) URL safe to put in an href, or null. URLs come from AI
 * output and user input, so anything like `javascript:` or `data:` must never
 * reach the DOM. Bare domains ("boards.greenhouse.io/acme/jobs/1") get https.
 */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    // No scheme. Only accept things that look like a host name.
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(value)) return null;
    value = `https://${value}`;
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

/** Splits a comma/newline separated list, trimming and de-duplicating
 *  case-insensitively while keeping the first spelling. */
export function splitList(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/[,\n]/)) {
    const item = part.trim().replace(/\s+/g, " ");
    if (!item) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** Parses an optional positive compensation number; returns null if blank or invalid. */
export function parseCompTarget(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n);
}

/** Identity key used to detect the same posting saved twice. */
export function jobKey(company: string, title: string): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  return `${norm(company)}::${norm(title)}`;
}

/** Filename-safe version of a resume name (keeps it readable). */
export function safeFileName(name: string, fallback = "resume"): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 120)
    .trim();
  return cleaned || fallback;
}

const BULLET_PREFIX = /^(\s*(?:[-*+]|\d+[.)])\s+)/;

/** Splits a markdown line into its list marker ("- ", "1. ") and the text. */
export function splitBulletPrefix(line: string): { prefix: string; text: string } {
  const match = line.match(BULLET_PREFIX);
  if (!match) return { prefix: "", text: line };
  return { prefix: match[1], text: line.slice(match[1].length) };
}

/**
 * When an AI rewrite replaces a markdown line, keep the original list marker
 * so a bullet stays a bullet (the AI returns plain sentences).
 */
export function applyLineRewrite(originalLine: string, suggestion: string): string {
  const { prefix } = splitBulletPrefix(originalLine);
  const cleaned = suggestion.trim().replace(/^["“]|["”]$/g, "");
  const { text } = splitBulletPrefix(cleaned);
  return prefix ? `${prefix}${text}` : cleaned;
}

export interface TailorPromptInput {
  company: string;
  title: string;
  location?: string | null;
  jobDescription: string;
  masterResumeMd: string;
}

/** Prompt used by both the Board and Discover "Tailor to job" actions. */
export function buildTailorPrompt(input: TailorPromptInput): string {
  return [
    "You are an expert resume tailor. Rewrite the candidate's resume below to maximize fit for the target job, ATS-aligned.",
    "STRICT RULES:",
    "- Do NOT invent any companies, employers, dates, metrics, certifications, or skills the candidate doesn't have.",
    "- Keep all original employment dates and titles unchanged.",
    "- Pull keywords from the JD into the resume's bullet points only where the candidate's experience genuinely supports them.",
    "- Output ONLY the tailored resume in markdown. No commentary before or after.",
    "",
    "──────── TARGET JOB ────────",
    `Company: ${input.company}`,
    `Title: ${input.title}`,
    input.location ? `Location: ${input.location}` : "",
    "",
    "Job description:",
    input.jobDescription,
    "",
    "──────── CANDIDATE'S MASTER RESUME ────────",
    input.masterResumeMd,
    "",
    "Tailored resume in markdown:",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * AI tailors sometimes wrap the whole resume in a ```markdown fence or add a
 * one-line preamble despite instructions. Strip those so the saved resume and
 * its exports are clean.
 */
export function cleanTailoredMarkdown(raw: string): string {
  let text = (raw ?? "").trim();
  const fence = text.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/i);
  if (fence) text = fence[1].trim();
  // Drop a chatty first line ("Here is the tailored resume:") before a heading.
  const lines = text.split("\n");
  if (lines.length > 1 && /^(here('s| is)|below is|sure[,!])/i.test(lines[0].trim()) && /:\s*$/.test(lines[0].trim())) {
    text = lines.slice(1).join("\n").trim();
  }
  return text;
}

export type FitSortable = { fit_score?: number };

/** Strongest fit first; unscored results keep their order at the end. */
export function sortByFit<T extends FitSortable>(jobs: readonly T[]): T[] {
  return jobs
    .map((job, index) => ({ job, index }))
    .sort((a, b) => {
      const sa = typeof a.job.fit_score === "number" ? a.job.fit_score : -Infinity;
      const sb = typeof b.job.fit_score === "number" ? b.job.fit_score : -Infinity;
      return sb === sa ? a.index - b.index : sb - sa;
    })
    .map(({ job }) => job);
}

/** Case-insensitive match of a board card against a free-text filter. */
export function matchesJobQuery(
  job: { job_title: string; company: string; location?: string | null; notes?: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [job.job_title, job.company, job.location ?? "", job.notes ?? ""].some((field) =>
    field.toLowerCase().includes(q),
  );
}
