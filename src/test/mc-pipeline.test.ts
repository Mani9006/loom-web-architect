import { describe, expect, it } from "vitest";
import {
  computePipelineStats,
  hasApplied,
  jobIdentityKey,
  matchesJobQuery,
  normalizeSessionTab,
  topCompanies,
} from "@/lib/mc-pipeline";

describe("computePipelineStats", () => {
  it("counts progressed cards as applied so response rate never exceeds 100%", () => {
    const stats = computePipelineStats([
      { status: "applied" },
      { status: "interview" },
      { status: "take_home" },
      { status: "offer" },
    ]);
    expect(stats.applied).toBe(4);
    expect(stats.interviews).toBe(3);
    expect(stats.responseRate).toBe(75);
  });

  it("only counts rejected cards as applied when applied_at is known", () => {
    const stats = computePipelineStats([
      { status: "rejected", applied_at: "2026-01-01T00:00:00Z" },
      { status: "rejected", applied_at: null },
      { status: "saved" },
    ]);
    expect(stats.applied).toBe(1);
    expect(stats.rejected).toBe(2);
    expect(stats.saved).toBe(1);
    expect(stats.responseRate).toBe(0);
  });

  it("returns null response rate with no applications", () => {
    expect(computePipelineStats([]).responseRate).toBeNull();
    expect(computePipelineStats([{ status: "saved" }]).responseRate).toBeNull();
  });
});

describe("helpers", () => {
  it("hasApplied", () => {
    expect(hasApplied({ status: "viewed" })).toBe(true);
    expect(hasApplied({ status: "hold" })).toBe(false);
  });

  it("topCompanies groups case-insensitively", () => {
    expect(
      topCompanies([{ status: "saved", company: "Acme" }, { status: "saved", company: "acme " }, { status: "saved", company: "Beta" }]),
    ).toEqual([
      { company: "Acme", count: 2 },
      { company: "Beta", count: 1 },
    ]);
  });

  it("matchesJobQuery", () => {
    const job = { job_title: "ML Engineer", company: "Acme", location: "Remote", notes: null };
    expect(matchesJobQuery(job, "")).toBe(true);
    expect(matchesJobQuery(job, "acme")).toBe(true);
    expect(matchesJobQuery(job, "remote")).toBe(true);
    expect(matchesJobQuery(job, "google")).toBe(false);
  });

  it("jobIdentityKey normalizes whitespace and case", () => {
    expect(jobIdentityKey(" Acme ", "ML  Engineer")).toBe(jobIdentityKey("acme", "ml engineer"));
  });

  it("normalizeSessionTab falls back to discover", () => {
    expect(normalizeSessionTab("board")).toBe("board");
    expect(normalizeSessionTab("bogus")).toBe("discover");
    expect(normalizeSessionTab(null)).toBe("discover");
  });
});
