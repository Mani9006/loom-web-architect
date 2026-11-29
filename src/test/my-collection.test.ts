import { describe, it, expect } from "vitest";
import {
  computeSessionFunnel,
  safeExternalUrl,
  jobDedupKey,
  isSessionTab,
  matchesJobQuery,
  parseListInput,
  parseCompTarget,
} from "@/lib/my-collection";

describe("computeSessionFunnel", () => {
  it("counts applications that progressed past Applied", () => {
    const f = computeSessionFunnel([
      { status: "applied" },
      { status: "interview" },
      { status: "offer" },
      { status: "saved" },
      { status: "discovered" },
    ]);
    expect(f.total).toBe(5);
    expect(f.applied).toBe(3);
    expect(f.interviews).toBe(1);
    expect(f.offers).toBe(1);
    expect(f.saved).toBe(1);
    expect(f.responseRate).toBe(67);
  });

  it("counts rejected/withdrawn cards as applied only when applied_at is set", () => {
    const f = computeSessionFunnel([
      { status: "rejected", applied_at: "2026-01-01" },
      { status: "rejected", applied_at: null },
      { status: "withdrawn", applied_at: "2026-01-02" },
    ]);
    expect(f.applied).toBe(2);
    expect(f.rejected).toBe(2);
    expect(f.responseRate).toBe(0);
  });

  it("never reports a response rate above 100% and null when nothing applied", () => {
    expect(computeSessionFunnel([]).responseRate).toBeNull();
    expect(computeSessionFunnel([{ status: "saved" }]).responseRate).toBeNull();
    const f = computeSessionFunnel([{ status: "interview" }, { status: "take_home" }]);
    expect(f.applied).toBe(2);
    expect(f.interviews).toBe(2);
    expect(f.responseRate).toBe(100);
  });
});

describe("safeExternalUrl", () => {
  it("keeps http(s) URLs", () => {
    expect(safeExternalUrl("https://stripe.com/jobs/1")).toBe("https://stripe.com/jobs/1");
    expect(safeExternalUrl("  http://acme.io/x ")).toBe("http://acme.io/x");
  });

  it("adds https to bare domains", () => {
    expect(safeExternalUrl("boards.greenhouse.io/acme/jobs/123")).toBe(
      "https://boards.greenhouse.io/acme/jobs/123",
    );
    expect(safeExternalUrl("//acme.com/careers")).toBe("https://acme.com/careers");
  });

  it("rejects dangerous or junk values", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("JavaScript:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,hi")).toBeNull();
    expect(safeExternalUrl("mailto:a@b.com")).toBeNull();
    expect(safeExternalUrl("not a url")).toBeNull();
    expect(safeExternalUrl("localhost")).toBeNull();
    expect(safeExternalUrl("")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});

describe("jobDedupKey", () => {
  it("ignores case and extra whitespace", () => {
    expect(jobDedupKey(" Stripe ", "Senior  ML Engineer")).toBe(jobDedupKey("stripe", "senior ml engineer"));
  });
});

describe("isSessionTab", () => {
  it("accepts only known tabs", () => {
    expect(isSessionTab("board")).toBe(true);
    expect(isSessionTab("bogus")).toBe(false);
    expect(isSessionTab(null)).toBe(false);
  });
});

describe("matchesJobQuery", () => {
  const job = { job_title: "ML Engineer", company: "Stripe", location: "Remote", notes: "referral from Sam" };
  it("matches every term across fields", () => {
    expect(matchesJobQuery(job, "")).toBe(true);
    expect(matchesJobQuery(job, "stripe remote")).toBe(true);
    expect(matchesJobQuery(job, "referral")).toBe(true);
    expect(matchesJobQuery(job, "stripe onsite")).toBe(false);
  });
});

describe("parseListInput", () => {
  it("splits on commas and newlines, trims and dedupes", () => {
    expect(parseListInput("ML Engineer, ml engineer\n Data Scientist ,,")).toEqual(["ML Engineer", "Data Scientist"]);
    expect(parseListInput("")).toEqual([]);
  });
});

describe("parseCompTarget", () => {
  it("accepts plain, comma, dollar and k forms", () => {
    expect(parseCompTarget("120000")).toBe(120000);
    expect(parseCompTarget("$120,000")).toBe(120000);
    expect(parseCompTarget("150k")).toBe(150000);
  });
  it("rejects junk and non-positive values", () => {
    expect(parseCompTarget("")).toBeNull();
    expect(parseCompTarget("abc")).toBeNull();
    expect(parseCompTarget("0")).toBeNull();
  });
});
