import { describe, expect, it } from "vitest";
import { hasApplied, jobKey, matchesJobFilter, summarizePipeline } from "@/lib/mc-pipeline";

describe("summarizePipeline", () => {
  it("counts cards that moved past Applied as applied", () => {
    const s = summarizePipeline([
      { status: "applied" },
      { status: "interview" },
      { status: "offer" },
      { status: "viewed" },
      { status: "saved" },
    ]);
    expect(s.applied).toBe(4);
    expect(s.interviews).toBe(1);
    expect(s.offers).toBe(1);
    expect(s.saved).toBe(1);
    expect(s.total).toBe(5);
    expect(s.responseRate).toBe(50);
  });

  it("never reports a response rate above 100%", () => {
    const s = summarizePipeline([{ status: "interview" }, { status: "take_home" }, { status: "offer" }]);
    expect(s.responseRate).toBe(100);
  });

  it("treats rejected/withdrawn cards with applied_at as applied", () => {
    const s = summarizePipeline([
      { status: "rejected", applied_at: "2026-01-01T00:00:00Z" },
      { status: "rejected" },
      { status: "withdrawn", applied_at: "2026-01-02T00:00:00Z" },
    ]);
    expect(s.applied).toBe(2);
    expect(s.rejected).toBe(2);
    expect(s.responseRate).toBe(0);
  });

  it("returns null response rate for an empty board", () => {
    expect(summarizePipeline([]).responseRate).toBeNull();
  });
});

describe("hasApplied", () => {
  it("is false for pre-application stages without a timestamp", () => {
    expect(hasApplied({ status: "saved" })).toBe(false);
    expect(hasApplied({ status: "discovered" })).toBe(false);
    expect(hasApplied({ status: "hold" })).toBe(false);
  });
});

describe("jobKey", () => {
  it("normalizes case and whitespace", () => {
    expect(jobKey(" Acme  Corp ", "ML Engineer")).toBe(jobKey("acme corp", "ml   engineer"));
  });
});

describe("matchesJobFilter", () => {
  const job = { job_title: "Data Engineer", company: "Stripe", location: "Remote", notes: null };
  it("matches any field case-insensitively", () => {
    expect(matchesJobFilter(job, "stripe")).toBe(true);
    expect(matchesJobFilter(job, "REMOTE")).toBe(true);
    expect(matchesJobFilter(job, "")).toBe(true);
    expect(matchesJobFilter(job, "google")).toBe(false);
  });
});
