/**
 * Shared, pure helpers for the My Collection feature (sessions, board,
 * stats). Kept free of React/Supabase so they can be unit-tested.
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

/** Statuses that can only be reached after an application was submitted. */
const POST_APPLY_STATUSES: ReadonlySet<string> = new Set(["applied", "viewed", "interview", "take_home", "offer"]);

/** Statuses that mean the employer engaged (interviewing or better). */
const INTERVIEW_STATUSES: ReadonlySet<string> = new Set(["interview", "take_home"]);

export interface FunnelRow {
  status: string;
  applied_at?: string | null;
}

export interface FunnelStats {
  /** Every non-deleted card on the board. */
  total: number;
  /** Cards currently sitting in "saved". */
  saved: number;
  /**
   * Cards that were applied to, regardless of where they are now. A card
   * that moved on to Interview/Offer, or was Rejected after applying,
   * still counts as an application.
   */
  applied: number;
  /** Cards currently interviewing (interview + take-home). */
  interview: number;
  offer: number;
  rejected: number;
  /** (interview + offer) / applied, as a 0-100 integer, or null when nothing was applied to. */
  responseRate: number | null;
}

export function wasApplied(row: FunnelRow): boolean {
  return POST_APPLY_STATUSES.has(row.status) || !!row.applied_at;
}

export function computeFunnelStats(rows: readonly FunnelRow[]): FunnelStats {
  let saved = 0;
  let applied = 0;
  let interview = 0;
  let offer = 0;
  let rejected = 0;
  for (const r of rows) {
    if (r.status === "saved") saved++;
    if (INTERVIEW_STATUSES.has(r.status)) interview++;
    if (r.status === "offer") offer++;
    if (r.status === "rejected") rejected++;
    if (wasApplied(r)) applied++;
  }
  const responseRate = applied > 0 ? Math.min(100, Math.round(((interview + offer) / applied) * 100)) : null;
  return { total: rows.length, saved, applied, interview, offer, rejected, responseRate };
}

/** Count cards per status, including zero entries for every known status. */
export function countByStatus(
  rows: readonly { status: string }[],
  statuses: readonly string[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of statuses) out[s] = 0;
  for (const r of rows) {
    if (r.status in out) out[r.status]++;
  }
  return out;
}

/**
 * Normalise a user- or AI-supplied URL into a safe http(s) link.
 * - Adds https:// when the scheme is missing ("stripe.com/jobs/1").
 * - Rejects javascript:, data:, mailto:, etc. so they can never end up in
 *   an <a href>.
 * Returns null when the value isn't a usable web URL.
 */
export function toSafeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = String(raw).trim();
  if (!value) return null;
  // Already has some scheme (e.g. "javascript:", "https:") — keep as is so the
  // protocol check below can reject the unsafe ones.
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(value);
  if (!hasScheme) {
    if (value.startsWith("//")) value = `https:${value}`;
    else value = `https://${value}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  // Require something that looks like a real host ("localhost" or a dotted name).
  if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")) return null;
  return parsed.toString();
}

/**
 * Parse a compensation target like "150000", "$150,000", "150k" or "1.2m"
 * into a number. Returns null for empty/unparseable input.
 */
export function parseCompTarget(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const cleaned = String(raw).trim().toLowerCase().replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const m = cleaned.match(/^(\d+(?:\.\d+)?)([km])?$/);
  if (!m) return null;
  let n = Number(m[1]);
  if (m[2] === "k") n *= 1_000;
  if (m[2] === "m") n *= 1_000_000;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** Split a comma-separated list, trimming and dropping blanks/duplicates (case-insensitive). */
export function parseCommaList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const v = part.trim();
    if (!v) continue;
    const k = v.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return out;
}

/** Stable identity for a job card, used to detect duplicates. */
export function jobIdentityKey(company: string, title: string): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  return `${norm(company)}::${norm(title)}`;
}

/** Case-insensitive match of a free-text query against a card's fields. */
export function matchesJobQuery(
  job: { job_title: string; company: string; location?: string | null; notes?: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [job.job_title, job.company, job.location ?? "", job.notes ?? ""].some((f) =>
    f.toLowerCase().includes(q),
  );
}

/** Human-friendly relative time ("just now", "3h ago", "2d ago", or a date). */
export function relativeTime(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const diff = Math.max(0, now.getTime() - t);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

/** Make a string safe to use as a download file name (no path separators or reserved chars). */
export function safeFileName(name: string, fallback = "resume"): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^[\s.-]+|[\s.-]+$/g, "")
    .slice(0, 120);
  return cleaned || fallback;
}
