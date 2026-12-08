import { describe, expect, it } from "vitest";
import {
  computePipelineStats,
  isSessionTab,
  matchesJobQuery,
  parseCompTarget,
  parseList,
  shouldStampAppliedAt,
} from "@/lib/mc-collection";

describe("computePipelineStats", () => {
  it("returns zeros and a null response rate for an empty board", () => {
    const s = computePipelineStats([]);
    expect(s.total).toBe(0);
    expect(s.applied).toBe(0);
    expect(s.responseRate).toBeNull();
  });

  it("keeps counting cards as applied after they progress to interview/offer", () => {
    const s = computePipelineStats([
      { status: "applied" },
      { status: "interview" },
      { status: "take_home" },
      { status: "offer" },
      { status: "rejected" },
      { status: "saved" },
      { status: "discovered" },
    ]);
    expect(s.total).toBe(7);
    expect(s.applied).toBe(5);
    expect(s.interviewing).toBe(2);
    expect(s.offers).toBe(1);
    expect(s.rejected).toBe(1);
    expect(s.positiveResponses).toBe(3);
    expect(s.responseRate).toBe(60);
  });

  it("never reports a response rate above 100%", () => {
    const s = computePipelineStats([{ status: "interview" }, { status: "offer" }]);
    expect(s.applied).toBe(2);
    expect(s.responseRate).toBe(100);
  });

  it("counts withdrawn/hold cards as applied only if they have applied_at", () => {
    const s = computePipelineStats([
      { status: "withdrawn", applied_at: "2026-01-01T00:00:00Z" },
      { status: "hold", applied_at: null },
    ]);
    expect(s.applied).toBe(1);
  });

  it("ignores unknown statuses in the breakdown without crashing", () => {
    const s = computePipelineStats([{ status: "mystery" }]);
    expect(s.total).toBe(1);
    expect(s.byStatus.discovered).toBe(0);
  });
});

describe("shouldStampAppliedAt", () => {
  it("stamps when jumping straight to a post-application stage", () => {
    expect(shouldStampAppliedAt("interview", null)).toBe(true);
    expect(shouldStampAppliedAt("applied", undefined)).toBe(true);
  });
  it("does not overwrite an existing applied date or stamp pre-apply stages", () => {
    expect(shouldStampAppliedAt("offer", "2026-01-01")).toBe(false);
    expect(shouldStampAppliedAt("saved", null)).toBe(false);
    expect(shouldStampAppliedAt("withdrawn", null)).toBe(false);
  });
});

describe("parseList", () => {
  it("splits on commas and newlines, trims and de-duplicates case-insensitively", () => {
    expect(parseList(" ML Engineer, ml engineer,\nData Scientist ,, ")).toEqual(["ML Engineer", "Data Scientist"]);
  });
});

describe("parseCompTarget", () => {
  it("parses formatted numbers and rejects junk", () => {
    expect(parseCompTarget("$120,000")).toBe(120000);
    expect(parseCompTarget("")).toBeNull();
    expect(parseCompTarget("-5")).toBeNull();
    expect(parseCompTarget("abc")).toBeNull();
  });
});

describe("isSessionTab", () => {
  it("accepts known tabs only", () => {
    expect(isSessionTab("board")).toBe(true);
    expect(isSessionTab("bogus")).toBe(false);
    expect(isSessionTab(null)).toBe(false);
  });
});

describe("matchesJobQuery", () => {
  const job = { job_title: "Senior ML Engineer", company: "Acme", location: "Remote", notes: null };
  it("matches title, company, or location case-insensitively", () => {
    expect(matchesJobQuery(job, "acme")).toBe(true);
    expect(matchesJobQuery(job, "ml eng")).toBe(true);
    expect(matchesJobQuery(job, "remote")).toBe(true);
    expect(matchesJobQuery(job, "google")).toBe(false);
    expect(matchesJobQuery(job, "  ")).toBe(true);
  });
});
