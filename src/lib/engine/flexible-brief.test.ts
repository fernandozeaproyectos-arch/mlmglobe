import { expect, it } from "vitest";
import { sufficiency, isLowRiskSecondary } from "./brief";
import { sourceBrief } from "./source-brief";
import { groundDraft, draftHtml } from "./grounding";
import { autoVerificationProblems } from "./autopublish";
const headline = "Acme Highlights Its New Distributor Training Program";
const text = "Acme introduced a training program for 200 independent distributors in Mexico. The program includes 12 workshops covering its products and business operations. The company described the program in its November 2026 announcement.";
const input = { headline, text, subjects:["Acme"],publication:"Industry News",url:"https://example.com/news",published:"2026-11-10" };
it("accepts a sourced industry development without requiring a known event verb", () => {
  expect(sufficiency(text, headline,["Acme"]).ok).toBe(true);
  const draft=sourceBrief(input);expect(draft).not.toBeNull();expect(draft!.title).not.toBe(headline);
  const evidence=`${headline}. ${text} Industry News`;
  const grounded=groundDraft(draft!,evidence);expect(grounded.open_questions).toEqual([]);
  expect(autoVerificationProblems({ title:grounded.title,dek:grounded.dek,bodyHtml:draftHtml(grounded,"en"),evidence,primaryTier:"tier_d",primaryVerified:true,enhanced:false,selfNames:["Industry News"],fastTrack:true,sourceHeadline:headline })).toEqual([]);
});
it("allows ordinary acquisition coverage while preserving sensitive-topic review", () => {
  expect(isLowRiskSecondary("acquisition","Acme acquires Example Platform in Mexico")).toBe(true);
  expect(isLowRiskSecondary("acquisition","Acme acquires a company under court investigation")).toBe(false);
});
it("still requires an identified subject, substantive source facts and correct modality", () => {
  expect(sourceBrief({...input,subjects:[]})).toBeNull();
  expect(sourceBrief({...input,text:"Acme is an outstanding company with excellent products."})).toBeNull();
  expect(sourceBrief({...input,headline:"Acme plans to introduce Distributor Training Program"})).toBeNull();
  expect(sufficiency("Acme is excellent.",headline,["Acme"]).ok).toBe(false);
  expect(isLowRiskSecondary("other","Acme product cures disease")).toBe(false);
});
