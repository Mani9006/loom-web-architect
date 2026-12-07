import { describe, expect, it } from "vitest";
import {
  computePipelineStats,
  computeStatsBySession,
  matchesJobQuery,
  shouldStampAppliedAt,
} from "@/lib/mc-stats";

describe("computePipelineStats", () => {
  it("counts cards that moved past Applied as applied", () => {
    const stats = computePipelineStats([
      { status: "saved" },
      { status: "applied", applied_at: "2026-01-01" },
      { status: "interview", applied_at: "2026-01-02" },
      { status: "offer" },
      { status: "rejected", applied_at: "2026-01-03" },
    ]);
    expect(stats.total).toBe(5);
    expect(stats.applied).toBe(4);
    expect(stats.interviews).toBe(2);
    expect(stats.offers).toBe(1);
    expect(stats.rejected).toBe(1);
    expect(stats.responseRate).toBe(50);
  });

  it("never reports a response rate above 100%", () => {
    const stats = computePipelineStats([{ status: "interview" }, { status: "take_home" }, { status: "offer" }]);
    expect(stats.applied).toBe(3);
    expect(stats.responseRate).toBe(100);
  });

  it("treats on-hold cards with applied_at as applied", () => {
    const stats = computePipelineStats([{ status: "hold", applied_at: "2026-02-01" }, { status: "hold" }]);
    expect(stats.applied).toBe(1);
  });

  it("returns null response rate with no applications", () => {
    expect(computePipelineStats([{ status: "saved" }]).responseRate).toBeNull();
    expect(computePipelineStats([]).total).toBe(0);
  });

  it("ranks top companies case-insensitively", () => {
    const stats = computePipelineStats([
      { status: "saved", company: "Acme" },
      { status: "saved", company: "acme " },
      { status: "saved", company: "Globex" },
      { status: "saved", company: "" },
    ]);
    expect(stats.topCompanies).toEqual([
      { company: "Acme", count: 2 },
      { company: "Globex", count: 1 },
    ]);
  });
});

describe("computeStatsBySession", () => {
  it("gives every requested session an entry, even empty ones", () => {
    const map = computeStatsBySession(
      [
        { session_id: "a", status: "applied" },
        { session_id: "a", status: "saved" },
        { session_id: "x", status: "saved" },
      ],
      ["a", "b"],
    );
    expect(map.a.total).toBe(2);
    expect(map.a.applied).toBe(1);
    expect(map.b.total).toBe(0);
    expect(map.x).toBeUndefined();
  });
});

describe("shouldStampAppliedAt", () => {
  it("stamps when jumping to any post-apply column", () => {
    expect(shouldStampAppliedAt("interview", null)).toBe(true);
    expect(shouldStampAppliedAt("applied", undefined)).toBe(true);
  });
  it("does not stamp pre-apply columns or overwrite an existing date", () => {
    expect(shouldStampAppliedAt("saved", null)).toBe(false);
    expect(shouldStampAppliedAt("hold", null)).toBe(false);
    expect(shouldStampAppliedAt("offer", "2026-01-01")).toBe(false);
  });
});

describe("matchesJobQuery", () => {
  const job = { job_title: "Senior Engineer", company: "Acme", location: "Remote", notes: null };
  it("matches any field case-insensitively", () => {
    expect(matchesJobQuery(job, "acme")).toBe(true);
    expect(matchesJobQuery(job, "  REMOTE ")).toBe(true);
    expect(matchesJobQuery(job, "")).toBe(true);
    expect(matchesJobQuery(job, "designer")).toBe(false);
  });
});
