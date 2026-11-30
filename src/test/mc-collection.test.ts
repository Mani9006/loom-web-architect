import { describe, expect, it } from "vitest";
import {
  computePipelineStats,
  formatRelativeTime,
  hasApplied,
  matchesJobQuery,
  normalizeSessionTab,
  parseCommaList,
  parseCompTarget,
  shouldStampAppliedAt,
} from "@/lib/mc-collection";
import { toSafeExternalUrl } from "@/lib/job-url";

describe("mc-collection pipeline stats", () => {
  it("counts cards that moved past Applied as applied", () => {
    const stats = computePipelineStats([
      { status: "discovered" },
      { status: "saved" },
      { status: "applied" },
      { status: "interview" },
      { status: "take_home" },
      { status: "offer" },
      { status: "rejected" },
      { status: "hold", applied_at: "2026-01-01T00:00:00Z" },
      { status: "hold" },
    ]);
    expect(stats.total).toBe(9);
    expect(stats.applied).toBe(6);
    expect(stats.interviews).toBe(3);
    expect(stats.offers).toBe(1);
    expect(stats.rejected).toBe(1);
    expect(stats.byStatus.hold).toBe(2);
    expect(stats.responseRate).toBe(50);
    expect(stats.active).toBe(4);
  });

  it("never reports a response rate above 100% and is null with no applications", () => {
    expect(computePipelineStats([{ status: "saved" }]).responseRate).toBeNull();
    expect(computePipelineStats([{ status: "offer" }]).responseRate).toBe(100);
  });

  it("hasApplied ignores pre-apply stages", () => {
    expect(hasApplied({ status: "saved" })).toBe(false);
    expect(hasApplied({ status: "withdrawn" })).toBe(false);
    expect(hasApplied({ status: "withdrawn", applied_at: "2026-01-01" })).toBe(true);
  });

  it("stamps applied_at for post-apply moves", () => {
    expect(shouldStampAppliedAt("interview")).toBe(true);
    expect(shouldStampAppliedAt("saved")).toBe(false);
    expect(shouldStampAppliedAt("rejected")).toBe(false);
  });
});

describe("mc-collection parsing", () => {
  it("parses and de-duplicates comma lists", () => {
    expect(parseCommaList(" ML Engineer,ml engineer , Data  Scientist\nRemote,,")).toEqual([
      "ML Engineer",
      "Data Scientist",
      "Remote",
    ]);
  });

  it("parses comp targets", () => {
    expect(parseCompTarget("")).toBeNull();
    expect(parseCompTarget("$120,000")).toBe(120000);
    expect(parseCompTarget("-5")).toBeNull();
    expect(parseCompTarget("abc")).toBeNull();
  });

  it("normalizes tab names", () => {
    expect(normalizeSessionTab("board")).toBe("board");
    expect(normalizeSessionTab("bogus")).toBeNull();
    expect(normalizeSessionTab(null)).toBeNull();
  });

  it("filters board cards by query", () => {
    const job = { job_title: "Staff Engineer", company: "Acme", location: "Remote", notes: null };
    expect(matchesJobQuery(job, "")).toBe(true);
    expect(matchesJobQuery(job, "acme")).toBe(true);
    expect(matchesJobQuery(job, "remote")).toBe(true);
    expect(matchesJobQuery(job, "google")).toBe(false);
  });

  it("formats relative time", () => {
    const now = new Date("2026-11-30T12:00:00Z");
    expect(formatRelativeTime("2026-11-30T11:59:50Z", now)).toBe("just now");
    expect(formatRelativeTime("2026-11-30T11:00:00Z", now)).toBe("1h ago");
    expect(formatRelativeTime("2026-11-29T12:00:00Z", now)).toBe("yesterday");
    expect(formatRelativeTime("2026-11-25T12:00:00Z", now)).toBe("5 days ago");
  });
});

describe("toSafeExternalUrl", () => {
  it.each([
    ["https://jobs.lever.co/acme/123", "https://jobs.lever.co/acme/123"],
    ["jobs.lever.co/acme/123", "https://jobs.lever.co/acme/123"],
    ["  http://acme.com/careers/1 ", "http://acme.com/careers/1"],
  ])("accepts %s", (input, expected) => {
    expect(toSafeExternalUrl(input)).toBe(expected);
  });

  it.each([null, undefined, "", "javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "mailto:a@b.com", "not a url", "http://localhost"])(
    "rejects %s",
    (input) => {
      expect(toSafeExternalUrl(input as string | null | undefined)).toBeNull();
    },
  );
});
