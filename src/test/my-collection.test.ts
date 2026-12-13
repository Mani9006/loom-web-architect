import { describe, expect, it } from "vitest";
import {
  buildTailorPrompt,
  computePipelineStats,
  jobDedupKey,
  matchesJobQuery,
  normalizeFoundJobs,
  normalizeHttpUrl,
  safeFileName,
  statusMoveUpdates,
} from "@/lib/my-collection";

describe("normalizeHttpUrl", () => {
  it.each([
    ["https://stripe.com/jobs/1", "https://stripe.com/jobs/1"],
    ["  http://acme.io/careers  ", "http://acme.io/careers"],
    ["stripe.com/jobs/1", "https://stripe.com/jobs/1"],
    ["www.linkedin.com/jobs/view/123", "https://www.linkedin.com/jobs/view/123"],
  ])("accepts %j", (input, expected) => {
    expect(normalizeHttpUrl(input)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    "",
    "   ",
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "data:text/html,<b>x</b>",
    "vbscript:msgbox(1)",
    "mailto:jobs@acme.com",
    "ftp://acme.com/file",
    "not a url",
  ])("rejects %j", (input) => {
    expect(normalizeHttpUrl(input as string | null | undefined)).toBeNull();
  });
});

describe("computePipelineStats", () => {
  it("counts applied cumulatively so response rate never exceeds 100%", () => {
    const stats = computePipelineStats([
      { status: "saved" },
      { status: "applied" },
      { status: "interview" },
      { status: "take_home" },
      { status: "offer" },
      { status: "rejected" },
    ]);
    expect(stats.total).toBe(6);
    expect(stats.saved).toBe(1);
    expect(stats.applied).toBe(5);
    expect(stats.interviews).toBe(3);
    expect(stats.offers).toBe(1);
    expect(stats.rejected).toBe(1);
    expect(stats.responseRate).toBe(60);
  });

  it("counts withdrawn/held cards as applied only when applied_at is set", () => {
    const stats = computePipelineStats([
      { status: "withdrawn", applied_at: "2026-01-01T00:00:00Z" },
      { status: "withdrawn", applied_at: null },
      { status: "hold" },
    ]);
    expect(stats.applied).toBe(1);
  });

  it("returns null response rate with no applications", () => {
    expect(computePipelineStats([{ status: "saved" }]).responseRate).toBeNull();
    expect(computePipelineStats([]).total).toBe(0);
  });
});

describe("statusMoveUpdates", () => {
  const now = new Date("2026-12-13T00:00:00Z");
  it("stamps applied_at when skipping straight to interview", () => {
    expect(statusMoveUpdates({ applied_at: null }, "interview", now)).toEqual({
      status: "interview",
      applied_at: now.toISOString(),
    });
  });
  it("keeps an existing applied_at", () => {
    expect(statusMoveUpdates({ applied_at: "2026-01-01" }, "offer", now)).toEqual({ status: "offer" });
  });
  it("does not stamp for pre-apply columns", () => {
    expect(statusMoveUpdates({ applied_at: null }, "saved", now)).toEqual({ status: "saved" });
  });
});

describe("normalizeFoundJobs", () => {
  it("dedupes, coerces scores, strips unsafe URLs and sorts by fit", () => {
    const jobs = normalizeFoundJobs([
      { title: "ML Engineer", company: "Acme", fit_score: 1, apply_url: "javascript:alert(1)" },
      { title: "Data Scientist", company: "Globex", fit_score: "3", apply_url: "globex.com/jobs/9" },
      { title: "ml engineer ", company: "ACME", fit_score: 3 },
      { title: "", company: "Nope" },
      null,
      { title: "Analyst", company: "Initech" },
    ]);
    expect(jobs.map((j) => j.company)).toEqual(["Globex", "Acme", "Initech"]);
    expect(jobs[0].fit_score).toBe(3);
    expect(jobs[0].apply_url).toBe("https://globex.com/jobs/9");
    expect(jobs[1].apply_url).toBeUndefined();
    expect(jobs[2].fit_score).toBeUndefined();
  });

  it("returns [] for non-arrays", () => {
    expect(normalizeFoundJobs(undefined)).toEqual([]);
    expect(normalizeFoundJobs({ jobs: [] })).toEqual([]);
  });
});

describe("misc helpers", () => {
  it("jobDedupKey ignores case and extra whitespace", () => {
    expect(jobDedupKey(" Acme  Inc", "ML   Engineer")).toBe(jobDedupKey("acme inc", "ml engineer"));
  });

  it("matchesJobQuery searches title, company, location and notes", () => {
    const job = { job_title: "ML Engineer", company: "Acme", location: "Remote", notes: "referral from Sam" };
    expect(matchesJobQuery(job, "")).toBe(true);
    expect(matchesJobQuery(job, "acme")).toBe(true);
    expect(matchesJobQuery(job, "REMOTE")).toBe(true);
    expect(matchesJobQuery(job, "referral")).toBe(true);
    expect(matchesJobQuery(job, "stripe")).toBe(false);
  });

  it("buildTailorPrompt includes job + resume and omits empty location", () => {
    const p = buildTailorPrompt({ company: "Acme", title: "MLE", jobDescription: "JD text", resumeMd: "# Me" });
    expect(p).toContain("Company: Acme");
    expect(p).toContain("JD text");
    expect(p).toContain("# Me");
    expect(p).not.toContain("Location:");
  });
});

describe("safeFileName", () => {
  it("removes path separators and reserved characters", () => {
    expect(safeFileName('Acme, ML/Engineer: "Senior"')).toBe("Acme, ML-Engineer- -Senior");
    expect(safeFileName("  ")).toBe("resume");
    expect(safeFileName("../etc")).toBe("etc");
  });
});
