import { describe, expect, it } from "vitest";
import {
  computeFunnel,
  isSessionTab,
  jobKey,
  parseCompTarget,
  safeExternalUrl,
  safeFilename,
  splitList,
} from "@/lib/my-collection";

describe("computeFunnel", () => {
  it("counts later stages as applications so response rate stays <= 100%", () => {
    const f = computeFunnel([
      { status: "interview" },
      { status: "offer" },
      { status: "take_home" },
      { status: "saved" },
    ]);
    expect(f.applied).toBe(3);
    expect(f.interviews).toBe(3);
    expect(f.offers).toBe(1);
    expect(f.saved).toBe(1);
    expect(f.responseRate).toBe(100);
  });

  it("counts rejected applications via applied_at", () => {
    const f = computeFunnel([
      { status: "rejected", applied_at: "2026-01-01T00:00:00Z" },
      { status: "rejected", applied_at: null },
      { status: "applied" },
      { status: "interview" },
    ]);
    expect(f.applied).toBe(3);
    expect(f.rejected).toBe(2);
    expect(f.responseRate).toBe(33);
  });

  it("returns null response rate with no applications", () => {
    expect(computeFunnel([]).responseRate).toBeNull();
    expect(computeFunnel([{ status: "discovered" }]).total).toBe(1);
  });
});

describe("safeExternalUrl", () => {
  it("accepts http(s) and normalises bare domains", () => {
    expect(safeExternalUrl("https://boards.greenhouse.io/x/jobs/1")).toBe("https://boards.greenhouse.io/x/jobs/1");
    expect(safeExternalUrl("  stripe.com/jobs/123 ")).toBe("https://stripe.com/jobs/123");
  });

  it("rejects dangerous or invalid values", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("JavaScript:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,hi")).toBeNull();
    expect(safeExternalUrl("not a url")).toBeNull();
    expect(safeExternalUrl("")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});

describe("misc helpers", () => {
  it("isSessionTab", () => {
    expect(isSessionTab("board")).toBe(true);
    expect(isSessionTab("nope")).toBe(false);
    expect(isSessionTab(null)).toBe(false);
  });

  it("jobKey is case and whitespace insensitive", () => {
    expect(jobKey(" Stripe ", "ML  Engineer")).toBe(jobKey("stripe", "ml engineer"));
  });

  it("splitList trims and de-duplicates", () => {
    expect(splitList("ML Engineer, ml engineer,\nData Scientist, ,")).toEqual(["ML Engineer", "Data Scientist"]);
  });

  it("parseCompTarget", () => {
    expect(parseCompTarget("$150,000")).toBe(150000);
    expect(parseCompTarget("")).toBeNull();
    expect(parseCompTarget("-5")).toBeNull();
    expect(parseCompTarget("abc")).toBeNull();
  });

  it("safeFilename strips path separators", () => {
    expect(safeFilename("Acme/Inc: ML Engineer")).toBe("Acme Inc ML Engineer");
    expect(safeFilename("   ")).toBe("resume");
  });
});
