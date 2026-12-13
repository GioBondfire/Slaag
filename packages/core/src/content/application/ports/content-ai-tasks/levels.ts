import { z } from "zod";

export const IndexLevelSchema = z.enum(["term", "topic", "subtopic"]);
