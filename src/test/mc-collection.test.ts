import { describe, it, expect } from "vitest";
import {
  computeSessionStats,
  jobDedupeKey,
  findDuplicateJob,
  filterBoardJobs,
  coerceSessionTab,
  toSafeHttpUrl,
} from "@/lib/mc-collection";

describe("computeSessionStats", () => {
  it("counts applications monotonically across later stages", () => {
    const stats = computeSessionStats(
      ["a", "b"],
      [
        { session_id: "a", status: "saved" },
        { session_id: "a", status: "applied" },
        { session_id: "a", status: "interview" },
        { session_id: "a", status: "take_home" },
        { session_id: "a", status: "offer" },
        { session_id: "a", status: "rejected" },
        { session_id: "x", status: "applied" },
      ],
    );
    expect(stats.a).toEqual({ discovered: 6, applied: 5, interviews: 2, offers: 1 });
    expect(stats.b).toEqual({ discovered: 0, applied: 0, interviews: 0, offers: 0 });
    expect(stats.x).toBeUndefined();
  });
});

describe("duplicate detection", () => {
  const board = [
    { company: "Acme, Inc.", job_title: "Senior Engineer", apply_url: "https://acme.com/jobs/1" },
    { company: "Globex", job_title: "PM", apply_url: null },
  ];

  it("normalizes punctuation and case", () => {
    expect(jobDedupeKey("Acme, Inc.", "Senior  Engineer")).toBe(jobDedupeKey("acme inc", "senior engineer"));
  });

  it("matches by apply URL first", () => {
    expect(findDuplicateJob(board, { company: "Other", title: "Other", apply_url: "https://acme.com/jobs/1" })).toBe(
      board[0],
    );
  });

  it("matches by company + title", () => {
    expect(findDuplicateJob(board, { company: "globex", title: "pm" })).toBe(board[1]);
    expect(findDuplicateJob(board, { company: "Globex", title: "Designer" })).toBeUndefined();
  });
});

describe("filterBoardJobs", () => {
  const jobs = [
    { job_title: "Frontend Engineer", company: "Acme", location: "Remote", notes: null },
    { job_title: "Data Scientist", company: "Globex", location: "NYC", notes: "referral from Sam" },
  ];
  it("returns all jobs on empty query", () => {
    expect(filterBoardJobs(jobs, "  ")).toHaveLength(2);
  });
  it("matches all terms across fields", () => {
    expect(filterBoardJobs(jobs, "acme remote")).toEqual([jobs[0]]);
    expect(filterBoardJobs(jobs, "referral")).toEqual([jobs[1]]);
    expect(filterBoardJobs(jobs, "acme nyc")).toEqual([]);
  });
});

describe("coerceSessionTab", () => {
  it("accepts known tabs and falls back otherwise", () => {
    expect(coerceSessionTab("board")).toBe("board");
    expect(coerceSessionTab("bogus")).toBe("discover");
    expect(coerceSessionTab(null)).toBe("discover");
  });
});

describe("toSafeHttpUrl", () => {
  it("adds https to bare domains", () => {
    expect(toSafeHttpUrl("linkedin.com/jobs/1")).toBe("https://linkedin.com/jobs/1");
    expect(toSafeHttpUrl("acme.com:8080/x")).toBe("https://acme.com:8080/x");
  });
  it("keeps valid http(s) URLs", () => {
    expect(toSafeHttpUrl(" https://acme.com/careers?id=2 ")).toBe("https://acme.com/careers?id=2");
  });
  it("rejects dangerous or junk values", () => {
    expect(toSafeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(toSafeHttpUrl("JaVaScRiPt:alert(1)")).toBeNull();
    expect(toSafeHttpUrl("data:text/html,hi")).toBeNull();
    expect(toSafeHttpUrl("not a url")).toBeNull();
    expect(toSafeHttpUrl("")).toBeNull();
    expect(toSafeHttpUrl(null)).toBeNull();
  });
});
