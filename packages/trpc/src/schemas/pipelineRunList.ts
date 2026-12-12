import { getStageResourceName, isSafeCELStringContent, reviewRunHistorySchema } from "@my-project/shared";
import { z } from "zod";
import { cursorInputSchema, limitInputSchema, nextCursorSchema } from "../utils/collection/index.js";
import { optionalNamespaceSchema } from "./pipelineRunNamespace.js";
import { pipelineRunObjectSchema, pipelineRunStatusSchema } from "./pipelineRunObject.js";
import { MAX_LABEL_VALUE_LENGTH, tektonInputSchemas } from "./tektonInput.js";

export const PIPELINE_RUN_LIST_DEFAULT_LIMIT = 10;
export const PIPELINE_RUN_LIST_MAX_LIMIT = 50;

const labelName = tektonInputSchemas.dnsLabel;

/** The value goes into a CEL literal of the run history filter. */
const literalText = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine(isSafeCELStringContent, {
      params: { rule: "must not hold quotes, backticks, backslashes or control characters" },
    });

/** Each rule of a custom issue is public text: `invalidInputParams` sends it. */
function needs(ctx: z.RefinementCtx, field: string, other: string): void {
  ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], params: { rule: `needs ${other}` } });
}

export const pipelineRunListInputSchema = z
  .object({
    namespace: optionalNamespaceSchema,
    project: labelName.optional(),
    changeNumber: z
      .string()
      .regex(/^\d{1,20}$/)
      .describe(
        "The number of the merge request or pull request. Matches each run type. Needs `project`. " +
          "The Portal does not check the number against the Git server."
      )
      .optional(),
    author: literalText(253).describe("The Git author of the change.").optional(),
    branch: tektonInputSchemas.gitBranchName
      .describe(
        "The Git branch name, as the Git server names it. For a Review run, the target branch. Needs `project`."
      )
      .optional(),
    sourceBranch: tektonInputSchemas.gitBranchName
      .describe(
        "The Git branch that a change comes from, as the Git server names it. Matches each run type with a change " +
          "number. Needs `project`. The Portal does not check the name against the Git server."
      )
      .optional(),
    type: labelName.describe("The pipeline type, for example `build`, `review`, `deploy`.").optional(),
    status: pipelineRunStatusSchema.optional(),
    deployment: labelName.optional(),
    environment: labelName.describe("The Environment name in the Deployment. Needs `deployment`.").optional(),
    limit: limitInputSchema(PIPELINE_RUN_LIST_DEFAULT_LIMIT, PIPELINE_RUN_LIST_MAX_LIMIT),
    cursor: cursorInputSchema,
  })
  .strict()
  .superRefine((input, ctx) => {
    if (input.changeNumber !== undefined && input.project === undefined) needs(ctx, "changeNumber", "project");
    if (input.branch !== undefined && input.project === undefined) needs(ctx, "branch", "project");
    if (input.sourceBranch !== undefined && input.project === undefined) needs(ctx, "sourceBranch", "project");
    if (input.environment !== undefined && input.deployment === undefined) needs(ctx, "environment", "deployment");
    if (
      input.environment !== undefined &&
      input.deployment !== undefined &&
      getStageResourceName(input.deployment, input.environment).length > MAX_LABEL_VALUE_LENGTH
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["environment"],
        params: { rule: `and deployment must have ${MAX_LABEL_VALUE_LENGTH - 1} or fewer characters in total` },
      });
    }
  });

export const pipelineRunListSchema = z.object({
  items: z
    .array(pipelineRunObjectSchema)
    .describe(
      "Live and archived PipelineRuns, one item for each name, newest first: a live run by its creation time, " +
        "an archived run by the end of its first Task, so a run of an older Revision can come first. " +
        "With `project`, `changeNumber` and type `review`, the run of a Revision is the item with its head SHA " +
        "in `commitSha`. An empty list has two causes: the run does not exist yet, or a filter value is wrong."
    ),
  nextCursor: nextCursorSchema,
  archive: reviewRunHistorySchema.describe(
    "The state of the run history. With `notConfigured` or `unreachable`, the items are the live runs only."
  ),
});

export type PipelineRunListInput = z.infer<typeof pipelineRunListInputSchema>;
export type PipelineRunList = z.infer<typeof pipelineRunListSchema>;
export type RunHistoryState = PipelineRunList["archive"];
