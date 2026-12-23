import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  inserts: [] as { table: string; row: Record<string, unknown> }[],
  updates: [] as { table: string; row: Record<string, unknown> }[],
  filters: [] as [string, string, unknown][],
  toasts: [] as { title: string; variant?: string }[],
  resolveJob: null as null | ((job: unknown) => void),
  rejectJob: null as null | ((e: Error) => void),
  enqueue: vi.fn(async () => ({ jobId: "ai-1" })),
}));

vi.mock("@/hooks/use-toast", () => ({ toast: (t: { title: string }) => h.toasts.push(t) }));
vi.mock("@/lib/mc-ai-jobs", async (original) => ({
  ...(await original<typeof import("@/lib/mc-ai-jobs")>()),
  enqueueJob: h.enqueue,
  waitForJob: () => new Promise((resolve, reject) => { h.resolveJob = resolve; h.rejectJob = reject; }),
}));
vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    const q: Record<string, unknown> = {};
    const row = table === "resumes" ? { personal_info: { fullName: "Jane" } } : { id: "resume-1" };
    for (const m of ["select", "order"]) q[m] = () => q;
    q.eq = (col: string, val: unknown) => { h.filters.push([table, col, val]); return q; };
    q.insert = (r: Record<string, unknown>) => { h.inserts.push({ table, row: r }); return q; };
    q.update = (r: Record<string, unknown>) => { h.updates.push({ table, row: r }); return q; };
    q.limit = async () => ({ data: [row], error: null });
    q.single = q.maybeSingle = async () => ({ data: row, error: null });
    return q;
  };
  return { supabase: { from, auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } } };
});

import { onTailorDone, resumePendingTailor, tailorToJob } from "@/lib/mc-tailor";

const request = {
  sessionId: "s1",
  company: "Acme",
  title: "Engineer",
  jobDescription: "Build things",
  masterResumeId: null,
  getTrackedJobId: async () => "card-1",
};
const waiting = () => vi.waitFor(() => expect(h.resolveJob).not.toBeNull());

describe("tailorToJob", () => {
  beforeEach(() => {
    sessionStorage.clear();
    h.inserts.length = h.updates.length = h.filters.length = h.toasts.length = 0;
    h.resolveJob = h.rejectJob = null;
    h.enqueue.mockClear();
  });

  it("saves and links the result with no component mounted", async () => {
    const done = vi.fn();
    const off = onTailorDone(done);
    const run = tailorToJob(request);
    await waiting();
    h.resolveJob!({ result: "```markdown\n# Jane\n```" });
    await run;
    off();
    expect(h.inserts).toEqual([{ table: "mc_tailored_resumes", row: expect.objectContaining({ cv_md: "# Jane", session_id: "s1" }) }]);
    expect(h.updates[0].row).toEqual({ tailored_resume_id: "resume-1" });
    expect(done).toHaveBeenCalledWith({ sessionId: "s1", trackedJobId: "card-1", resumeId: "resume-1" });
    expect(sessionStorage).toHaveLength(0);
  });

  it("only reads the signed-in user's resumes", async () => {
    const run = tailorToJob(request);
    await waiting();
    h.resolveJob!({ result: "x" });
    await run;
    expect(h.filters).toContainEqual(["resumes", "user_id", "u1"]);
  });

  it("runs one at a time and frees the slot after a failure", async () => {
    const run = tailorToJob(request);
    await waiting();
    await tailorToJob({ ...request, company: "Other" });
    expect(h.enqueue).toHaveBeenCalledTimes(1);
    h.rejectJob!(new Error("The AI is busy right now."));
    await run;
    expect(h.toasts.at(-1)).toMatchObject({ title: "Tailoring failed", variant: "destructive" });
    expect(h.inserts).toHaveLength(0);

    h.resolveJob = null;
    const again = tailorToJob(request);
    await waiting();
    h.resolveJob!({ result: "ok" });
    await again;
    expect(h.inserts).toHaveLength(1);
  });

  it("collects a run interrupted by a reload, once", async () => {
    sessionStorage.setItem("mc:pending-tailor:s1:v1", JSON.stringify({
      aiJobId: "ai-9", userId: "u1", sessionId: "s1", trackedJobId: "card-1", company: "Acme", title: "Engineer", startedAt: Date.now(),
    }));
    const run = resumePendingTailor("s1");
    await waiting();
    h.resolveJob!({ result: "# Jane" });
    await run;
    await resumePendingTailor("s1");
    expect(h.enqueue).not.toHaveBeenCalled();
    expect(h.inserts).toHaveLength(1);
  });
});
