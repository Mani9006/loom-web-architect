import { describe, expect, it } from "vitest";
import {
  buildTailorPrompt,
  cleanTailoredMarkdown,
  computeFunnelsBySession,
  computeSessionFunnel,
  jobKey,
  matchesBoardQuery,
  normalizeSessionTab,
  parseComp,
  parseCommaList,
  safeExternalUrl,
} from "@/lib/mc-collection";

describe("computeSessionFunnel", () => {
  it("counts a card that progressed past Applied as applied", () => {
    const f = computeSessionFunnel([
      { status: "interview" },
      { status: "offer" },
      { status: "applied" },
      { status: "saved" },
      { status: "discovered" },
    ]);
    expect(f.total).toBe(5);
    expect(f.applied).toBe(3);
    expect(f.interviews).toBe(1);
    expect(f.offers).toBe(1);
    expect(f.pipeline).toBe(2);
    expect(f.responseRate).toBe(67);
  });

  it("never reports a response rate above 100%", () => {
    const f = computeSessionFunnel([{ status: "interview" }, { status: "take_home" }, { status: "offer" }]);
    expect(f.applied).toBe(3);
    expect(f.responseRate).toBe(100);
  });

  it("counts rejected/withdrawn cards as applied only when applied_at is set", () => {
    const f = computeSessionFunnel([
      { status: "rejected", applied_at: "2026-01-01T00:00:00Z" },
      { status: "rejected", applied_at: null },
      { status: "withdrawn" },
    ]);
    expect(f.applied).toBe(1);
    expect(f.rejected).toBe(2);
    expect(f.responseRate).toBe(0);
  });

  it("returns null response rate with nothing applied", () => {
    expect(computeSessionFunnel([]).responseRate).toBeNull();
    expect(computeSessionFunnel([{ status: "saved" }]).responseRate).toBeNull();
  });
});

describe("computeFunnelsBySession", () => {
  it("groups rows and fills empty sessions", () => {
    const map = computeFunnelsBySession(
      ["a", "b"],
      [
        { session_id: "a", status: "applied" },
        { session_id: "a", status: "saved" },
      ],
    );
    expect(map.a.total).toBe(2);
    expect(map.a.applied).toBe(1);
    expect(map.b.total).toBe(0);
  });
});

describe("jobKey", () => {
  it("normalises case and whitespace", () => {
    expect(jobKey(" Acme  Inc ", "ML Engineer")).toBe(jobKey("acme inc", "ml engineer"));
    expect(jobKey(null, undefined)).toBe("::");
  });
});

describe("matchesBoardQuery", () => {
  const job = { job_title: "Senior ML Engineer", company: "Acme", location: "Remote", notes: "referral from Sam" };
  it("matches every term across fields", () => {
    expect(matchesBoardQuery(job, "")).toBe(true);
    expect(matchesBoardQuery(job, "acme remote")).toBe(true);
    expect(matchesBoardQuery(job, "referral")).toBe(true);
    expect(matchesBoardQuery(job, "acme onsite")).toBe(false);
  });
});

describe("parseCommaList / parseComp", () => {
  it("trims, drops blanks and de-dupes case-insensitively", () => {
    expect(parseCommaList(" ML Engineer, ,ml engineer, Data Scientist ")).toEqual(["ML Engineer", "Data Scientist"]);
  });
  it("parses comp leniently", () => {
    expect(parseComp("")).toBeNull();
    expect(parseComp("$150,000")).toBe(150000);
    expect(parseComp("-5")).toBeNull();
    expect(parseComp("abc")).toBeNull();
  });
});

describe("buildTailorPrompt", () => {
  it("includes job details and resume, omitting missing location", () => {
    const p = buildTailorPrompt({ company: "Acme", title: "SWE", jd: "Build things" }, "# Jane");
    expect(p).toContain("Company: Acme");
    expect(p).toContain("Title: SWE");
    expect(p).toContain("Build things");
    expect(p).toContain("# Jane");
    expect(p).not.toContain("Location:");
  });
});

describe("cleanTailoredMarkdown", () => {
  it("strips a wrapping markdown fence", () => {
    expect(cleanTailoredMarkdown("```markdown\n# Jane\n- a\n```")).toBe("# Jane\n- a");
    expect(cleanTailoredMarkdown("  # Jane  ")).toBe("# Jane");
  });
});

describe("normalizeSessionTab", () => {
  it("falls back to discover for unknown tabs", () => {
    expect(normalizeSessionTab("board")).toBe("board");
    expect(normalizeSessionTab("bogus")).toBe("discover");
    expect(normalizeSessionTab(null)).toBe("discover");
  });
});

describe("safeExternalUrl", () => {
  it("adds https to bare domains and keeps http(s) urls", () => {
    expect(safeExternalUrl("boards.greenhouse.io/acme/1")).toBe("https://boards.greenhouse.io/acme/1");
    expect(safeExternalUrl("https://jobs.lever.co/x")).toBe("https://jobs.lever.co/x");
  });
  it("rejects dangerous or junk values", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,hi")).toBeNull();
    expect(safeExternalUrl("not a url")).toBeNull();
    expect(safeExternalUrl("")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});
