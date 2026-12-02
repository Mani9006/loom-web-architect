import { describe, expect, it } from "vitest";
import {
  computeCollectionStats,
  jobKey,
  matchesJobQuery,
  parseList,
  safeExternalUrl,
} from "@/lib/mc-collection";

describe("computeCollectionStats", () => {
  it("returns zeros and a null response rate for an empty board", () => {
    expect(computeCollectionStats([])).toEqual({
      total: 0,
      saved: 0,
      applied: 0,
      interviews: 0,
      offers: 0,
      rejected: 0,
      responseRate: null,
    });
  });

  it("counts cards that progressed past Applied as applications", () => {
    const stats = computeCollectionStats([
      { status: "applied", applied_at: "2026-01-01" },
      { status: "interview", applied_at: null },
      { status: "take_home", applied_at: null },
      { status: "offer", applied_at: null },
    ]);
    expect(stats.applied).toBe(4);
    expect(stats.interviews).toBe(2);
    expect(stats.offers).toBe(1);
    expect(stats.responseRate).toBe(75);
  });

  it("never reports a response rate above 100%", () => {
    const stats = computeCollectionStats([
      { status: "applied" },
      { status: "interview" },
      { status: "interview" },
      { status: "offer" },
    ]);
    expect(stats.responseRate).toBeLessThanOrEqual(100);
  });

  it("counts rejected cards as applied only when they have an applied_at", () => {
    const stats = computeCollectionStats([
      { status: "rejected", applied_at: "2026-01-02" },
      { status: "rejected", applied_at: null },
      { status: "saved" },
      { status: "discovered" },
    ]);
    expect(stats.total).toBe(4);
    expect(stats.saved).toBe(1);
    expect(stats.rejected).toBe(2);
    expect(stats.applied).toBe(1);
    expect(stats.responseRate).toBe(0);
  });
});

describe("safeExternalUrl", () => {
  it("accepts http and https URLs", () => {
    expect(safeExternalUrl("https://boards.greenhouse.io/acme/jobs/1")).toBe(
      "https://boards.greenhouse.io/acme/jobs/1",
    );
    expect(safeExternalUrl("  http://example.org/job  ")).toBe("http://example.org/job");
  });

  it("upgrades bare domains to https", () => {
    expect(safeExternalUrl("jobs.acme.com/123")).toBe("https://jobs.acme.com/123");
    expect(safeExternalUrl("//jobs.acme.com/x")).toBe("https://jobs.acme.com/x");
  });

  it("rejects dangerous or meaningless values", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("JavaScript:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(safeExternalUrl("not a url")).toBeNull();
    expect(safeExternalUrl("")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
    expect(safeExternalUrl(undefined)).toBeNull();
  });
});

describe("parseList", () => {
  it("splits on commas and newlines, trims, and drops duplicates", () => {
    expect(parseList("ML Engineer, ml engineer,\nData Scientist , ,")).toEqual([
      "ML Engineer",
      "Data Scientist",
    ]);
  });
});

describe("matchesJobQuery", () => {
  const job = { job_title: "Senior ML Engineer", company: "Acme", location: "Remote", notes: "referral from Sam" };

  it("matches every term across fields, case-insensitively", () => {
    expect(matchesJobQuery(job, "")).toBe(true);
    expect(matchesJobQuery(job, "acme ml")).toBe(true);
    expect(matchesJobQuery(job, "REMOTE referral")).toBe(true);
    expect(matchesJobQuery(job, "acme frontend")).toBe(false);
  });
});

describe("jobKey", () => {
  it("normalizes case and whitespace", () => {
    expect(jobKey(" Acme ", "ML Engineer")).toBe(jobKey("acme", "ml engineer "));
  });
});
