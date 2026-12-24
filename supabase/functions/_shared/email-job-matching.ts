// Decides which board card an inbound email belongs to, and whether it may
// move that card. Dependency-free so it can be unit tested under vitest.

export interface MatchableJob {
  id: string;
  company: string | null;
  job_title: string | null;
  status: string;
}

export interface EmailForMatching {
  subject: string;
  from: string;
  body: string;
}

export interface EmailJobMatch<T> {
  /** The email is about an application at a tracked company. */
  relevant: boolean;
  /** The card, or null when several cards fit and none stands out. */
  job: T | null;
}

/** Job boards mail digests naming many companies; only application receipts count. */
const JOB_BOARD_SENDER =
  /@(?:[\w-]+\.)*(?:linkedin|indeed|glassdoor|ziprecruiter|monster|dice|simplyhired|careerbuilder|wellfound|jobright)\.[a-z.]+/i;
const YOUR_APPLICATION = /\byour application\b|\byou applied\b|\bindeed application\b/i;
const APPLICATION_CONTEXT =
  /\b(?:applications?|applied|applying|candidates?|candidacy|interview\w*|recruit\w*|hiring|position|assessment|offer letter|coding challenge)\b/i;

const COMPANY_SUFFIX =
  /(?:\s+(?:incorporated|inc|llc|ltd|limited|corp|corporation|co|company|gmbh|plc|pbc))+$/;

/** Lowercase words separated by single spaces, so matches fall on word edges. */
function words(value: string): string {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['\u2018\u2019]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .trim();
}

function companyWords(company: string | null): string {
  const name = words(company || "");
  return name.replace(COMPANY_SUFFIX, "") || name;
}

const hasPhrase = (haystack: string, phrase: string) => !!phrase && ` ${haystack} `.includes(` ${phrase} `);

/** Hiring platforms send for every employer, so their domain names none. */
const ATS_DOMAIN =
  /(?:^|\.)(?:greenhouse(?:-mail)?|lever|ashbyhq|workday|myworkday(?:jobs)?|smartrecruiters|workable(?:mail)?|icims|jobvite|bamboohr|taleo)\.[a-z.]+$/;

const displayName = (from: string) => (from.includes("<") ? from.slice(0, from.indexOf("<")) : "");

/** Includes "bankofamerica" for careers@mail.bankofamerica.com. */
function senderDomainLabels(from: string): string[] {
  const domain = String(from || "").toLowerCase().match(/@([a-z0-9.-]+)/)?.[1] || "";
  if (ATS_DOMAIN.test(domain)) return [];
  return domain.split(".").slice(0, -1);
}

const IN_PROGRESS = new Set(["applied", "viewed", "interview", "take_home", "offer", "hold"]);

export function matchEmailToJob<T extends MatchableJob>(jobs: readonly T[], email: EmailForMatching): EmailJobMatch<T> {
  const none = { relevant: false, job: null };
  const text = `${email.subject}\n${email.body}`;
  if (JOB_BOARD_SENDER.test(email.from) && !YOUR_APPLICATION.test(text)) return none;

  const headline = words(`${email.subject} ${displayName(email.from)}`);
  const body = words(email.body);
  const labels = senderDomainLabels(email.from);
  const hasContext = APPLICATION_CONTEXT.test(text);

  const sameCompany = jobs.filter((job) => {
    const company = companyWords(job.company);
    if (company.length < 2) return false;
    if (labels.includes(company.replace(/ /g, "")) || hasPhrase(headline, company)) return true;
    // Names like "Target" or "Meta" are ordinary words, so a mention in the
    // body counts only in mail that is about an application.
    return company.length >= 3 && hasContext && hasPhrase(body, company);
  });
  // A title alone never matches: "Software Engineer" is in every job digest.
  if (sameCompany.length === 0) return none;
  if (sameCompany.length === 1) return { relevant: true, job: sameCompany[0] };

  const everything = `${headline} ${body}`;
  const titled = sameCompany.filter((job) => hasPhrase(everything, words(job.job_title || "")));
  // "Senior Data Engineer" beats "Data Engineer" when both appear.
  const longest = Math.max(0, ...titled.map((job) => words(job.job_title || "").length));
  let candidates = titled.length
    ? titled.filter((job) => words(job.job_title || "").length === longest)
    : sameCompany;
  if (candidates.length > 1) {
    const inProgress = candidates.filter((job) => IN_PROGRESS.has(job.status));
    if (inProgress.length > 0) candidates = inProgress;
  }
  return { relevant: true, job: candidates.length === 1 ? candidates[0] : null };
}

// Funnel order for automatic moves; drags on the board are unrestricted.
const STATUS_RANK: Record<string, number> = {
  discovered: 0, saved: 1, applied: 2, viewed: 3, hold: 3, interview: 4, take_home: 5, offer: 6, rejected: 6,
};

/** Whether an email may move a card, so a late receipt can't undo progress. */
export function isForwardStatusMove(from: string, to: string): boolean {
  if (from === to) return false;
  // The user ended this application; mail must not reopen it.
  if (from === "withdrawn") return false;
  if (to === "rejected" || to === "offer") return true;
  return (STATUS_RANK[to] ?? 0) > (STATUS_RANK[from] ?? -1);
}

/** Card fields for an automatic move. Any employer reply implies an
 *  application, so a missing applied date is filled in. */
export function emailStatusUpdate(
  job: { applied_at?: string | null },
  status: string,
  receivedAt: string,
): { status: string; applied_at?: string } {
  return job.applied_at ? { status } : { status, applied_at: receivedAt };
}

const ENTITIES: Record<string, string> = {
  nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'",
  rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "-", mdash: "-",
};

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
  });
}

/** Plain text of an email body. Block breaks become newlines so headings and
 *  buttons are not read as part of the next sentence. */
export function normalizeEmailBody(value: string): string {
  return decodeEntities(
    String(value || "")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<(?:br|\/p|\/div|\/li|\/tr|\/h[1-6])\b[^>]*>/gi, "\u0001")
      .replace(/<[^>]+>/g, " "),
  )
    // Plain-text mail hard-wraps lines, so only blank lines end a block.
    .replace(/\r?\n[ \t]*(?:\r?\n)+/g, "\u0001")
    .replace(/\s+/g, " ")
    .replace(/ ?\u0001[ \u0001]*/g, "\n")
    .trim()
    .slice(0, 12_000);
}
