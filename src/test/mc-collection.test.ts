import { describe, expect, it } from "vitest";
import {
  computeSessionFunnel,
  filterJobs,
  jobKey,
  parseCompTarget,
  parseList,
  profileList,
  safeExternalUrl,
} from "@/lib/mc-collection";

describe("computeSessionFunnel", () => {
  it("keeps cards that progressed past applied in the applied count", () => {
    const f = computeSessionFunnel([
      { status: "applied" },
      { status: "interview" },
      { status: "offer" },
      { status: "saved" },
      { status: "discovered" },
    ]);
    expect(f.total).toBe(5);
    expect(f.applied).toBe(3);
    expect(f.interviews).toBe(2);
    expect(f.offers).toBe(1);
    expect(f.saved).toBe(1);
    expect(f.responseRate).toBe(67);
  });

  it("counts rejected cards as applied only when they have applied_at", () => {
    const f = computeSessionFunnel([
      { status: "rejected", applied_at: "2026-01-01T00:00:00Z" },
      { status: "rejected", applied_at: null },
    ]);
    expect(f.applied).toBe(1);
    expect(f.rejected).toBe(2);
  });

  it("never exceeds 100% response rate", () => {
    const f = computeSessionFunnel([{ status: "interview" }, { status: "offer" }]);
    expect(f.responseRate).toBe(100);
  });

  it("returns null response rate when nothing applied", () => {
    expect(computeSessionFunnel([]).responseRate).toBeNull();
  });
});

describe("safeExternalUrl", () => {
  it("accepts http(s) URLs", () => {
    expect(safeExternalUrl("https://stripe.com/jobs/1")).toBe("https://stripe.com/jobs/1");
  });
  it("adds https to bare domains", () => {
    expect(safeExternalUrl("stripe.com/jobs/1")).toBe("https://stripe.com/jobs/1");
  });
  it("rejects dangerous schemes and junk", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("JaVaScRiPt:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,hi")).toBeNull();
    expect(safeExternalUrl("not a url")).toBeNull();
    expect(safeExternalUrl("")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});

describe("jobKey", () => {
  it("normalizes case and whitespace", () => {
    expect(jobKey(" Stripe ", "Senior  ML Engineer")).toBe(jobKey("stripe", "senior ml engineer"));
  });
});

describe("filterJobs", () => {
  const jobs = [
    { job_title: "ML Engineer", company: "Stripe", location: "Remote" },
    { job_title: "Data Scientist", company: "Acme", location: "NYC", notes: "referral from Sam" },
  ];
  it("matches all terms across fields", () => {
    expect(filterJobs(jobs, "stripe remote")).toHaveLength(1);
    expect(filterJobs(jobs, "referral")).toHaveLength(1);
    expect(filterJobs(jobs, "  ")).toHaveLength(2);
    expect(filterJobs(jobs, "google")).toHaveLength(0);
  });
});

describe("parseList / parseCompTarget / profileList", () => {
  it("splits and de-dupes lists", () => {
    expect(parseList("ML Engineer, ml engineer,\nData Scientist, ")).toEqual(["ML Engineer", "Data Scientist"]);
  });
  it("parses comp targets", () => {
    expect(parseCompTarget("120000")).toBe(120000);
    expect(parseCompTarget("$120,000")).toBe(120000);
    expect(parseCompTarget("150k")).toBe(150000);
    expect(parseCompTarget("")).toBeNull();
    expect(parseCompTarget("-5")).toBeNull();
    expect(parseCompTarget("abc")).toBeNull();
  });
  it("reads string arrays defensively", () => {
    expect(profileList({ target_roles: ["a", 1, "b"] }, "target_roles")).toEqual(["a", "b"]);
    expect(profileList({ target_roles: "a" }, "target_roles")).toEqual([]);
    expect(profileList(null, "target_roles")).toEqual([]);
  });
});
