/**
 * Shared helpers for the My Collection feature (sessions, board, stats).
 * Kept framework-free so the pipeline math is unit-testable.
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

export const BOARD_COLUMNS: { id: TrackedStatus; label: string; tone: string; bar: string }[] = [
  { id: "discovered", label: "Discovered", tone: "bg-rp-paper text-slate-700", bar: "bg-slate-400" },
  { id: "saved", label: "Saved", tone: "bg-blue-50 text-blue-700", bar: "bg-blue-500" },
  { id: "applied", label: "Applied", tone: "bg-indigo-50 text-indigo-700", bar: "bg-indigo-500" },
  { id: "viewed", label: "Viewed", tone: "bg-purple-50 text-purple-700", bar: "bg-purple-500" },
  { id: "interview", label: "Interview", tone: "bg-amber-50 text-amber-700", bar: "bg-amber-500" },
  { id: "take_home", label: "Take-home", tone: "bg-orange-50 text-orange-700", bar: "bg-orange-500" },
  { id: "offer", label: "Offer", tone: "bg-emerald-50 text-emerald-700", bar: "bg-emerald-500" },
  { id: "hold", label: "Hold", tone: "bg-rp-paper text-rp-ink-2", bar: "bg-stone-400" },
  { id: "rejected", label: "Rejected", tone: "bg-red-50 text-red-700", bar: "bg-red-500" },
  { id: "withdrawn", label: "Withdrawn", tone: "bg-slate-100 text-slate-600", bar: "bg-slate-300" },
];

/** Statuses that can only be reached after an application was sent. */
const POST_APPLY_STATUSES = new Set<string>([
  "applied",
  "viewed",
  "interview",
  "take_home",
  "offer",
  "rejected",
]);

const INTERVIEW_STAGE_STATUSES = new Set<string>(["interview", "take_home", "offer"]);

export interface TrackedJobLike {
  status: string;
  applied_at?: string | null;
}

/**
 * True when the card represents a job the user has actually applied to.
 * A card that moved past "Applied" (Interview, Offer, Rejected...) still
 * counts, as does any card with an applied_at timestamp (e.g. withdrawn
 * or on hold after applying).
 */
export function hasApplied(job: TrackedJobLike): boolean {
  return POST_APPLY_STATUSES.has(job.status) || !!job.applied_at;
}

/** True when the card reached at least the interview stage. */
export function reachedInterview(job: TrackedJobLike): boolean {
  return INTERVIEW_STAGE_STATUSES.has(job.status);
}

/** Should moving a card into `status` stamp applied_at (if not already set)? */
export function shouldStampAppliedAt(status: string): boolean {
  return POST_APPLY_STATUSES.has(status) && status !== "rejected";
}

export interface PipelineStats {
  total: number;
  applied: number;
  interviews: number;
  offers: number;
  rejected: number;
  active: number;
  byStatus: Record<TrackedStatus, number>;
  /** Interviews + offers as a share of applications, null when nothing applied. */
  responseRate: number | null;
}

export function computePipelineStats(jobs: TrackedJobLike[]): PipelineStats {
  const byStatus = Object.fromEntries(BOARD_COLUMNS.map((c) => [c.id, 0])) as Record<TrackedStatus, number>;
  let applied = 0;
  let interviews = 0;
  for (const job of jobs) {
    if (job.status in byStatus) byStatus[job.status as TrackedStatus] += 1;
    if (hasApplied(job)) applied += 1;
    if (reachedInterview(job)) interviews += 1;
  }
  const offers = byStatus.offer;
  const rejected = byStatus.rejected;
  const closed = rejected + byStatus.withdrawn + offers;
  return {
    total: jobs.length,
    applied,
    interviews,
    offers,
    rejected,
    active: Math.max(0, applied - closed),
    byStatus,
    responseRate: applied > 0 ? Math.min(100, Math.round((interviews / applied) * 100)) : null,
  };
}

/** Splits a comma/newline separated list, trimming and de-duplicating (case-insensitive). */
export function parseCommaList(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[,\n]/)) {
    const item = raw.trim().replace(/\s+/g, " ");
    if (!item) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** Parses a comp target field, returning null for blank/invalid/negative input. */
export function parseCompTarget(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n);
}

export const SESSION_TABS = ["discover", "resumes", "board", "inbox", "stats"] as const;
export type SessionTab = (typeof SESSION_TABS)[number];

export function normalizeSessionTab(value: string | null | undefined): SessionTab | null {
  return value && (SESSION_TABS as readonly string[]).includes(value) ? (value as SessionTab) : null;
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

/** "3 days ago" style relative time, falls back to a date beyond ~4 weeks. */
export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const diffMs = now.getTime() - then.getTime();
  if (!Number.isFinite(diffMs)) return "";
  const minutes = Math.round(diffMs / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 28) return `${days} days ago`;
  return then.toLocaleDateString();
}
