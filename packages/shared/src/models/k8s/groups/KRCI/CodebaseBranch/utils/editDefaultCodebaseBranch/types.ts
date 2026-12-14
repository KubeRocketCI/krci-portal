import { editDefaultCodebaseBranchInputSchema } from "./schema.js";
import { z } from "../../../../../../../zod.js";

export type EditDefaultCodebaseBranchInput = z.infer<typeof editDefaultCodebaseBranchInputSchema>;
