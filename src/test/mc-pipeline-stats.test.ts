import { describe, expect, it } from "vitest";
import {
  matchesJobQuery,
  statusTransitionUpdates,
  summarizePipeline,
  trackedJobKey,
  wasApplied,
} from "@/lib/mc-pipeline-stats";

describe("summarizePipeline", () => {
  it("returns zeros and a null response rate for an empty board", () => {
    const s = summarizePipeline([]);
    expect(s.total).toBe(0);
    expect(s.applied).toBe(0);
    expect(s.responseRate).toBeNull();
  });

  it("counts cards that moved past 'applied' as applied", () => {
    const s = summarizePipeline([
      { status: "applied" },
      { status: "interview" },
      { status: "take_home" },
      { status: "offer" },
      { status: "saved" },
    ]);
    expect(s.applied).toBe(4);
    expect(s.interviews).toBe(2);
    expect(s.offers).toBe(1);
    expect(s.toApply).toBe(1);
  });

  it("never reports a response rate above 100%", () => {
    // Previously: 1 'applied' + 3 'interview' produced 300%.
    const s = summarizePipeline([
      { status: "applied" },
      { status: "interview" },
      { status: "interview" },
      { status: "interview" },
    ]);
    expect(s.responseRate).toBe(75);
  });

  it("counts rejected/withdrawn as applied only when applied_at was recorded", () => {
    const s = summarizePipeline([
      { status: "rejected", applied_at: "2026-01-01T00:00:00Z" },
      { status: "rejected", applied_at: null },
      { status: "withdrawn" },
    ]);
    expect(s.applied).toBe(1);
    expect(s.rejected).toBe(2);
    expect(s.withdrawn).toBe(1);
    expect(s.responseRate).toBe(0);
  });

  it("tracks in-flight applications awaiting an outcome", () => {
    const s = summarizePipeline([
      { status: "applied" },
      { status: "viewed" },
      { status: "hold", applied_at: "2026-01-01T00:00:00Z" },
      { status: "offer" },
      { status: "rejected", applied_at: "2026-01-01T00:00:00Z" },
    ]);
    expect(s.inFlight).toBe(3);
  });
});

describe("statusTransitionUpdates", () => {
  const now = new Date("2026-12-19T00:00:00Z");

  it("stamps applied_at when jumping straight to interview", () => {
    expect(statusTransitionUpdates({ status: "saved", applied_at: null }, "interview", now)).toEqual({
      status: "interview",
      applied_at: now.toISOString(),
    });
  });

  it("keeps an existing applied_at", () => {
    expect(
      statusTransitionUpdates({ status: "applied", applied_at: "2026-01-01T00:00:00Z" }, "offer", now),
    ).toEqual({ status: "offer" });
  });

  it("does not stamp applied_at for pre-apply or closed stages", () => {
    expect(statusTransitionUpdates({ status: "discovered" }, "saved", now)).toEqual({ status: "saved" });
    expect(statusTransitionUpdates({ status: "saved" }, "rejected", now)).toEqual({ status: "rejected" });
  });
});

describe("helpers", () => {
  it("wasApplied respects status and applied_at", () => {
    expect(wasApplied({ status: "saved" })).toBe(false);
    expect(wasApplied({ status: "viewed" })).toBe(true);
    expect(wasApplied({ status: "hold", applied_at: "x" })).toBe(true);
  });

  it("trackedJobKey normalizes case and whitespace", () => {
    expect(trackedJobKey(" Acme  Corp ", "ML Engineer")).toBe(trackedJobKey("acme corp", "ml   engineer"));
  });

  it("matchesJobQuery searches title, company, location and notes", () => {
    const job = { job_title: "Data Scientist", company: "Acme", location: "Remote", notes: "referral from Sam" };
    expect(matchesJobQuery(job, "")).toBe(true);
    expect(matchesJobQuery(job, "acme")).toBe(true);
    expect(matchesJobQuery(job, "REMOTE")).toBe(true);
    expect(matchesJobQuery(job, "referral")).toBe(true);
    expect(matchesJobQuery(job, "google")).toBe(false);
  });
});
