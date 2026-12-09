import { describe, expect, it } from "vitest";
import { computeFunnel, shouldStampAppliedAt, topCompanies } from "@/lib/mc-stats";
import { toSafeHttpUrl } from "@/lib/job-url";

describe("computeFunnel", () => {
  const now = new Date("2026-12-09T12:00:00Z");

  it("counts applied cumulatively so progressed jobs still count as applied", () => {
    const f = computeFunnel(
      [
        { status: "saved" },
        { status: "applied" },
        { status: "interview" },
        { status: "offer" },
        { status: "rejected" },
      ],
      now,
    );
    expect(f.total).toBe(5);
    expect(f.applied).toBe(4);
    expect(f.interviews).toBe(2);
    expect(f.offers).toBe(1);
    expect(f.interviewRate).toBe(50);
  });

  it("never reports an interview rate above 100%", () => {
    const f = computeFunnel([{ status: "interview" }, { status: "take_home" }, { status: "offer" }], now);
    expect(f.applied).toBe(3);
    expect(f.interviewRate).toBe(100);
  });

  it("returns null interview rate when nothing applied", () => {
    expect(computeFunnel([{ status: "saved" }], now).interviewRate).toBeNull();
    expect(computeFunnel([], now).interviewRate).toBeNull();
  });

  it("counts applications in the last 7 days and ignores bad dates", () => {
    const f = computeFunnel(
      [
        { status: "applied", applied_at: "2026-12-08T00:00:00Z" },
        { status: "applied", applied_at: "2026-11-01T00:00:00Z" },
        { status: "applied", applied_at: "not a date" },
      ],
      now,
    );
    expect(f.appliedLast7Days).toBe(1);
  });

  it("tolerates unknown statuses", () => {
    const f = computeFunnel([{ status: "mystery" }], now);
    expect(f.total).toBe(1);
    expect(f.applied).toBe(0);
  });
});

describe("topCompanies", () => {
  it("groups case-insensitively and sorts by count", () => {
    expect(
      topCompanies([{ status: "saved", company: "Stripe" }, { status: "saved", company: "stripe " }, { status: "saved", company: "Acme" }, { status: "saved", company: "" }]),
    ).toEqual([
      { company: "Stripe", count: 2 },
      { company: "Acme", count: 1 },
    ]);
  });
});

describe("shouldStampAppliedAt", () => {
  it("stamps when skipping straight to a post-application stage", () => {
    expect(shouldStampAppliedAt("interview", null)).toBe(true);
    expect(shouldStampAppliedAt("applied", undefined)).toBe(true);
  });
  it("does not stamp for pre-application stages, withdrawals, or existing dates", () => {
    expect(shouldStampAppliedAt("saved", null)).toBe(false);
    expect(shouldStampAppliedAt("withdrawn", null)).toBe(false);
    expect(shouldStampAppliedAt("offer", "2026-01-01")).toBe(false);
  });
});

describe("toSafeHttpUrl", () => {
  it.each([
    ["https://boards.greenhouse.io/acme/jobs/1", "https://boards.greenhouse.io/acme/jobs/1"],
    ["http://acme.com/careers", "http://acme.com/careers"],
    ["  stripe.com/jobs/123 ", "https://stripe.com/jobs/123"],
  ])("accepts %j", (input, expected) => {
    expect(toSafeHttpUrl(input)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    "",
    "   ",
    "javascript:alert(1)",
    " JavaScript:alert(1)",
    "java\tscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "localhost",
    "not a url",
  ])("rejects %j", (input) => {
    expect(toSafeHttpUrl(input)).toBeNull();
  });
});
