import { z } from "../../../../../zod.js";
import { templateSchema } from "./index.js";

export type Template = z.infer<typeof templateSchema>;
