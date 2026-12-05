import { describe, expect, it } from "vitest";
import { computePipelineStats, jobKey, matchesJobQuery, safeExternalUrl } from "@/lib/mc-collection";

describe("computePipelineStats", () => {
  it("counts cards that progressed past Applied as applied", () => {
    const stats = computePipelineStats([
      { status: "saved" },
      { status: "applied", applied_at: "2026-01-01" },
      { status: "interview", applied_at: "2026-01-01" },
      { status: "offer" },
      { status: "rejected", applied_at: "2026-01-02" },
      { status: "rejected" },
    ]);
    expect(stats.total).toBe(6);
    expect(stats.saved).toBe(1);
    expect(stats.applied).toBe(4);
    expect(stats.interviews).toBe(2);
    expect(stats.offers).toBe(1);
    expect(stats.rejected).toBe(2);
    expect(stats.interviewRate).toBe(50);
  });

  it("never reports an interview rate above 100%", () => {
    const stats = computePipelineStats([{ status: "interview" }, { status: "take_home" }, { status: "offer" }]);
    expect(stats.applied).toBe(3);
    expect(stats.interviewRate).toBe(100);
  });

  it("returns a null rate when nothing has been applied to", () => {
    expect(computePipelineStats([{ status: "saved" }]).interviewRate).toBeNull();
    expect(computePipelineStats([]).total).toBe(0);
  });
});

describe("safeExternalUrl", () => {
  it.each([
    ["https://boards.greenhouse.io/acme/jobs/1", "https://boards.greenhouse.io/acme/jobs/1"],
    ["stripe.com/jobs/123", "https://stripe.com/jobs/123"],
    ["  http://acme.co/apply  ", "http://acme.co/apply"],
    ["//jobs.lever.co/acme/1", "https://jobs.lever.co/acme/1"],
  ])("normalises %j", (input, expected) => {
    expect(safeExternalUrl(input)).toBe(expected);
  });

  it.each([null, undefined, "", "javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\tscript:alert(1)", "data:text/html,x", "ftp://acme.com/x", "not a url", "localhost"])(
    "rejects %j",
    (input) => {
      expect(safeExternalUrl(input)).toBeNull();
    },
  );
});

describe("jobKey", () => {
  it("ignores case and whitespace", () => {
    expect(jobKey(" Stripe ", "Senior  ML Engineer")).toBe(jobKey("stripe", "senior ml engineer"));
  });
});

describe("matchesJobQuery", () => {
  const job = { job_title: "ML Engineer", company: "Stripe", location: "Remote", notes: "referral from Sam" };
  it("matches every term across fields", () => {
    expect(matchesJobQuery(job, "stripe remote")).toBe(true);
    expect(matchesJobQuery(job, "referral")).toBe(true);
    expect(matchesJobQuery(job, "")).toBe(true);
    expect(matchesJobQuery(job, "google")).toBe(false);
  });
});
