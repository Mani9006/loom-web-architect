/* eslint-disable @typescript-eslint/no-explicit-any -- mc_* rows are read through the untyped client, like the rest of My Collection */
/**
 * "Tailor to job" pipeline shared by the Discover and Board tabs.
 *
 * It lives outside React on purpose. Radix unmounts inactive tabs, and when
 * each tab owned its own run, leaving the tab while the AI was working threw
 * the finished resume away. Here a run always ends in a saved resume (or a
 * visible error) wherever the user is in the app. The pending job is also kept
 * in sessionStorage so a page reload can pick it up again.
 */
import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { enqueueJob, resumeRowToMarkdown, waitForJob, type JobStatus } from "@/lib/mc-ai-jobs";
import { buildTailorPrompt, cleanTailoredMarkdown } from "@/lib/my-collection";

const TAILOR_TIMEOUT_MS = 6 * 60 * 1000;

export interface ActiveTailor {
  sessionId: string;
  company: string;
  title: string;
  /** Null until the Discover flow has created the board card. */
  trackedJobId: string | null;
  status: JobStatus;
}

export interface TailorRequest {
  sessionId: string;
  company: string;
  title: string;
  location?: string | null;
  jobDescription: string;
  /** The session's pinned resume; null means "use my most recent". */
  masterResumeId: string | null;
  /** Returns the board card to link the result to, creating it if needed. */
  getTrackedJobId: () => Promise<string>;
}

interface PendingTailor {
  aiJobId: string;
  userId: string;
  sessionId: string;
  trackedJobId: string;
  company: string;
  title: string;
  startedAt: number;
}

export interface TailorResult {
  sessionId: string;
  trackedJobId: string;
  resumeId: string;
}

let active: ActiveTailor | null = null;
const storeListeners = new Set<() => void>();
const doneListeners = new Set<(result: TailorResult) => void>();

function setActive(next: ActiveTailor | null) {
  active = next;
  storeListeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  storeListeners.add(listener);
  return () => {
    storeListeners.delete(listener);
  };
}

/** The tailor run in progress, if any. Only one runs at a time. */
export function useActiveTailor(): ActiveTailor | null {
  return useSyncExternalStore(subscribe, () => active, () => null);
}

/** Calls `listener` whenever a tailored resume has been saved. */
export function onTailorDone(listener: (result: TailorResult) => void): () => void {
  doneListeners.add(listener);
  return () => {
    doneListeners.delete(listener);
  };
}

const pendingKey = (sessionId: string) => `mc:pending-tailor:${sessionId}:v1`;

function writePending(pending: PendingTailor) {
  try {
    sessionStorage.setItem(pendingKey(pending.sessionId), JSON.stringify(pending));
  } catch {
    // sessionStorage can throw in private mode; only reload recovery is lost.
  }
}

function clearPending(sessionId: string) {
  try {
    sessionStorage.removeItem(pendingKey(sessionId));
  } catch {
    // non-fatal
  }
}

function readPending(sessionId: string): PendingTailor | null {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(pendingKey(sessionId)) ?? "null");
    return parsed?.aiJobId && parsed.trackedJobId && parsed.userId ? (parsed as PendingTailor) : null;
  } catch {
    return null;
  }
}

async function requireUserId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data?.user) throw new Error("You're signed out. Sign in and try again.");
  return data.user.id;
}

/**
 * Loads the resume the AI works from: the pinned one, else the user's most
 * recently edited. Always filtered by owner, because admin accounts can read
 * every user's resumes and "most recent" must never pick someone else's.
 * Returns "" when the user has no resume; throws when it couldn't be read.
 */
export async function loadMasterResumeMd(masterResumeId: string | null): Promise<string> {
  const userId = await requireUserId();
  const own = () => (supabase as any).from("resumes").select("*").eq("user_id", userId);
  if (masterResumeId) {
    const { data, error } = await own().eq("id", masterResumeId).maybeSingle();
    if (error) throw new Error(`Couldn't load your resume: ${error.message}`);
    const md = resumeRowToMarkdown(data);
    if (md) return md;
  }
  const { data, error } = await own().order("updated_at", { ascending: false }).limit(1);
  if (error) throw new Error(`Couldn't load your resume: ${error.message}`);
  return resumeRowToMarkdown((data ?? [])[0]);
}

/** Waits for the AI job, saves the resume and links it to its board card. */
async function finish(pending: PendingTailor, timeoutMs: number): Promise<void> {
  const job = await waitForJob(pending.aiJobId, {
    timeoutMs,
    onProgress: (status) => {
      if (active) setActive({ ...active, status });
    },
  });
  const markdown = cleanTailoredMarkdown(job.result ?? "");
  if (!markdown) throw new Error("The AI returned an empty resume. Try again.");

  // The session can expire, or another account sign in, during a long run.
  if ((await requireUserId()) !== pending.userId) return;

  const { data, error } = await (supabase as any)
    .from("mc_tailored_resumes")
    .insert({
      user_id: pending.userId,
      session_id: pending.sessionId,
      source_job_id: null,
      name: `${pending.company} — ${pending.title}`,
      cv_md: markdown,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message || "Couldn't save the tailored resume");
  // Saved: a reload from here on must not save it a second time.
  clearPending(pending.sessionId);

  const { error: linkError } = await (supabase as any)
    .from("mc_tracked_jobs")
    .update({ tailored_resume_id: data.id })
    .eq("id", pending.trackedJobId);
  if (linkError) console.error("[mc-tailor] couldn't link resume to card:", linkError.message);

  const result = { sessionId: pending.sessionId, trackedJobId: pending.trackedJobId, resumeId: data.id };
  doneListeners.forEach((listener) => listener(result));
  toast({
    title: "Tailored resume ready",
    description: `${pending.company} · ${pending.title}. Open it in the Resumes tab.`,
  });
}

function reportFailure(error: unknown) {
  toast({
    title: "Tailoring failed",
    description: error instanceof Error ? error.message : String(error),
    variant: "destructive",
  });
}

/** Tailors the user's resume to a job. Reports its own outcome; never throws. */
export async function tailorToJob(request: TailorRequest): Promise<void> {
  if (active) {
    toast({ title: "One resume at a time", description: `Still tailoring for ${active.company}.` });
    return;
  }
  const { sessionId, company, title } = request;
  setActive({ sessionId, company, title, trackedJobId: null, status: "queued" });
  try {
    const userId = await requireUserId();
    const masterResumeMd = await loadMasterResumeMd(request.masterResumeId);
    if (!masterResumeMd) {
      toast({
        title: "Create a resume first",
        description: "Tailoring needs a source resume. Create one in Resume Builder, then try again.",
        variant: "destructive",
      });
      return;
    }
    const trackedJobId = await request.getTrackedJobId();
    setActive({ sessionId, company, title, trackedJobId, status: "queued" });

    const { jobId } = await enqueueJob({
      kind: "tailor",
      sessionId,
      model: "sonnet-4-6",
      prompt: buildTailorPrompt({
        company,
        title,
        location: request.location,
        jobDescription: request.jobDescription,
        masterResumeMd,
      }),
      input: { tracked_job_id: trackedJobId, company, job_title: title },
    });
    const pending = { aiJobId: jobId, userId, sessionId, trackedJobId, company, title, startedAt: Date.now() };
    writePending(pending);
    await finish(pending, TAILOR_TIMEOUT_MS);
  } catch (e) {
    reportFailure(e);
  } finally {
    clearPending(sessionId);
    setActive(null);
  }
}

/** Picks up a run that a page reload interrupted. Safe to call on every mount. */
export async function resumePendingTailor(sessionId: string): Promise<void> {
  if (active) return;
  const pending = readPending(sessionId);
  if (!pending) return;
  setActive({
    sessionId,
    company: pending.company,
    title: pending.title,
    trackedJobId: pending.trackedJobId,
    status: "running",
  });
  try {
    if ((await requireUserId()) !== pending.userId) return;
    // Keep the original deadline, with time to collect an already finished job.
    const remaining = TAILOR_TIMEOUT_MS - (Date.now() - pending.startedAt);
    await finish(pending, Math.max(10_000, remaining));
  } catch (e) {
    reportFailure(e);
  } finally {
    clearPending(sessionId);
    setActive(null);
  }
}
