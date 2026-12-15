import { describe, expect, it } from "vitest";
import { computePipelineStats, computeStatsBySession, isAppliedRow, toSafeFileName } from "@/lib/mc-stats";

describe("My Collection pipeline stats", () => {
  it("counts cards that progressed past applied as applied", () => {
    const stats = computePipelineStats([
      { status: "applied" },
      { status: "interview" },
      { status: "take_home" },
      { status: "offer" },
      { status: "saved" },
    ]);
    expect(stats.applied).toBe(4);
    expect(stats.interviewing).toBe(2);
    expect(stats.offer).toBe(1);
    expect(stats.saved).toBe(1);
    expect(stats.total).toBe(5);
  });

  it("never reports a response rate above 100%", () => {
    const stats = computePipelineStats([{ status: "applied" }, { status: "interview" }, { status: "offer" }]);
    expect(stats.responseRate).toBe(67);
    const allResponded = computePipelineStats([{ status: "interview" }, { status: "offer" }]);
    expect(allResponded.responseRate).toBe(100);
  });

  it("uses applied_at to count rejected / withdrawn applications", () => {
    expect(isAppliedRow({ status: "rejected", applied_at: "2026-01-01T00:00:00Z" })).toBe(true);
    expect(isAppliedRow({ status: "rejected", applied_at: null })).toBe(false);
    expect(isAppliedRow({ status: "saved" })).toBe(false);
  });

  it("returns a null response rate when nothing was applied to", () => {
    expect(computePipelineStats([{ status: "saved" }]).responseRate).toBeNull();
    expect(computePipelineStats([]).responseRate).toBeNull();
  });

  it("groups stats per session and fills empty sessions with zeros", () => {
    const map = computeStatsBySession(["a", "b"], [
      { session_id: "a", status: "applied" },
      { session_id: "a", status: "saved" },
    ]);
    expect(map.a.total).toBe(2);
    expect(map.a.applied).toBe(1);
    expect(map.b.total).toBe(0);
  });
});

describe("toSafeFileName", () => {
  it("strips path separators and reserved characters", () => {
    expect(toSafeFileName("Acme / Co: Engineer?")).toBe("Acme Co Engineer");
  });
  it("falls back when nothing usable remains", () => {
    expect(toSafeFileName("///")).toBe("resume");
    expect(toSafeFileName("...")).toBe("resume");
  });
});
