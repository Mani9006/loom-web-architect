import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

const jobs = [
  { status: "saved", applied_at: null, company: "Acme" },
  { status: "applied", applied_at: null, company: "Acme" },
  { status: "interview", applied_at: null, company: "Stripe" },
  { status: "offer", applied_at: null, company: "Stripe" },
];

// Minimal thenable query builder: every chained call returns itself and
// awaiting it resolves to the table's canned result.
function builder(result: unknown) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "in", "order", "limit"]) b[m] = () => b;
  b.then = (resolve: (v: unknown) => void) => resolve(result);
  return b;
}

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) =>
      table === "mc_tracked_jobs"
        ? builder({ data: jobs, error: null })
        : builder({ data: null, error: null, count: 2 }),
  },
}));

import StatsTab from "@/components/my-collection/StatsTab";

describe("StatsTab", () => {
  it("counts progressed jobs as applied and shows a bounded interview rate", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(<StatsTab sessionId="s1" />);
    });
    const text = host.textContent ?? "";
    expect(text).toContain("Pipeline funnel");
    // 3 of 4 jobs are applied-or-later; 2 of those 3 reached interview/offer.
    expect(text).toContain("67% of applications");
    expect(text).toContain("Top companies");
    expect(text).toContain("Stripe");
    act(() => root.unmount());
    host.remove();
  });
});
