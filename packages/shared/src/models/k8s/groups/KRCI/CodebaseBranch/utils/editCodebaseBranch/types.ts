import { editCodebaseBranchInputSchema } from "./schema.js";
import { z } from "../../../../../../../zod.js";

export type EditCodebaseBranchInput = z.infer<typeof editCodebaseBranchInputSchema>;
