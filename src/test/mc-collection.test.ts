import { describe, expect, it } from "vitest";
import {
  computeSessionFunnel,
  dedupeJobs,
  jobKey,
  matchesJobQuery,
  parseCommaList,
  parseCompTarget,
  parseFitScore,
  preserveLinePrefix,
  safeExternalUrl,
  safeFileName,
  sortByFit,
} from "@/lib/mc-collection";

describe("computeSessionFunnel", () => {
  it("counts cards that moved past Applied as applications", () => {
    const funnel = computeSessionFunnel([
      { status: "saved" },
      { status: "applied" },
      { status: "interview" },
      { status: "offer" },
      { status: "rejected", applied_at: "2026-01-01T00:00:00Z" },
      { status: "rejected" },
    ]);
    expect(funnel).toEqual({
      total: 6,
      saved: 1,
      applied: 4,
      interviews: 2,
      offers: 1,
      rejected: 2,
      responseRate: 50,
    });
  });

  it("never reports a response rate above 100%", () => {
    const funnel = computeSessionFunnel([{ status: "interview" }, { status: "take_home" }]);
    expect(funnel.applied).toBe(2);
    expect(funnel.responseRate).toBe(100);
  });

  it("returns a null response rate when nothing was applied to", () => {
    expect(computeSessionFunnel([{ status: "saved" }]).responseRate).toBeNull();
    expect(computeSessionFunnel([]).total).toBe(0);
  });
});

describe("safeExternalUrl", () => {
  it("accepts http(s) URLs", () => {
    expect(safeExternalUrl("https://boards.greenhouse.io/x/jobs/1")).toBe("https://boards.greenhouse.io/x/jobs/1");
    expect(safeExternalUrl("  http://example.com  ")).toBe("http://example.com/");
  });

  it("adds https to bare domains", () => {
    expect(safeExternalUrl("stripe.com/jobs/123")).toBe("https://stripe.com/jobs/123");
    expect(safeExternalUrl("//example.com/a")).toBe("https://example.com/a");
  });

  it("rejects dangerous or meaningless values", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("JavaScript:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,hi")).toBeNull();
    expect(safeExternalUrl("not a url")).toBeNull();
    expect(safeExternalUrl("")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});

describe("job identity helpers", () => {
  it("normalizes case and whitespace in job keys", () => {
    expect(jobKey(" Stripe ", "Senior  ML Engineer")).toBe(jobKey("stripe", "senior ml engineer"));
  });

  it("dedupes jobs by company and title", () => {
    const jobs = dedupeJobs([
      { company: "A", title: "Eng" },
      { company: "a", title: "eng " },
      { company: "B", title: "Eng" },
    ]);
    expect(jobs).toHaveLength(2);
  });
});

describe("parseFitScore / sortByFit", () => {
  it("coerces strings and clamps to 1-3", () => {
    expect(parseFitScore("3")).toBe(3);
    expect(parseFitScore(2.4)).toBe(2);
    expect(parseFitScore(7)).toBe(3);
    expect(parseFitScore(0)).toBe(1);
    expect(parseFitScore("strong")).toBeUndefined();
    expect(parseFitScore(undefined)).toBeUndefined();
  });

  it("sorts strongest fits first and keeps order for ties", () => {
    const sorted = sortByFit([
      { id: "a", fit_score: 1 },
      { id: "b" },
      { id: "c", fit_score: 3 },
      { id: "d", fit_score: 3 },
    ]);
    expect(sorted.map((j) => j.id)).toEqual(["c", "d", "a", "b"]);
  });
});

describe("form parsing", () => {
  it("parses comma lists without blanks or duplicates", () => {
    expect(parseCommaList("ML Engineer, , ml engineer,Data Scientist\nRemote")).toEqual([
      "ML Engineer",
      "Data Scientist",
      "Remote",
    ]);
  });

  it("parses compensation in common formats", () => {
    expect(parseCompTarget("120000")).toBe(120000);
    expect(parseCompTarget("$150,000")).toBe(150000);
    expect(parseCompTarget("180k")).toBe(180000);
    expect(parseCompTarget("")).toBeNull();
    expect(parseCompTarget("-5")).toBeNull();
    expect(parseCompTarget("lots")).toBeNull();
  });
});

describe("matchesJobQuery", () => {
  const job = { job_title: "Senior ML Engineer", company: "Stripe", location: "Remote", notes: "referral from Sam" };
  it("matches every term across fields", () => {
    expect(matchesJobQuery(job, "")).toBe(true);
    expect(matchesJobQuery(job, "stripe remote")).toBe(true);
    expect(matchesJobQuery(job, "referral")).toBe(true);
    expect(matchesJobQuery(job, "stripe onsite")).toBe(false);
  });
});

describe("safeFileName", () => {
  it("strips characters that break downloads", () => {
    expect(safeFileName("Stripe / ML: Engineer?")).toBe("Stripe ML Engineer");
    expect(safeFileName("...")).toBe("resume");
  });
});

describe("preserveLinePrefix", () => {
  it("keeps bullets and indentation the AI dropped", () => {
    expect(preserveLinePrefix("  - Built a thing", "Shipped a faster thing")).toBe("  - Shipped a faster thing");
    expect(preserveLinePrefix("1. Did X", "Did Y")).toBe("1. Did Y");
  });

  it("does not double up markers the AI kept", () => {
    expect(preserveLinePrefix("- Built a thing", "- Shipped it")).toBe("- Shipped it");
    expect(preserveLinePrefix("  * Built", "- Shipped")).toBe("  - Shipped");
  });

  it("leaves plain lines alone", () => {
    expect(preserveLinePrefix("Summary line", "  Better summary ")).toBe("Better summary");
  });
});
