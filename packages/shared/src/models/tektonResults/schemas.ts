import { z } from "../../zod.js";

// Protojson with EmitUnpopulated=true emits `null` for unpopulated message
// fields. These helpers coerce null → undefined so optional fields stay typed
// as `T | undefined` rather than `T | null | undefined`.
const nullableString = z
  .string()
  .nullish()
  .transform((v) => v ?? undefined);

export const tektonResultSummarySchema = z.object({
  record: z.string(),
  type: z.string(),
  // The API leaves the key out for UNKNOWN. A status of a newer Tekton Results is not UNKNOWN:
  // `resultStatusOf` gives FAILURE to an ended UNKNOWN.
  status: z
    .enum(["UNKNOWN", "SUCCESS", "FAILURE", "TIMEOUT", "CANCELLED", "UNRECOGNIZED"])
    .catch(({ value }) => (value == null ? "UNKNOWN" : "UNRECOGNIZED")),
  start_time: nullableString,
  end_time: nullableString,
  annotations: z.record(z.string(), z.unknown()).optional(),
});

export const tektonResultSchema = z.object({
  uid: z.string(),
  name: z.string(),
  create_time: z.string(),
  update_time: z.string(),
  summary: tektonResultSummarySchema.nullish().transform((v) => v ?? undefined),
  annotations: z.record(z.string(), z.unknown()).optional(),
  etag: z.string().optional(),
});

// No `.meta({ id })` wrappers — keeps these types out of the OpenAPI
// components section so external CLI tools don't generate conflicting models.
export const tektonResultsListOutputSchema = z.object({
  results: z.array(tektonResultSchema),
  nextPageToken: z.string().optional(),
});

const stepTerminatedSchema = z
  .object({
    containerID: z.string().optional(),
    exitCode: z.number().int(),
    finishedAt: z.string().optional(),
    message: z.string().optional(),
    reason: z.string().optional(),
    signal: z.number().int().optional(),
    startedAt: z.string().optional(),
  })
  .meta({ id: "StepTerminated" });

const decodedTaskRunStepStateSchema = z
  .object({
    name: z.string().optional(),
    container: z.string().optional(),
    imageID: z.string().optional(),
    running: z.object({ startedAt: z.string().optional() }).optional(),
    terminated: stepTerminatedSchema.optional(),
    waiting: z.object({ message: z.string().optional(), reason: z.string().optional() }).optional(),
    results: z
      .array(z.object({ name: z.string(), type: z.string().optional(), value: z.unknown().optional() }))
      .optional(),
  })
  .meta({ id: "TaskRunStep" });

const decodedTaskRunConditionSchema = z
  .object({
    type: z.string(),
    status: z.string(),
    reason: z.string().optional(),
    message: z.string().optional(),
    lastTransitionTime: z.string().optional(),
  })
  .meta({ id: "TaskRunCondition" });

const decodedTaskRunStatusSchema = z
  .object({
    podName: z.string(),
    conditions: z.array(decodedTaskRunConditionSchema).optional(),
    steps: z.array(decodedTaskRunStepStateSchema).optional(),
    startTime: z.string().optional(),
    completionTime: z.string().optional(),
    taskResults: z
      .array(z.object({ name: z.string(), type: z.string().optional(), value: z.unknown().optional() }))
      .optional(),
    results: z
      .array(z.object({ name: z.string(), type: z.string().optional(), value: z.unknown().optional() }))
      .optional(),
    taskSpec: z.unknown().optional(),
    annotations: z.record(z.string(), z.string()).optional(),
    spanContext: z.record(z.string(), z.string()).optional(),
    sidecars: z.array(z.unknown()).optional(),
  })
  .meta({ id: "TaskRunStatus" });

const decodedTaskRunMetadataSchema = z
  .object({
    name: z.string(),
    namespace: z.string(),
    uid: z.string(),
    labels: z.record(z.string(), z.string()).optional(),
    annotations: z.record(z.string(), z.string()).optional(),
    creationTimestamp: z.string().optional(),
    resourceVersion: z.string().optional(),
    generation: z.number().int().optional(),
  })
  .meta({ id: "TaskRunMetadata" });

const decodedTaskRunSchema = z
  .object({
    apiVersion: z.string(),
    kind: z.string(),
    metadata: decodedTaskRunMetadataSchema,
    spec: z.object({
      params: z.array(z.object({ name: z.string(), value: z.unknown().optional() })).optional(),
      taskRef: z
        .object({
          name: z.string().optional(),
          kind: z.string().optional(),
          apiVersion: z.string().optional(),
          resolver: z.string().optional(),
        })
        .optional(),
      serviceAccountName: z.string().optional(),
      timeout: z.string().optional(),
      workspaces: z.array(z.record(z.string(), z.unknown())).optional(),
    }),
    status: decodedTaskRunStatusSchema,
  })
  .meta({ id: "TaskRun" });

export const taskRunRecordsOutputSchema = z
  .object({
    taskRuns: z.array(decodedTaskRunSchema),
  })
  .meta({ id: "TaskRunRecordsResponse" });

const decodedCustomRunSchema = z
  .object({
    apiVersion: z.string(),
    kind: z.string(),
    metadata: decodedTaskRunMetadataSchema,
    spec: z.object({
      customRef: z
        .object({ apiVersion: z.string().optional(), kind: z.string().optional(), name: z.string().optional() })
        .optional(),
      params: z.array(z.object({ name: z.string(), value: z.unknown().optional() })).optional(),
    }),
    status: z
      .object({
        conditions: z.array(decodedTaskRunConditionSchema).optional(),
        startTime: z.string().optional(),
        completionTime: z.string().optional(),
      })
      .optional(),
  })
  .meta({ id: "CustomRun" });

export const customRunRecordsOutputSchema = z
  .object({
    customRuns: z.array(decodedCustomRunSchema),
  })
  .meta({ id: "CustomRunRecordsResponse" });
