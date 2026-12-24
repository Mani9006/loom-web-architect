// Deterministic (regex) classification of job-application emails for
// mc-gmail-poll. Kept dependency-free so it can be unit tested under vitest.
//
// A result here moves the user's board card and may email them, so anything
// ambiguous returns null and is left to the LLM classifier.
//
// Two traps shape the rules:
//  - Rejections contain interview/offer words ("thank you for interviewing",
//    "move forward with other candidates"), so rejection wording is first.
//  - Routine receipts describe outcomes that have not happened ("if you are
//    not selected, keep an eye on our jobs page", "if your profile is a match
//    we will schedule an interview"), so hypothetical sentences are ignored.

export type DeterministicEmailClass =
  | "offer"
  | "interview_invite"
  | "take_home"
  | "reject"
  | "confirmation";

export interface DeterministicClassifiedEmail {
  classification: DeterministicEmailClass;
  confidence: number;
  summary: string;
  next_action?: string;
}

const HYPOTHETICAL_SENTENCE =
  /\b(?:if|should|once|whether|in the event)\b.{0,160}\b(?:selected|shortlisted|chosen|successful|match(?:es)?|(?:good|right|strong|potential|a) fit|suitable|qualif\w+|align\w*|mov(?:e|ing) forward|proceed|next steps?)\b|\b(?:selected|shortlisted|successful|qualified) (?:candidates|applicants)\b/;

const REJECT_PATTERN =
  /not (?:be )?(?:moving|proceeding) forward|not (?:to )?move forward|(?:with|pursue|pursuing) (?:other|another) (?:candidates?|applicants?)|other candidates (?:who|whose)|will not (?:be )?proceed|(?:were|was|been|are) not selected|no longer under consideration/;
// "Unfortunately" alone is weak: reschedules and offers use it too.
const WEAK_REJECT_PATTERN = /unfortunately/;
const OFFER_PATTERN =
  /pleased to (?:offer you|extend (?:you )?(?:an|this|the) offer)|your offer letter|offer letter (?:is )?attached|extend(?:ing)? (?:you )?(?:an|this|the|a formal) offer|(?:decided|chosen) to (?:move forward with|extend) (?:you )?(?:an|a formal|the) offer/;
const INTERVIEW_INVITE_PATTERN =
  /(?:invit\w+|schedul\w+|book|arrang\w+|set up|availab\w+|confirm\w*|like to|would love to)\b.{0,60}\binterview\b|\binterview (?:invitation|invite|request|confirmation|scheduled|is scheduled|has been scheduled)|schedule (?:a|your) (?:call|conversation)|availability for (?:a|the) call/;
const TAKE_HOME_PATTERN =
  /\btake[- ]?home\b|coding (?:test|challenge|assessment)|technical assessment|complete (?:the|this|your|an|our) (?:\w+ )?assessment|\b(?:hackerrank|codility|codesignal|karat|hirevue)\b|online assessment|assessment invitation|test invitation|aptitude test/;
/** The assessment or interview already happened, so nothing is requested. */
const ALREADY_DONE_PATTERN =
  /(?:thank you|thanks) for (?:completing|submitting|taking|interviewing)|received your (?:\w+ )?(?:assessment|test|submission)/;
const CONFIRMATION_PATTERN =
  /application (?:has been |was )?(?:successfully )?(?:received|submitted|sent)|(?:thank you|thanks) for (?:applying|your application)|(?:we(?:'ve| have)? |have )received your application/;

export function deterministicClassification(text: string): DeterministicClassifiedEmail | null {
  const value = String(text || "")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((sentence) => !HYPOTHETICAL_SENTENCE.test(sentence))
    .join("\n");

  if (REJECT_PATTERN.test(value)) {
    return { classification: "reject", confidence: 0.93, summary: "Application was not selected" };
  }
  if (WEAK_REJECT_PATTERN.test(value)) {
    if (OFFER_PATTERN.test(value) || /interview/.test(value) || TAKE_HOME_PATTERN.test(value)) return null;
    return { classification: "reject", confidence: 0.93, summary: "Application was not selected" };
  }
  if (OFFER_PATTERN.test(value)) {
    return { classification: "offer", confidence: 0.96, summary: "Offer received", next_action: "Review the offer details and response deadline." };
  }
  if (ALREADY_DONE_PATTERN.test(value)) return null;
  if (INTERVIEW_INVITE_PATTERN.test(value)) {
    return { classification: "interview_invite", confidence: 0.92, summary: "Interview invitation received", next_action: "Confirm availability and prepare for the conversation." };
  }
  if (TAKE_HOME_PATTERN.test(value)) {
    return { classification: "take_home", confidence: 0.92, summary: "Assessment requested", next_action: "Review the instructions and completion deadline." };
  }
  if (CONFIRMATION_PATTERN.test(value)) {
    return { classification: "confirmation", confidence: 0.94, summary: "Application received" };
  }
  return null;
}
