/**
 * Pure helpers for the My Collection feature (sessions, board, discover).
 * Kept free of React/Supabase so they can be unit-tested directly.
 */

export interface SessionStats {
  discovered: number;
  applied: number;
  interviews: number;
  offers: number;
}

/** Statuses that mean the user has submitted an application (or gone further). */
const APPLIED_OR_LATER = new Set(["applied", "viewed", "interview", "take_home", "offer", "rejected"]);
const INTERVIEW_STAGE = new Set(["interview", "take_home"]);

/**
 * Tally per-session board counts from a flat list of tracked-job rows.
 * "Applied" counts every card that has progressed past applying (a card that
 * moved Applied → Interview is still an application), so the funnel is
 * monotonic instead of dropping when a card advances.
 */
export function computeSessionStats(
  sessionIds: string[],
  rows: { session_id: string; status: string }[],
): Record<string, SessionStats> {
  const map: Record<string, SessionStats> = {};
  for (const sid of sessionIds) {
    map[sid] = { discovered: 0, applied: 0, interviews: 0, offers: 0 };
  }
  for (const r of rows) {
    const s = map[r.session_id];
    if (!s) continue;
    s.discovered += 1;
    if (APPLIED_OR_LATER.has(r.status)) s.applied += 1;
    if (INTERVIEW_STAGE.has(r.status)) s.interviews += 1;
    if (r.status === "offer") s.offers += 1;
  }
  return map;
}

/** Normalize a string for loose duplicate matching ("Acme, Inc." ≈ "acme inc"). */
function norm(s: string | null | undefined): string {
  return (s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Stable key used to detect the same job saved twice in one session. */
export function jobDedupeKey(company: string | null | undefined, title: string | null | undefined): string {
  return `${norm(company)}::${norm(title)}`;
}

/** Find an existing card that represents the same posting (by URL or company+title). */
export function findDuplicateJob<
  T extends { company: string; job_title: string; apply_url?: string | null },
>(existing: T[], candidate: { company: string; title: string; apply_url?: string | null }): T | undefined {
  const url = candidate.apply_url?.trim();
  if (url) {
    const byUrl = existing.find((j) => j.apply_url?.trim() === url);
    if (byUrl) return byUrl;
  }
  const key = jobDedupeKey(candidate.company, candidate.title);
  return existing.find((j) => jobDedupeKey(j.company, j.job_title) === key);
}

/** Case-insensitive board filter across title, company, location and notes. */
export function filterBoardJobs<
  T extends { job_title: string; company: string; location?: string | null; notes?: string | null },
>(jobs: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return jobs;
  const terms = q.split(/\s+/);
  return jobs.filter((j) => {
    const hay = [j.job_title, j.company, j.location ?? "", j.notes ?? ""].join(" ").toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

export const SESSION_TABS = ["discover", "resumes", "board", "inbox", "stats"] as const;
export type SessionTab = (typeof SESSION_TABS)[number];

/** Coerce an arbitrary ?tab= / storage value to a real tab, so a bad deep link never renders a blank page. */
export function coerceSessionTab(value: string | null | undefined): SessionTab {
  return (SESSION_TABS as readonly string[]).includes(value ?? "") ? (value as SessionTab) : "discover";
}

/**
 * Normalize a user/AI-supplied link to a safe absolute http(s) URL, or null.
 * - "linkedin.com/jobs/1" → "https://linkedin.com/jobs/1" (otherwise the
 *   browser treats it as a relative path inside our app)
 * - "javascript:…", "data:…" etc. → null, so they can never reach an href.
 */
export function toSafeHttpUrl(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  // "scheme://…" or a non-port "scheme:" (javascript:, data:) is kept as-is
  // (and rejected below unless http/https); "host:8080/x" is not a scheme.
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(v) || /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(v);
  const candidate = hasScheme ? v : `https://${v.replace(/^\/+/, "")}`;
  try {
    const u = new URL(candidate);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
    return u.toString();
  } catch {
    return null;
  }
}
