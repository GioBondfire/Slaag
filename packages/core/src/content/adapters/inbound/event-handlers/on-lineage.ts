import { SYSTEM } from "../../../../shared/kernel/actor.js";
import type { HandlerFactory } from "./types.js";

const actor = SYSTEM("content-lineage");

/** FactsMerged / FactSplit → RepointQuestionsAfterLineage. */
export const onLineage: HandlerFactory = (content) => ({
  FactsMerged: [async (e) => void (await content.repointQuestionsAfterLineage({ actor, from: e.payload.from, into: [e.payload.into] }))],
  FactSplit: [async (e) => void (await content.repointQuestionsAfterLineage({ actor, from: [e.payload.from], into: e.payload.into }))],
});
