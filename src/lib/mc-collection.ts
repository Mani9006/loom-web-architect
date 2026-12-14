/**
 * Pure helpers shared by the My Collection pages (session list, board,
 * stats, discover). Kept free of React/Supabase so they can be unit tested.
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

/** Statuses that can only be reached after the candidate has applied. */
export const POST_APPLY_STATUSES: ReadonlySet<string> = new Set([
  "applied",
  "viewed",
  "interview",
  "take_home",
  "offer",
]);

/** Statuses that mean the employer engaged (interview loop or better). */
export const RESPONSE_STATUSES: ReadonlySet<string> = new Set(["interview", "take_home", "offer"]);

export function isPostApplyStatus(status: string): boolean {
  return POST_APPLY_STATUSES.has(status);
}

export interface FunnelRow {
  status: string;
  applied_at?: string | null;
}

export interface SessionFunnel {
  /** Every live card on the board. */
  total: number;
  /** Cards not yet applied to (discovered + saved). */
  pipeline: number;
  /**
   * Cards the candidate has applied to, whatever happened afterwards.
   * A card that moved Applied → Interview still counts as applied, so the
   * response rate can never exceed 100%.
   */
  applied: number;
  /** Cards currently in an interview stage (interview + take-home). */
  interviews: number;
  offers: number;
  rejected: number;
  /** Percentage of applied cards that reached interview/offer, or null. */
  responseRate: number | null;
  /** Count per raw status. */
  byStatus: Record<string, number>;
}

export function computeSessionFunnel(rows: readonly FunnelRow[]): SessionFunnel {
  const byStatus: Record<string, number> = {};
  let applied = 0;
  let responded = 0;
  for (const r of rows) {
    byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    if (r.applied_at || isPostApplyStatus(r.status)) applied += 1;
    if (RESPONSE_STATUSES.has(r.status)) responded += 1;
  }
  const n = (s: string) => byStatus[s] ?? 0;
  return {
    total: rows.length,
    pipeline: n("discovered") + n("saved"),
    applied,
    interviews: n("interview") + n("take_home"),
    offers: n("offer"),
    rejected: n("rejected"),
    responseRate: applied > 0 ? Math.round((Math.min(responded, applied) / applied) * 100) : null,
    byStatus,
  };
}

/** Group funnel rows by session id; sessions with no rows get an empty funnel. */
export function computeFunnelsBySession<T extends FunnelRow & { session_id: string }>(
  sessionIds: readonly string[],
  rows: readonly T[],
): Record<string, SessionFunnel> {
  const grouped: Record<string, T[]> = {};
  for (const id of sessionIds) grouped[id] = [];
  for (const r of rows) (grouped[r.session_id] ??= []).push(r);
  const out: Record<string, SessionFunnel> = {};
  for (const [id, list] of Object.entries(grouped)) out[id] = computeSessionFunnel(list);
  return out;
}

/**
 * Normalised identity for a job inside a session, used to stop the same
 * posting being saved to the board twice ("Acme Inc " vs "acme inc").
 */
export function jobKey(company: string | null | undefined, title: string | null | undefined): string {
  const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return `${norm(company)}::${norm(title)}`;
}

/** Case-insensitive board search across title, company, location and notes. */
export function matchesBoardQuery(
  job: { job_title: string; company: string; location?: string | null; notes?: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [job.job_title, job.company, job.location ?? "", job.notes ?? ""].join(" ").toLowerCase();
  return q.split(/\s+/).every((term) => haystack.includes(term));
}

/** Split a comma-separated settings field into a clean, de-duplicated list. */
export function parseCommaList(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(",")) {
    const v = part.trim();
    if (!v) continue;
    const k = v.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return out;
}

/** Parse an optional compensation field; returns null for blank/invalid/negative input. */
export function parseComp(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

export interface TailorPromptJob {
  company: string;
  title: string;
  location?: string | null;
  jd: string;
}

/** Prompt used by both the Board and Discover "Tailor" actions. */
export function buildTailorPrompt(job: TailorPromptJob, masterResumeMd: string): string {
  return [
    "You are an expert resume tailor. Rewrite the candidate's resume below to maximize fit for the target job, ATS-aligned.",
    "STRICT RULES:",
    "- Do NOT invent any companies, employers, dates, metrics, certifications, or skills the candidate doesn't have.",
    "- Keep all original employment dates and titles unchanged.",
    "- Pull keywords from the JD into the resume's bullet points only where the candidate's experience genuinely supports them.",
    "- Output ONLY the tailored resume in markdown. No commentary before or after.",
    "",
    "──────── TARGET JOB ────────",
    `Company: ${job.company}`,
    `Title: ${job.title}`,
    job.location ? `Location: ${job.location}` : "",
    "",
    "Job description:",
    job.jd,
    "",
    "──────── CANDIDATE'S MASTER RESUME ────────",
    masterResumeMd,
    "",
    "Tailored resume in markdown:",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Strip a model's stray ```markdown fences / preamble around a tailored resume. */
export function cleanTailoredMarkdown(raw: string): string {
  let s = (raw ?? "").trim();
  const fence = s.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i);
  if (fence) s = fence[1].trim();
  return s;
}

export const SESSION_TABS = ["discover", "resumes", "board", "inbox", "stats"] as const;
export type SessionTab = (typeof SESSION_TABS)[number];

export function normalizeSessionTab(value: string | null | undefined): SessionTab {
  return (SESSION_TABS as readonly string[]).includes(value ?? "") ? (value as SessionTab) : "discover";
}

/**
 * Normalise a job link for use in an `href`. Adds https:// to bare domains
 * ("boards.greenhouse.io/acme/123") and rejects anything that isn't
 * http(s), so an AI- or user-supplied `javascript:` URL can never run.
 */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v.replace(/^\/+/, "")}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}
