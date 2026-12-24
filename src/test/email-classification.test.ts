import { describe, expect, it } from "vitest";
import { deterministicClassification } from "../../supabase/functions/_shared/email-classification";

const classify = (text: string) => deterministicClassification(text)?.classification ?? null;

describe("email classification", () => {
  it.each([
    "We have decided to move forward with other candidates for this position.",
    "Thank you for taking the time to interview with us. Unfortunately, we will not be moving forward.",
    "We have chosen to move forward with another applicant for the position. You were not selected.",
    "Thank you for interviewing with Acme. We’ve decided not to move forward with your application.",
    "Unfortunately, the role has been filled.",
  ])("reads rejections as rejections: %s", (text) => expect(classify(text)).toBe("reject"));

  it.each([
    "Thank you for applying to Acme! If you are not selected for this position, keep an eye on our jobs page.",
    "Thanks for applying. If your background is a match, we will reach out to schedule an interview.",
    "We received your application. Selected candidates will be invited to an interview.",
    "Your application was sent to Stripe",
  ])("does not act on outcomes a receipt only describes: %s", (text) => expect(classify(text)).toBe("confirmation"));

  it.each([
    "We are pleased to offer you the role of Senior Engineer.",
    "Please find your offer letter attached.",
    "We would like to extend you an offer for the Backend Engineer position.",
  ])("reads offers: %s", (text) => expect(classify(text)).toBe("offer"));

  it.each([
    "We'd like to invite you to an interview next week.",
    "Please schedule your interview using the link below.",
    "What is your availability for a call on Tuesday?",
    "Interview confirmation: Tuesday 3pm",
    "We have decided to move forward with your application for the position. Please schedule a call.",
  ])("reads interview invites: %s", (text) => expect(classify(text)).toBe("interview_invite"));

  it("reads assessments, but not ones already completed", () => {
    expect(classify("Please complete the HackerRank coding challenge.")).toBe("take_home");
    expect(classify("Thank you for completing the coding challenge. The team is reviewing it.")).toBeNull();
    expect(classify("Join our karate club")).toBeNull();
  });

  it("leaves ambiguous wording to the LLM", () => {
    expect(classify("Unfortunately the interviewer is out sick. Can we reschedule your interview?")).toBeNull();
    expect(classify("We are pleased to offer you the role. Unfortunately we cannot cover relocation.")).toBeNull();
    expect(classify("Read about our interview process on the blog.")).toBeNull();
    expect(classify("Weekly newsletter")).toBeNull();
  });
});
