import { describe, expect, it } from "vitest";
import {
  applyLineRewrite,
  buildTailorPrompt,
  cleanTailoredMarkdown,
  computeCollectionStats,
  countsAsApplied,
  escapeLike,
  jobKey,
  matchesJobQuery,
  parseCompTarget,
  safeExternalUrl,
  safeFileName,
  sortByFit,
  splitList,
  statusUpdates,
} from "@/lib/my-collection";

describe("computeCollectionStats", () => {
  it("counts cards that moved past 'applied' as applied", () => {
    const stats = computeCollectionStats([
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
    expect(stats.interviews).toBe(2);
    expect(stats.offers).toBe(1);
    expect(stats.rejected).toBe(2);
    expect(stats.responseRate).toBe(50);
  });

  it("never reports a response rate above 100%", () => {
    const stats = computeCollectionStats([{ status: "interview" }, { status: "offer" }]);
    expect(stats.applied).toBe(2);
    expect(stats.responseRate).toBe(100);
  });

  it("returns null response rate with no applications", () => {
    expect(computeCollectionStats([{ status: "saved" }]).responseRate).toBeNull();
    expect(computeCollectionStats([]).total).toBe(0);
  });
});

describe("safeExternalUrl", () => {
  it("accepts http(s) URLs", () => {
    expect(safeExternalUrl("https://jobs.lever.co/acme/123")).toBe("https://jobs.lever.co/acme/123");
    expect(safeExternalUrl("  http://example.org/a ")).toBe("http://example.org/a");
  });

  it("adds https to bare domains", () => {
    expect(safeExternalUrl("boards.greenhouse.io/acme/jobs/1")).toBe("https://boards.greenhouse.io/acme/jobs/1");
  });

  it("rejects dangerous or junk values", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("JaVaScRiPt:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,hi")).toBeNull();
    expect(safeExternalUrl("not a url")).toBeNull();
    expect(safeExternalUrl("")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});

describe("list and number parsing", () => {
  it("splits, trims and dedupes lists", () => {
    expect(splitList(" ML Engineer, ml engineer ,\nData Scientist,, ")).toEqual(["ML Engineer", "Data Scientist"]);
  });

  it("parses compensation", () => {
    expect(parseCompTarget("$120,000")).toBe(120000);
    expect(parseCompTarget("")).toBeNull();
    expect(parseCompTarget("-5")).toBeNull();
    expect(parseCompTarget("abc")).toBeNull();
  });
});

describe("jobKey", () => {
  it("normalizes case and whitespace", () => {
    expect(jobKey(" Acme  Inc ", "ML Engineer")).toBe(jobKey("acme inc", "ml   engineer"));
  });
});

describe("safeFileName", () => {
  it("strips path and reserved characters", () => {
    expect(safeFileName("Acme / ML: Engineer?")).toBe("Acme ML Engineer");
    expect(safeFileName("...")).toBe("resume");
  });
});

describe("applyLineRewrite", () => {
  it("keeps the bullet marker of the original line", () => {
    expect(applyLineRewrite("- Built a thing", "Shipped a platform serving 2M users")).toBe(
      "- Shipped a platform serving 2M users",
    );
    expect(applyLineRewrite("  * old", "- new text")).toBe("  * new text");
    expect(applyLineRewrite("Summary line", '"Quoted rewrite"')).toBe("Quoted rewrite");
  });
});

describe("buildTailorPrompt", () => {
  it("includes job and resume and omits empty location", () => {
    const prompt = buildTailorPrompt({
      company: "Acme",
      title: "ML Engineer",
      location: null,
      jobDescription: "Build models",
      masterResumeMd: "# Jane",
    });
    expect(prompt).toContain("Company: Acme");
    expect(prompt).toContain("Build models");
    expect(prompt).toContain("# Jane");
    expect(prompt).not.toContain("Location:");
  });
});

describe("cleanTailoredMarkdown", () => {
  it("removes a wrapping code fence", () => {
    expect(cleanTailoredMarkdown("```markdown\n# Jane\n- a\n```")).toBe("# Jane\n- a");
  });

  it("removes a chatty preamble line", () => {
    expect(cleanTailoredMarkdown("Here is the tailored resume:\n# Jane")).toBe("# Jane");
  });

  it("leaves normal markdown alone", () => {
    expect(cleanTailoredMarkdown("# Jane\nHere is: nothing")).toBe("# Jane\nHere is: nothing");
  });
});

describe("sortByFit / matchesJobQuery", () => {
  it("sorts strongest fit first and keeps unscored at the end", () => {
    const sorted = sortByFit([{ id: "a" }, { id: "b", fit_score: 1 }, { id: "c", fit_score: 3 }] as {
      id: string;
      fit_score?: number;
    }[]);
    expect(sorted.map((j) => j.id)).toEqual(["c", "b", "a"]);
  });

  it("matches title, company, location and notes", () => {
    const job = { job_title: "ML Engineer", company: "Acme", location: "Remote", notes: "referral from Sam" };
    expect(matchesJobQuery(job, "acme")).toBe(true);
    expect(matchesJobQuery(job, "REMOTE")).toBe(true);
    expect(matchesJobQuery(job, "sam")).toBe(true);
    expect(matchesJobQuery(job, "google")).toBe(false);
    expect(matchesJobQuery(job, "  ")).toBe(true);
  });
});

describe("card status transitions", () => {
  const now = new Date("2026-12-22T10:00:00Z");

  it("stamps applied_at when a card skips straight past Applied", () => {
    expect(statusUpdates({ status: "saved" }, "interview", now)).toEqual({
      status: "interview",
      applied_at: now.toISOString(),
    });
  });

  it("keeps an existing applied date and never stamps non-application moves", () => {
    expect(statusUpdates({ status: "applied", applied_at: "2026-12-01" }, "offer", now)).toEqual({ status: "offer" });
    expect(statusUpdates({ status: "saved" }, "withdrawn", now)).toEqual({ status: "withdrawn" });
  });

  it("does not count a card moved back to Saved as an application", () => {
    expect(countsAsApplied({ status: "saved", applied_at: "2026-12-01" })).toBe(false);
    expect(countsAsApplied({ status: "rejected", applied_at: "2026-12-01" })).toBe(true);
    expect(countsAsApplied({ status: "rejected", applied_at: null })).toBe(false);
  });

  it("escapes LIKE wildcards in company names", () => {
    expect(escapeLike("100% A_B\\C")).toBe("100\\% A\\_B\\\\C");
  });
});
