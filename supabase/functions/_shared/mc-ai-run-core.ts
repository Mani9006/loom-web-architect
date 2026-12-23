/**
 * Pure helpers for the mc-ai-run edge function (My Collection cloud AI
 * runner). Kept free of Deno/network imports so vitest can cover them.
 */

export type McJobKind =
  | "tailor"
  | "score_job"
  | "classify_email"
  | "company_research"
  | "rewrite_line"
  | "test"
  | "other";

export type McUsageKind = "tailor" | "evaluation" | "search";

/** Map a queued job to the daily-cap bucket it should count against. */
export function usageKindFor(kind: string, feature?: unknown): McUsageKind {
  if (kind === "tailor") return "tailor";
  if (feature === "find_jobs") return "search";
  return "evaluation";
}

/** Model tier per job: sonnet-class jobs get the standard tier. */
export function tierFor(kind: string, model: string | null | undefined): "lite" | "standard" {
  if (kind === "tailor") return "standard";
  return typeof model === "string" && model.startsWith("sonnet") ? "standard" : "lite";
}

export function maxTokensFor(kind: string): number {
  if (kind === "tailor") return 6000;
  if (kind === "company_research") return 1500;
  return 2000;
}

export interface FindJobsInput {
  target_roles: string[];
  target_locations: string[];
  remote_only: boolean;
}

function stringList(v: unknown, max: number): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((s) => String(s ?? "").trim())
    .filter(Boolean)
    .slice(0, max);
}

export function parseFindJobsInput(input: unknown): FindJobsInput {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  return {
    target_roles: stringList(o.target_roles, 3),
    target_locations: stringList(o.target_locations, 5),
    remote_only: o.remote_only === true,
  };
}

export interface CandidateJob {
  title: string;
  company: string;
  location: string;
  description: string;
  apply_url: string;
}

export interface FoundJobOut {
  title: string;
  company: string;
  location?: string;
  apply_url?: string;
  summary?: string;
  description?: string;
  fit_score?: number;
  fit_reason?: string;
}

/** Cap stored posting text so sessionStorage / DB rows stay small. */
export const MAX_DESCRIPTION_CHARS = 4000;

export interface FitScore {
  i: number;
  fit_score?: number;
  fit_reason?: string;
  summary?: string;
}

const US_STATES: Record<string, string> = {
  alabama: "al", alaska: "ak", arizona: "az", arkansas: "ar", california: "ca", colorado: "co",
  connecticut: "ct", delaware: "de", florida: "fl", georgia: "ga", hawaii: "hi", idaho: "id",
  illinois: "il", indiana: "in", iowa: "ia", kansas: "ks", kentucky: "ky", louisiana: "la",
  maine: "me", maryland: "md", massachusetts: "ma", michigan: "mi", minnesota: "mn",
  mississippi: "ms", missouri: "mo", montana: "mt", nebraska: "ne", nevada: "nv",
  "new hampshire": "nh", "new jersey": "nj", "new mexico": "nm", "north carolina": "nc",
  "north dakota": "nd", ohio: "oh", oklahoma: "ok", oregon: "or", pennsylvania: "pa",
  "rhode island": "ri", "south carolina": "sc", "south dakota": "sd", tennessee: "tn",
  texas: "tx", utah: "ut", vermont: "vt", virginia: "va", "west virginia": "wv",
  wisconsin: "wi", wyoming: "wy",
  // "new york" and "washington" are omitted: each is also a city name.
};
const STATE_CODES = new Set([...Object.values(US_STATES), "ny", "wa", "dc"]);
// Longest first so "west virginia" is not read as "virginia".
const STATE_NAME_RX = new RegExp(
  `\\b(${Object.keys(US_STATES).sort((a, b) => b.length - a.length).join("|")})\\b`,
  "g",
);
const ANYWHERE_RX = /^(?:us|usa|u\.s\.a?\.?|(?:the )?united states(?: of america)?|anywhere|any|nationwide)$/;

/** Lowercase words with common city nicknames spelled out. */
function placeWords(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\b(?:nyc|new york city)\b/g, "new york")
    .replace(/\bsf\b/g, "san francisco");
}

/** State codes a listing names. Two-letter codes must be uppercase, so the
 *  words "in", "or" and "me" are not read as Indiana, Oregon and Maine. */
function statesIn(location: string): Set<string> {
  const found = new Set<string>();
  for (const code of location.match(/\b[A-Z]{2}\b/g) ?? []) {
    if (STATE_CODES.has(code.toLowerCase())) found.add(code.toLowerCase());
  }
  for (const name of placeWords(location).match(STATE_NAME_RX) ?? []) found.add(US_STATES[name]);
  return found;
}

/** True when a listing's location satisfies one target such as "Austin",
 *  "Charlotte NC", "NC", "North Carolina" or "United States". */
export function matchesTargetLocation(location: string, target: string): boolean {
  const raw = target.trim().toLowerCase();
  if (ANYWHERE_RX.test(raw)) return true;
  let words = placeWords(target).replace(/ (?:usa?|united states)$/, "");
  if (!words) return false;
  words = words.replace(STATE_NAME_RX, (name) => US_STATES[name]);

  const parts = words.split(" ");
  const last = parts[parts.length - 1];
  const state = STATE_CODES.has(last) ? last : null;
  const city = (state ? parts.slice(0, -1) : parts).join(" ");
  const haystack = ` ${placeWords(location)} `;
  const listed = statesIn(location);

  if (!city) {
    if (state === "ny" && haystack.includes(" new york ")) return true;
    return state !== null && listed.has(state);
  }
  if (!haystack.includes(` ${city} `)) return false;
  // "Portland OR" must not match "Portland, ME", but does match a bare "Portland".
  return state === null || listed.size === 0 || listed.has(state);
}

/**
 * Keep listings matching any target location. Remote listings always pass
 * (they are workable from anywhere); with no targets everything passes. A
 * "Remote" target adds nothing beyond that, so it never lets on-site
 * listings elsewhere through.
 */
export function filterByLocations<T extends { location: string }>(
  jobs: T[],
  locations: string[],
  remoteOnly: boolean,
): T[] {
  if (remoteOnly || locations.length === 0) return jobs;
  const places = locations.filter((l) => !/^\W*remote\b/i.test(l));
  return jobs.filter((j) => {
    const loc = j.location || "";
    if (!loc.trim() || /\bremote\b/i.test(loc)) return true;
    return places.some((target) => matchesTargetLocation(loc, target));
  });
}

/** An error whose message is written for the user and safe to show as is. */
export class JobUserError extends Error {}

/** True when the model stopped because it ran out of output tokens. */
export function isTruncated(stopReason: string | null | undefined): boolean {
  return /^(?:length|max_tokens|max_output_tokens)$/i.test(stopReason ?? "");
}

/** Message stored on a failed job. Raw provider errors can contain key
 *  fragments, account details or HTML, so they are never shown to users. */
export function publicJobError(e: unknown): string {
  if (e instanceof JobUserError) return e.message;
  // guards.ts HttpError messages (daily caps, account state) are user-facing.
  const status = (e as { status?: unknown } | null)?.status;
  const provider = (e as { provider?: unknown } | null)?.provider;
  const message = e instanceof Error ? e.message : String(e);
  if (typeof status === "number" && provider === undefined && status < 500) return message;
  if (/\b429\b|rate.?limit|overloaded/i.test(message)) return "The AI is busy right now. Please try again in a minute.";
  if (/timed? ?out|timeout|abort/i.test(message)) return "The AI took too long to respond. Please try again.";
  return "The AI couldn't finish this request. Please try again.";
}

/** Dedupe listings by apply URL, then by title+company. */
export function dedupeCandidates(jobs: CandidateJob[]): CandidateJob[] {
  const seen = new Set<string>();
  const out: CandidateJob[] = [];
  for (const j of jobs) {
    const urlKey = (j.apply_url || "").trim().toLowerCase();
    const tcKey = `${j.title}::${j.company}`.trim().toLowerCase();
    if ((urlKey && seen.has(urlKey)) || seen.has(tcKey)) continue;
    if (urlKey) seen.add(urlKey);
    seen.add(tcKey);
    out.push(j);
  }
  return out;
}

/**
 * Merge LLM fit scores onto real listings. Listings the model rated 0 /
 * irrelevant are dropped; unscored listings are kept (score unknown) so a
 * flaky scoring call never hides real jobs. Sorted strongest fit first.
 */
export function mergeFitScores(jobs: CandidateJob[], scores: FitScore[] | null, limit = 25): FoundJobOut[] {
  const byIndex = new Map<number, FitScore>();
  for (const s of scores ?? []) {
    if (s && Number.isInteger(s.i)) byIndex.set(s.i, s);
  }
  const merged = jobs.map((j, i) => {
    const s = byIndex.get(i);
    const raw = typeof s?.fit_score === "number" ? Math.round(s.fit_score) : undefined;
    const fit = raw === undefined ? undefined : Math.max(0, Math.min(3, raw));
    const fallbackSummary = j.description.replace(/\s+/g, " ").trim().slice(0, 220);
    return {
      job: {
        title: j.title,
        company: j.company,
        location: j.location || undefined,
        apply_url: j.apply_url || undefined,
        summary: (s?.summary && String(s.summary).trim()) || fallbackSummary || undefined,
        description: j.description ? j.description.trim().slice(0, MAX_DESCRIPTION_CHARS) : undefined,
        fit_score: fit && fit > 0 ? fit : undefined,
        fit_reason: s?.fit_reason ? String(s.fit_reason).trim() : undefined,
      } as FoundJobOut,
      rank: fit === undefined ? 1.5 : fit,
      i,
    };
  });
  return merged
    .filter((m) => m.rank > 0)
    .sort((a, b) => b.rank - a.rank || a.i - b.i)
    .slice(0, limit)
    .map((m) => m.job);
}
