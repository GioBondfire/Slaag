import { childNameOf } from "./child-name.js";
import { type LoadContent, type Loaded, NOT_TRUE } from "./content-loader.js";

type AboutTest = "testAdded" | "testChanged" | "notEnoughTime";

const testContent =
  <T extends AboutTest>(screen: "test" | "plan"): LoadContent<T> =>
  async (deps, notice) => {
    const assessmentId = notice.need("assessmentId");
    const facts = await deps.prep.testFacts(assessmentId);
    const childName = await childNameOf(deps, notice);
    if (!facts || childName === null) return NOT_TRUE;
    const { subject, title, date } = facts;
    const content = { childName, subject, title, date };
    return { send: true, email: content, push: content, opens: { screen, reference: assessmentId } } as Loaded<T>;
  };

export const testAddedContent = testContent<"testAdded">("test");
export const testChangedContent = testContent<"testChanged">("test");
export const notEnoughTimeContent = testContent<"notEnoughTime">("plan");

/** `suggested`: a suggestion the parent has accepted or that no longer applies isn't sent (AC-E19). */
const strategyContent =
  <T extends "strategySwitched" | "strategySwitchSuggested">(which: "current" | "suggested"): LoadContent<T> =>
  async (deps, notice) => {
    const assessmentId = notice.need("assessmentId");
    const facts = await deps.prep.strategyFacts(assessmentId);
    const childName = await childNameOf(deps, notice);
    const strategy = facts?.[which];
    if (!facts || !strategy || childName === null) return NOT_TRUE;
    const { subject, title, date } = facts;
    return { send: true, email: { childName, subject, title, date, strategy }, push: { childName, subject, strategy }, opens: { screen: "plan", reference: assessmentId } } as Loaded<T>;
  };

export const strategySwitchedContent = strategyContent<"strategySwitched">("current");
export const strategySwitchSuggestedContent = strategyContent<"strategySwitchSuggested">("suggested");
