import { describe, expect, it } from "vitest";
import {
  emailStatusUpdate,
  isForwardStatusMove,
  matchEmailToJob,
  normalizeEmailBody,
} from "../../supabase/functions/_shared/email-job-matching";

const job = (id: string, company: string, job_title = "Software Engineer", status = "applied") => ({ id, company, job_title, status });
const mail = (from: string, subject: string, body = "") => ({ from, subject, body });
const matchId = (jobs: ReturnType<typeof job>[], email: ReturnType<typeof mail>) => matchEmailToJob(jobs, email).job?.id ?? null;

describe("matching email to board cards", () => {
  it("matches by sender name, sender domain, subject, or application mail body", () => {
    const jobs = [job("s", "Stripe, Inc."), job("b", "Bank of America")];
    expect(matchId(jobs, mail("Stripe <no-reply@us.greenhouse-mail.io>", "Thank you for applying"))).toBe("s");
    expect(matchId(jobs, mail("jane@stripe.com", "Quick chat?"))).toBe("s");
    expect(matchId(jobs, mail("HR <hr@careers.bankofamerica.com>", "Next steps"))).toBe("b");
    expect(matchId(jobs, mail("noreply@myworkday.com", "Update", "Your application to Bank of America was received"))).toBe("b");
  });

  it("does not match parts of words or everyday uses of a company name", () => {
    expect(matchId([job("m", "Meta")], mail("a@news.com", "Your metadata", "metadata for the position"))).toBeNull();
    expect(matchId([job("t", "Target")], mail("a@news.com", "Sale", "Hit your target weight"))).toBeNull();
  });

  it("does not move a card because another company's job has the same title", () => {
    const result = matchEmailToJob([job("s", "Stripe")], mail("hr@acme.com", "Interview for Software Engineer"));
    expect(result).toEqual({ relevant: false, job: null });
  });

  it("ignores job board digests but accepts their application receipts", () => {
    const jobs = [job("s", "Stripe")];
    expect(matchId(jobs, mail("LinkedIn <jobalerts-noreply@linkedin.com>", "Software Engineer at Stripe", "New position. Apply now"))).toBeNull();
    expect(matchId(jobs, mail("LinkedIn <jobs-noreply@linkedin.com>", "Your application was sent to Stripe"))).toBe("s");
  });

  it("does not treat the hiring platform's domain as the employer", () => {
    expect(matchId([job("g", "Greenhouse")], mail("Acme <no-reply@greenhouse.io>", "Thank you for applying to Acme"))).toBeNull();
  });

  it("picks the right card when a company has several", () => {
    const jobs = [job("de", "Stripe", "Data Engineer"), job("sde", "Stripe", "Senior Data Engineer")];
    expect(matchId(jobs, mail("hr@stripe.com", "Senior Data Engineer interview"))).toBe("sde");
    expect(matchId(jobs, mail("hr@stripe.com", "Data Engineer interview"))).toBe("de");
    expect(matchEmailToJob(jobs, mail("hr@stripe.com", "Your application"))).toEqual({ relevant: true, job: null });
    expect(matchId([jobs[0], { ...jobs[1], status: "saved" }], mail("hr@stripe.com", "Your application"))).toBe("de");
  });
});

describe("automatic card moves", () => {
  it("never undoes progress or reopens a withdrawn application", () => {
    expect(isForwardStatusMove("applied", "interview")).toBe(true);
    expect(isForwardStatusMove("interview", "applied")).toBe(false);
    expect(isForwardStatusMove("rejected", "interview")).toBe(false);
    expect(isForwardStatusMove("rejected", "rejected")).toBe(false);
    expect(isForwardStatusMove("offer", "rejected")).toBe(true);
    expect(isForwardStatusMove("withdrawn", "applied")).toBe(false);
    expect(isForwardStatusMove("withdrawn", "rejected")).toBe(false);
    expect(isForwardStatusMove("hold", "applied")).toBe(false);
    expect(isForwardStatusMove("hold", "interview")).toBe(true);
  });

  it("fills in a missing applied date only", () => {
    expect(emailStatusUpdate({ applied_at: null }, "rejected", "2026-01-02")).toEqual({ status: "rejected", applied_at: "2026-01-02" });
    expect(emailStatusUpdate({ applied_at: "2026-01-01" }, "interview", "2026-01-02")).toEqual({ status: "interview" });
  });
});

describe("normalizeEmailBody", () => {
  it("decodes entities, drops markup and keeps block breaks", () => {
    expect(normalizeEmailBody("<style>p{}</style><p>We&#39;re sorry</p><p>A&nbsp;&amp;&#x20;B</p>")).toBe("We're sorry\nA & B");
  });
  it("joins hard-wrapped plain text", () => {
    expect(normalizeEmailBody("we will not be\r\nmoving forward\r\n\r\nThanks")).toBe("we will not be moving forward\nThanks");
  });
});
