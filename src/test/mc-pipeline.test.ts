import { describe, expect, it } from "vitest";
import { matchesJobQuery, safeExternalUrl, summarizePipeline } from "@/lib/mc-pipeline";

describe("summarizePipeline", () => {
  it("counts jobs past the Applied column as applied", () => {
    const s = summarizePipeline([
      { status: "discovered" },
      { status: "saved" },
      { status: "applied" },
      { status: "interview" },
      { status: "offer" },
      { status: "rejected", applied_at: "2026-01-01T00:00:00Z" },
      { status: "rejected" },
    ]);
    expect(s.total).toBe(7);
    expect(s.applied).toBe(4);
    expect(s.interviews).toBe(2);
    expect(s.offers).toBe(1);
    expect(s.rejected).toBe(2);
    expect(s.responseRate).toBe(50);
  });

  it("never reports a response rate above 100%", () => {
    const s = summarizePipeline([{ status: "interview" }, { status: "take_home" }, { status: "offer" }]);
    expect(s.applied).toBe(3);
    expect(s.responseRate).toBe(100);
  });

  it("returns null response rate with no applications", () => {
    const s = summarizePipeline([{ status: "saved" }]);
    expect(s.responseRate).toBeNull();
    expect(s.byStatus.saved).toBe(1);
  });

  it("ignores unknown statuses in the breakdown", () => {
    const s = summarizePipeline([{ status: "mystery" }]);
    expect(s.total).toBe(1);
    expect(Object.values(s.byStatus).reduce((a, b) => a + b, 0)).toBe(0);
  });
});

describe("matchesJobQuery", () => {
  const job = { job_title: "Senior ML Engineer", company: "Acme", location: "Remote", notes: null };
  it("matches every term across fields", () => {
    expect(matchesJobQuery(job, "ml acme")).toBe(true);
    expect(matchesJobQuery(job, "  ")).toBe(true);
    expect(matchesJobQuery(job, "ml google")).toBe(false);
  });
});

describe("safeExternalUrl", () => {
  it("accepts http(s) and bare domains", () => {
    expect(safeExternalUrl("https://jobs.example.com/1")).toBe("https://jobs.example.com/1");
    expect(safeExternalUrl("jobs.example.com/1")).toBe("https://jobs.example.com/1");
  });
  it("rejects script and other schemes", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,hi")).toBeNull();
    expect(safeExternalUrl("")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});
