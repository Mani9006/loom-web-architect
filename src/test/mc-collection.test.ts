import { describe, expect, it } from "vitest";
import {
  computeFunnelStats,
  countByStatus,
  jobIdentityKey,
  matchesJobQuery,
  parseCommaList,
  parseCompTarget,
  relativeTime,
  safeFileName,
  toSafeHttpUrl,
} from "@/lib/mc-collection";

describe("computeFunnelStats", () => {
  it("counts cards that progressed past applied as applications", () => {
    const stats = computeFunnelStats([
      { status: "saved" },
      { status: "applied", applied_at: "2026-01-01" },
      { status: "interview", applied_at: "2026-01-01" },
      { status: "offer" },
      { status: "rejected", applied_at: "2026-01-02" },
      { status: "rejected" },
    ]);
    expect(stats.total).toBe(6);
    expect(stats.saved).toBe(1);
    expect(stats.applied).toBe(4);
    expect(stats.interview).toBe(1);
    expect(stats.offer).toBe(1);
    expect(stats.rejected).toBe(2);
    expect(stats.responseRate).toBe(50);
  });

  it("never reports a response rate above 100%", () => {
    const stats = computeFunnelStats([{ status: "interview" }, { status: "take_home" }, { status: "offer" }]);
    expect(stats.applied).toBe(3);
    expect(stats.responseRate).toBe(100);
  });

  it("returns null response rate with no applications", () => {
    expect(computeFunnelStats([{ status: "saved" }]).responseRate).toBeNull();
    expect(computeFunnelStats([]).total).toBe(0);
  });
});

describe("countByStatus", () => {
  it("includes zero buckets and ignores unknown statuses", () => {
    expect(countByStatus([{ status: "saved" }, { status: "saved" }, { status: "x" }], ["saved", "offer"])).toEqual({
      saved: 2,
      offer: 0,
    });
  });
});

describe("toSafeHttpUrl", () => {
  it("keeps http(s) URLs", () => {
    expect(toSafeHttpUrl("https://stripe.com/jobs/1")).toBe("https://stripe.com/jobs/1");
    expect(toSafeHttpUrl("  http://a.io/x ")).toBe("http://a.io/x");
  });
  it("adds a scheme when missing", () => {
    expect(toSafeHttpUrl("stripe.com/jobs/1")).toBe("https://stripe.com/jobs/1");
    expect(toSafeHttpUrl("//stripe.com/x")).toBe("https://stripe.com/x");
  });
  it("rejects unsafe or junk values", () => {
    expect(toSafeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(toSafeHttpUrl("JavaScript:alert(1)")).toBeNull();
    expect(toSafeHttpUrl("data:text/html,hi")).toBeNull();
    expect(toSafeHttpUrl("mailto:a@b.com")).toBeNull();
    expect(toSafeHttpUrl("not a url")).toBeNull();
    expect(toSafeHttpUrl("")).toBeNull();
    expect(toSafeHttpUrl(null)).toBeNull();
  });
});

describe("parseCompTarget", () => {
  it.each([
    ["150000", 150000],
    ["$150,000", 150000],
    ["150k", 150000],
    ["1.2M", 1200000],
    ["", null],
    ["abc", null],
    ["-5", null],
  ])("parses %s", (input, expected) => {
    expect(parseCompTarget(input)).toBe(expected);
  });
});

describe("parseCommaList", () => {
  it("trims, drops blanks and case-insensitive duplicates", () => {
    expect(parseCommaList(" ML Engineer, , ml engineer,Data Scientist ")).toEqual(["ML Engineer", "Data Scientist"]);
  });
});

describe("jobIdentityKey / matchesJobQuery", () => {
  it("normalises case and whitespace", () => {
    expect(jobIdentityKey(" Stripe ", "Senior  ML Engineer")).toBe(jobIdentityKey("stripe", "senior ml engineer"));
  });
  it("matches across title, company, location and notes", () => {
    const job = { job_title: "ML Engineer", company: "Stripe", location: "Remote", notes: "referral from Ana" };
    expect(matchesJobQuery(job, "")).toBe(true);
    expect(matchesJobQuery(job, "stripe")).toBe(true);
    expect(matchesJobQuery(job, "remote")).toBe(true);
    expect(matchesJobQuery(job, "referral")).toBe(true);
    expect(matchesJobQuery(job, "google")).toBe(false);
  });
});

describe("relativeTime", () => {
  const now = new Date("2026-12-04T12:00:00Z");
  it("formats recent times", () => {
    expect(relativeTime("2026-12-04T11:59:30Z", now)).toBe("just now");
    expect(relativeTime("2026-12-04T11:30:00Z", now)).toBe("30m ago");
    expect(relativeTime("2026-12-04T09:00:00Z", now)).toBe("3h ago");
    expect(relativeTime("2026-12-02T12:00:00Z", now)).toBe("2d ago");
    expect(relativeTime(null, now)).toBe("");
    expect(relativeTime("garbage", now)).toBe("");
  });
});

describe("safeFileName", () => {
  it("strips path separators and reserved characters", () => {
    expect(safeFileName("Stripe, ML Eng/Infra: Senior?")).toBe("Stripe, ML Eng-Infra- Senior");
    expect(safeFileName("  ..  ")).toBe("resume");
    expect(safeFileName("a".repeat(300)).length).toBe(120);
  });
});
