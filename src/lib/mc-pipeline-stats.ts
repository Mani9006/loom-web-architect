/**
 * Shared pipeline math for My Collection (session cards, Stats tab, Board).
 *
 * A tracked job moves through statuses like discovered → saved → applied →
 * viewed → interview/take_home → offer. Counting only `status === "applied"`
 * undercounts applications: once a card moves on to "interview" it was still
 * applied to. These helpers count each card by the furthest stage it reached
 * so funnel numbers and the response rate stay consistent (and never exceed
 * 100%).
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

/** Statuses that imply the user has already submitted an application. */
export const POST_APPLY_STATUSES: ReadonlySet<string> = new Set([
  "applied",
  "viewed",
  "interview",
  "take_home",
  "offer",
]);

/** Statuses that mean the employer responded positively (moved forward). */
export const RESPONSE_STATUSES: ReadonlySet<string> = new Set(["interview", "take_home", "offer"]);

/** Statuses that are finished — the card no longer needs action. */
export const CLOSED_STATUSES: ReadonlySet<string> = new Set(["offer", "rejected", "withdrawn"]);

export interface PipelineRow {
  status: string | null;
  applied_at?: string | null;
}

export interface PipelineSummary {
  /** Every card on the board. */
  total: number;
  /** Discovered or saved, not applied yet. */
  toApply: number;
  /** Cards that were applied to at any point (including later stages). */
  applied: number;
  /** Interview + take-home. */
  interviews: number;
  offers: number;
  rejected: number;
  withdrawn: number;
  /** Applied cards still awaiting an outcome (not offer/rejected/withdrawn). */
  inFlight: number;
  /** Percentage of applied cards that reached interview or beyond, or null if none applied. */
  responseRate: number | null;
  /** Raw per-status counts. */
  byStatus: Record<string, number>;
}

/** True when a card has been applied to, by status or by a recorded applied_at. */
export function wasApplied(row: PipelineRow): boolean {
  if (row.status && POST_APPLY_STATUSES.has(row.status)) return true;
  return !!row.applied_at;
}

export function summarizePipeline(rows: readonly PipelineRow[]): PipelineSummary {
  const byStatus: Record<string, number> = {};
  let applied = 0;
  let responded = 0;
  let inFlight = 0;

  for (const row of rows) {
    const status = row.status ?? "discovered";
    byStatus[status] = (byStatus[status] ?? 0) + 1;
    if (wasApplied(row)) {
      applied += 1;
      if (RESPONSE_STATUSES.has(status)) responded += 1;
      if (!CLOSED_STATUSES.has(status)) inFlight += 1;
    }
  }

  const count = (s: string) => byStatus[s] ?? 0;

  return {
    total: rows.length,
    toApply: count("discovered") + count("saved"),
    applied,
    interviews: count("interview") + count("take_home"),
    offers: count("offer"),
    rejected: count("rejected"),
    withdrawn: count("withdrawn"),
    inFlight,
    responseRate: applied > 0 ? Math.round((responded / applied) * 100) : null,
    byStatus,
  };
}

/**
 * Field updates to apply when a card moves to `next`. Stamps applied_at the
 * first time a card lands in any post-apply stage, so dragging a card
 * straight from Saved to Interview still records when it was applied.
 */
export function statusTransitionUpdates(
  current: PipelineRow,
  next: string,
  now: Date = new Date(),
): Record<string, unknown> {
  const updates: Record<string, unknown> = { status: next };
  if (POST_APPLY_STATUSES.has(next) && !current.applied_at) {
    updates.applied_at = now.toISOString();
  }
  return updates;
}

/** Normalized key used to detect the same job saved twice in a session. */
export function trackedJobKey(company: string | null | undefined, title: string | null | undefined): string {
  const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return `${norm(company)}::${norm(title)}`;
}

/** Case-insensitive search across the fields a user sees on a card. */
export function matchesJobQuery(
  job: { job_title?: string | null; company?: string | null; location?: string | null; notes?: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [job.job_title, job.company, job.location, job.notes].some((f) => (f ?? "").toLowerCase().includes(q));
}
