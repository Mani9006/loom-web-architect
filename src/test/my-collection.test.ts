import { describe, expect, it } from "vitest";
import {
  computePipelineStats,
  isSessionTab,
  jobKey,
  matchesJobQuery,
  parseCompTarget,
  parseListInput,
  safeExternalUrl,
} from "@/lib/my-collection";

describe("computePipelineStats", () => {
  it("counts cards that moved past Applied as applied", () => {
    const stats = computePipelineStats([
      { status: "applied" },
      { status: "interview" },
      { status: "take_home" },
      { status: "offer" },
      { status: "saved" },
    ]);
    expect(stats.applied).toBe(4);
    expect(stats.interviewing).toBe(2);
    expect(stats.offers).toBe(1);
    expect(stats.responseRate).toBe(75);
  });

  it("never reports a response rate above 100%", () => {
    const stats = computePipelineStats([{ status: "interview" }, { status: "interview" }, { status: "offer" }]);
    expect(stats.responseRate).toBe(100);
  });

  it("counts rejected or withdrawn cards with an applied_at date as applied", () => {
    const stats = computePipelineStats([
      { status: "rejected", applied_at: "2026-01-01T00:00:00Z" },
      { status: "rejected", applied_at: null },
      { status: "withdrawn", applied_at: "2026-01-02T00:00:00Z" },
    ]);
    expect(stats.applied).toBe(2);
    expect(stats.rejected).toBe(2);
    expect(stats.responseRate).toBe(0);
  });

  it("returns null response rate when nothing was applied", () => {
    const stats = computePipelineStats([{ status: "saved" }, { status: "discovered" }]);
    expect(stats.total).toBe(2);
    expect(stats.saved).toBe(1);
    expect(stats.responseRate).toBeNull();
    expect(stats.byStatus).toEqual({ saved: 1, discovered: 1 });
  });
});

describe("parseListInput", () => {
  it("splits on commas, newlines and semicolons and dedupes case-insensitively", () => {
    expect(parseListInput("ML Engineer, ml engineer\nData  Scientist; ,  ")).toEqual([
      "ML Engineer",
      "Data Scientist",
    ]);
  });
  it("returns empty array for blank input", () => {
    expect(parseListInput("   ")).toEqual([]);
  });
});

describe("parseCompTarget", () => {
  it.each([
    ["120000", 120000],
    ["$120,000", 120000],
    ["150k", 150000],
    ["", null],
    ["abc", null],
    ["-5", null],
    ["0", null],
  ])("parses %s", (input, expected) => {
    expect(parseCompTarget(input)).toBe(expected);
  });
});

describe("jobKey / matchesJobQuery / isSessionTab", () => {
  it("normalizes case and whitespace", () => {
    expect(jobKey(" Acme  Corp", "ML Engineer ")).toBe(jobKey("acme corp", "ml engineer"));
  });
  it("matches title, company, location or notes", () => {
    const job = { job_title: "ML Engineer", company: "Acme", location: "Remote", notes: "referral from Sam" };
    expect(matchesJobQuery(job, "acme")).toBe(true);
    expect(matchesJobQuery(job, "remote")).toBe(true);
    expect(matchesJobQuery(job, "referral")).toBe(true);
    expect(matchesJobQuery(job, "google")).toBe(false);
    expect(matchesJobQuery(job, "  ")).toBe(true);
  });
  it("validates tab names", () => {
    expect(isSessionTab("board")).toBe(true);
    expect(isSessionTab("nope")).toBe(false);
    expect(isSessionTab(null)).toBe(false);
  });
});

describe("safeExternalUrl", () => {
  it("keeps http(s) links", () => {
    expect(safeExternalUrl("https://jobs.example.com/123")).toBe("https://jobs.example.com/123");
  });
  it("adds https to bare domains", () => {
    expect(safeExternalUrl("boards.greenhouse.io/acme/jobs/1")).toBe("https://boards.greenhouse.io/acme/jobs/1");
  });
  it("rejects dangerous or invalid schemes", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl(" JavaScript:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,hi")).toBeNull();
    expect(safeExternalUrl("not a url")).toBeNull();
    expect(safeExternalUrl("")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});
