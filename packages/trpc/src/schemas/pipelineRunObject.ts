import { z } from "@my-project/shared";

/** In progress: `Pending`, `Running`, `Cancelling`. A client accepts an unknown value. */
export const PIPELINE_RUN_STATUSES = [
  "Pending",
  "Running",
  "Cancelling",
  "Succeeded",
  "Failed",
  "Timeout",
  "Cancelled",
  "Unknown",
] as const;

export type PipelineRunStatus = (typeof PIPELINE_RUN_STATUSES)[number];

export const pipelineRunStatusSchema = z
  .enum(PIPELINE_RUN_STATUSES)
  .describe("`Pending`, `Running` and `Cancelling` mean in progress; the other values are end statuses.");

const time = z.string().nullable();

export const pipelineRunOriginSchema = z
  .enum(["live", "archived"])
  .describe(
    "`live`: the cluster copy of the run. `archived`: the run history copy. " +
      "An ended run that both stores hold is `live` in a list and `archived` in a read."
  );

/** No `.strict()` on the response objects: a client ignores a field that it does not know. */
export const pipelineRunObjectSchema = z.object({
  name: z.string(),
  namespace: z.string(),
  project: z.string().nullable(),
  branch: z.string().nullable().describe("Git branch name. For a Review run, the target Branch of the change."),
  sourceBranch: z
    .string()
    .nullable()
    .describe(
      "The Git branch that the change comes from, for a run with a change number: a Review run, and a Build run " +
        "that Git starts after the merge. Null for a run with no change number, and for a Gerrit change."
    ),
  changeNumber: z.string().nullable(),
  changeUrl: z.string().nullable(),
  author: z.string().nullable(),
  type: z.string().nullable(),
  pipeline: z.string().nullable(),
  deployment: z.string().nullable().describe("The Deployment of a deploy or clean run."),
  environment: z
    .string()
    .nullable()
    .describe("The Environment name in the Deployment: the value that the list filter `environment` takes."),
  status: pipelineRunStatusSchema,
  message: z.string().nullable(),
  startTime: time,
  completionTime: time,
  commitSha: z
    .string()
    .nullable()
    .describe(
      "A full commit SHA of 40 hexadecimal characters, or null. The Result annotation `app.edp.epam.com/git-commit-sha` " +
        "when it holds one; for a Build run, else the `commit` result of the Task `fetch-repository`. " +
        "A Build run that the Portal starts has no SHA in the annotation. A list item has the annotation SHA only " +
        "when the Portal could not read its TaskRuns or run records, and for an archived item whose Tekton Result " +
        "does not carry the label `app.edp.epam.com/pipelinetype`."
    ),
  gitTag: z
    .string()
    .nullable()
    .describe(
      "The Git tag that a Build run recorded: its `VCS_TAG` result. Null for a run that is not a Build run, for a " +
        "Build run with no `VCS_TAG` result, for an archived list item whose Tekton Result does not carry the " +
        "label `app.edp.epam.com/pipelinetype`, and for a list item whose run records the Portal could not read: " +
        "read the run by name."
    ),
  rerunOf: z
    .string()
    .nullable()
    .describe(
      "The name of the immediate Source run. Null if there is no Rerun label or if the archived list item's " +
        "Tekton Result does not carry it. A full archived read uses the stored PipelineRun record."
    ),
  autoDeploy: z
    .boolean()
    .describe(
      "True when the run has the label `app.edp.epam.com/cdstagedeploy`, which the codebase operator writes on a " +
        "Deploy run that AutoDeploy starts. A Rerun of such a run keeps the label. False for an archived list item " +
        "whose Tekton Result does not carry the label. A full archived read uses the stored PipelineRun record."
    ),
  versions: z
    .array(
      z.object({
        project: z.string(),
        version: z.string().describe("The `imageTag` of the payload entry."),
        customValues: z
          .boolean()
          .nullable()
          .describe("Null when the payload entry has none, as for AutoDeploy, or when it is not a boolean."),
      })
    )
    .nullable()
    .describe(
      "The Versions that a Deploy run requests: the parsed `APPLICATIONS_PAYLOAD` param, sorted by `project`. " +
        "Null for a run that is not a Deploy run, for a param that is absent or is not a JSON object of entries " +
        "with a string `imageTag` (one bad entry nulls the whole list), and for an archived list item, which holds " +
        "no params: read the run by name."
    ),
  origin: pipelineRunOriginSchema,
  portalUrl: z.string().nullable(),
});

export const pipelineRunStepSchema = z.object({
  name: z.string(),
  status: pipelineRunStatusSchema.describe(
    "A Step that did not run after an earlier failure is `Cancelled`; its exit code can be 1."
  ),
  exitCode: z.number().int().nullable(),
  startTime: time.describe(
    "The time at which the Step starts to work, not the start of its container. Null for a Step that waits and for " +
      "a Step that an earlier failure or a stop kept from running."
  ),
  completionTime: time,
});

export const pipelineRunTaskSchema = z.object({
  name: z.string(),
  status: pipelineRunStatusSchema,
  message: z
    .string()
    .nullable()
    .describe(
      "The message of the TaskRun condition, for each status, as Tekton gives it; a Task that passed has a " +
        "standard text. It holds the cause when a Task fails or does not start and no Step failed: a pod that " +
        "cannot be created, an image that cannot be pulled. Null with no condition or an empty message."
    ),
  startTime: time,
  completionTime: time,
  retries: z.number().int().min(0),
  steps: z.array(pipelineRunStepSchema),
});

export const pipelineRunResultSchema = z.object({
  name: z.string(),
  value: z.string().describe("An array or object value is JSON text."),
});

export const FAILURE_EXCERPT_LINES = 25;
export const FAILURE_EXCERPT_LINE_WIDTH = 500;

export const pipelineRunFailureCauseSchema = z.object({
  task: z
    .string()
    .describe(
      "The Task with status `Failed` or `Timeout` that ended first. " +
        "For a `Timeout` run with no such Task: the `Cancelled` Task that ended first."
    ),
  step: z.string().nullable().describe("The first Step in sequence with an exit code that is not zero."),
  excerpt: z
    .string()
    .nullable()
    .describe(
      `The last ${FAILURE_EXCERPT_LINES} lines of the log of the failed Step, with the Step prefix and the control ` +
        "characters removed; a line with carriage returns keeps its last state. " +
        `A line longer than ${FAILURE_EXCERPT_LINE_WIDTH} characters is cut and ends with \`…\`. ` +
        "With no failed Step, or no line with the prefix of the failed Step: the Task log, each line with its Step prefix. " +
        "Null when the run is live, the run history stores no log of the Task, or the cluster still has the ended " +
        "run and its stored log cannot be read."
    ),
});

export const pipelineRunReadSchema = pipelineRunObjectSchema.extend({
  results: z.array(pipelineRunResultSchema),
  tasks: z.array(pipelineRunTaskSchema),
  failureCause: pipelineRunFailureCauseSchema.nullable(),
});

export const PIPELINE_RUN_VIEWS = ["basic", "full"] as const;

export type PipelineRunView = (typeof PIPELINE_RUN_VIEWS)[number];

export const pipelineRunViewSchema = z
  .enum(PIPELINE_RUN_VIEWS)
  .optional()
  .default("full")
  .describe(
    "`full`: the whole PipelineRun. `basic`: the fields of `PipelineRunBasic`; a later minor version can add " +
      "fields to it, never remove one."
  );

export const pipelineRunBasicSchema = pipelineRunReadSchema
  .pick({
    name: true,
    namespace: true,
    project: true,
    branch: true,
    changeNumber: true,
    type: true,
    deployment: true,
    environment: true,
    status: true,
    message: true,
    startTime: true,
    completionTime: true,
    commitSha: true,
    gitTag: true,
    rerunOf: true,
    portalUrl: true,
    failureCause: true,
  })
  .meta({ id: "PipelineRunBasic" });

/** Full first: a full answer also passes the basic schema, and a union keeps the first match. */
export const pipelineRunGetOutputSchema = z.union([pipelineRunReadSchema, pipelineRunBasicSchema]);

export type PipelineRunObject = z.infer<typeof pipelineRunObjectSchema>;
export type PipelineRunTaskObject = z.infer<typeof pipelineRunTaskSchema>;
export type PipelineRunStepObject = z.infer<typeof pipelineRunStepSchema>;
export type PipelineRunRead = z.infer<typeof pipelineRunReadSchema>;
export type PipelineRunBasic = z.infer<typeof pipelineRunBasicSchema>;
