import { z } from "../../../../../zod.js";
import { codebaseImageStreamSchema, codebaseImageStreamTagSchema } from "./schema.js";

export type CodebaseImageStreamTag = z.infer<typeof codebaseImageStreamTagSchema>;

export type CodebaseImageStream = z.infer<typeof codebaseImageStreamSchema>;
