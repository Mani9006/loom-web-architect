import { describe, expect, it } from "vitest";
import {
  filterByLocations,
  isTruncated,
  JobUserError,
  matchesTargetLocation,
  publicJobError,
} from "../../supabase/functions/_shared/mc-ai-run-core";
import { isUsLocation, plainText } from "../../supabase/functions/_shared/direct-job-sources";
import { blocksFromResumeLines, toPdfSafeText } from "../../supabase/functions/_shared/resume-pdf-layout";
import { resumeRowToMarkdown } from "@/lib/mc-ai-jobs";

describe("target locations", () => {
  const jobs = ["Charlotte, NC", "New York, NY", "San Francisco, CA", "Chicago, IL", "Remote (US)"].map((location) => ({ location }));
  const kept = (targets: string[]) => filterByLocations(jobs, targets, false).map((j) => j.location);

  it("handles the example shown in the session form", () => {
    expect(kept(["Charlotte NC", "Remote", "New York NY"])).toEqual(["Charlotte, NC", "New York, NY", "Remote (US)"]);
  });
  it("does not match state codes inside city names", () => {
    expect(kept(["NC"])).toEqual(["Charlotte, NC", "Remote (US)"]);
    expect(kept(["CA"])).toEqual(["San Francisco, CA", "Remote (US)"]);
  });
  it("treats a country target as anywhere in the US", () => {
    expect(kept(["United States"])).toHaveLength(5);
  });
  it.each([
    ["Portland, ME", "Portland OR", false],
    ["Portland", "Portland OR", true],
    ["Austin, Texas, United States", "Austin TX", true],
    ["Charleston, West Virginia", "Virginia", false],
    ["NYC or SF", "New York", true],
    ["New York, New York", "NY", true],
    ["Hybrid in Denver", "Indiana", false],
  ])("%s for target %s: %s", (location, target, expected) => {
    expect(matchesTargetLocation(location, target)).toBe(expected);
  });
});

describe("job sources", () => {
  it.each([
    ["Remote - India", false],
    ["Hybrid in London", false],
    ["Toronto, ON, CA", false],
    ["San Francisco, CA; London, UK", true],
    ["Albuquerque, New Mexico", true],
    ["Vancouver, WA", true],
    ["Remote (US)", true],
  ])("%s is a US location: %s", (location, expected) => {
    expect(isUsLocation(location)).toBe(expected);
  });
  it("strips Greenhouse's entity-escaped HTML", () => {
    expect(plainText("&lt;p&gt;Build R&amp;amp;D tools&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Ship&lt;/li&gt;&lt;/ul&gt;")).toBe("Build R&D tools\n\n- Ship");
  });
  it("keeps escaped comparisons in ordinary HTML", () => {
    expect(plainText("<p>latency &lt; 5ms &gt; ok</p>")).toBe("latency < 5ms > ok");
  });
});

describe("AI job outcomes", () => {
  it("recognizes answers that hit the token limit", () => {
    expect(["length", "max_tokens"].every(isTruncated)).toBe(true);
    expect(["stop", "end_turn", undefined].some(isTruncated)).toBe(false);
  });
  it("shows user messages but never raw provider errors", () => {
    expect(publicJobError(new JobUserError("Too long."))).toBe("Too long.");
    expect(publicJobError(Object.assign(new Error("daily tailor cap reached (10)"), { status: 429 }))).toContain("cap reached");
    expect(publicJobError(new Error("openai 401: Incorrect API key sk-abc"))).not.toContain("sk-");
    expect(publicJobError(Object.assign(new Error("groq 400: org_123"), { status: 400, provider: "groq" }))).not.toContain("org_123");
  });
});

describe("resume PDF text", () => {
  it("replaces characters the PDF fonts cannot draw", () => {
    expect(toPdfSafeText("cut 5s → 1s, ≥99%, real\u2011time\u200b, Łukasz, José — “ok” €5 🚀")).toBe(
      "cut 5s -> 1s, >=99%, real-time, Lukasz, José — “ok” €5 ",
    );
  });
  it("renders unknown ## sections as headings and drops rules", () => {
    const blocks = blocksFromResumeLines(
      ["# Jane Doe", "jane@x.com", "---", "## Core Competencies", "[Portfolio](https://x.dev)"],
      { wrap: (t) => [t] },
    );
    expect(blocks.map((b) => [b.kind, b.lines[0].text])).toEqual([
      ["name", "Jane Doe"],
      ["contact", "jane@x.com"],
      ["heading", "CORE COMPETENCIES"],
      ["text", "Portfolio"],
    ]);
  });
});

describe("resumeRowToMarkdown", () => {
  it("includes the name saved by the current editor", () => {
    expect(resumeRowToMarkdown({ personal_info: { fullName: "Jane Doe", email: "j@x.com" } })).toBe("# Jane Doe\n\nj@x.com");
    expect(resumeRowToMarkdown({ personal_info: { name: "Old Row" } })).toBe("# Old Row");
  });
  it("includes volunteer, awards and custom sections from either storage shape", () => {
    const md = resumeRowToMarkdown({
      personal_info: { fullName: "J", _v2_extras: { awards: [{ title: "Best Paper", issuer: "ACM", date: "2024" }] } },
      awards: [],
      volunteer: [{ role: "Mentor", organization: "Code Club", bullets: ["Taught 20 students"] }],
      custom_sections: [{ name: "Patents", entries: [{ title: "Widget", subtitle: "US123" }] }],
    });
    expect(md).toContain("**Best Paper**, ACM (2024)");
    expect(md).toContain("**Mentor**, Code Club\n\n- Taught 20 students");
    expect(md).toContain("## Patents\n\n**Widget**, US123");
  });
});
