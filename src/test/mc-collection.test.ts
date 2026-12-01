import { describe, it, expect } from "vitest";
import {
  safeExternalUrl,
  normalizeUserUrl,
  computeFunnel,
  matchesJobQuery,
  jobDedupKey,
  impliesApplied,
} from "@/lib/mc-collection";

describe("safeExternalUrl", () => {
  it("allows http and https", () => {
    expect(safeExternalUrl("https://jobs.example.com/1")).toBe("https://jobs.example.com/1");
    expect(safeExternalUrl(" http://example.com ")).toBe("http://example.com/");
  });
  it("rejects script and data URLs", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("JaVaScRiPt:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
  });
  it("rejects empty and relative values", () => {
    expect(safeExternalUrl(null)).toBeNull();
    expect(safeExternalUrl("")).toBeNull();
    expect(safeExternalUrl("/jobs/1")).toBeNull();
  });
});

describe("normalizeUserUrl", () => {
  it("adds https to bare hosts", () => {
    expect(normalizeUserUrl("linkedin.com/jobs/view/1")).toBe("https://linkedin.com/jobs/view/1");
  });
  it("keeps valid URLs and allows empty", () => {
    expect(normalizeUserUrl("https://a.co/x")).toBe("https://a.co/x");
    expect(normalizeUserUrl("   ")).toBe("");
  });
  it("rejects unsafe or junk input", () => {
    expect(normalizeUserUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUserUrl("not a url")).toBeNull();
    expect(normalizeUserUrl("foo")).toBeNull();
  });
});

describe("computeFunnel", () => {
  it("counts applications cumulatively as cards move forward", () => {
    const f = computeFunnel([
      { status: "saved" },
      { status: "applied", applied_at: "2026-01-01" },
      { status: "interview", applied_at: "2026-01-01" },
      { status: "offer", applied_at: "2026-01-01" },
      { status: "rejected", applied_at: "2026-01-01" },
      { status: "rejected" },
    ]);
    expect(f.total).toBe(6);
    expect(f.saved).toBe(1);
    expect(f.applied).toBe(4);
    expect(f.interviews).toBe(2);
    expect(f.offers).toBe(1);
    expect(f.rejected).toBe(2);
    expect(f.responseRate).toBe(50);
  });
  it("never exceeds 100% even without applied_at", () => {
    const f = computeFunnel([{ status: "interview" }, { status: "offer" }]);
    expect(f.applied).toBe(2);
    expect(f.responseRate).toBe(100);
  });
  it("returns null rate with no applications", () => {
    expect(computeFunnel([{ status: "saved" }]).responseRate).toBeNull();
  });
});

describe("matchesJobQuery / jobDedupKey / impliesApplied", () => {
  const job = { job_title: "ML Engineer", company: "Acme", location: "Remote", notes: "referral" };
  it("matches any field case-insensitively", () => {
    expect(matchesJobQuery(job, "acme")).toBe(true);
    expect(matchesJobQuery(job, "REMOTE")).toBe(true);
    expect(matchesJobQuery(job, "referral")).toBe(true);
    expect(matchesJobQuery(job, "")).toBe(true);
    expect(matchesJobQuery(job, "google")).toBe(false);
  });
  it("normalizes dedup keys", () => {
    expect(jobDedupKey(" Acme ", "ML Engineer")).toBe(jobDedupKey("acme", "ml engineer"));
  });
  it("knows which statuses imply an application", () => {
    expect(impliesApplied("interview")).toBe(true);
    expect(impliesApplied("saved")).toBe(false);
    expect(impliesApplied("rejected")).toBe(false);
  });
});
