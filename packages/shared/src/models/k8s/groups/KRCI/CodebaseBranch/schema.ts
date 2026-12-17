import { z } from "../../../../../zod.js";
import {
  kubeObjectBaseDraftSchema,
  kubeObjectBaseSchema,
  kubeObjectDraftMetadataSchema,
  kubeObjectMetadataSchema,
} from "../../../common/index.js";
import { codebaseBranchLabels } from "./labels.js";
import { krciCommonLabelsSchema, krciStatusEnum } from "../common/index.js";

export const codebaseBranchStatusEnum = krciStatusEnum;

export const codebaseBranchResultEnum = z.enum(["success", "error"]);

const codebaseBranchSpecSchema = z.object({
  branchName: z.string(),
  codebaseName: z.string(),
  fromCommit: z.string(),
  pipelines: z.record(z.string(), z.string()).nullable().optional(),
  release: z.boolean(),
  version: z.string().nullable().optional(),
});

// Lenient standard k8s metav1.Condition shape: only type/status are guaranteed,
// reason/message/lastTransitionTime vary by controller implementation.
const codebaseBranchConditionSchema = z.object({
  type: z.string(),
  status: z.string(),
  reason: z.string().optional(),
  message: z.string().optional(),
  lastTransitionTime: z.string().optional(),
});

const codebaseBranchStatusSchema = z.object({
  action: z.string(),
  build: z.string().nullable().optional(),
  conditions: z.array(codebaseBranchConditionSchema).optional(),
  detailedMessage: z.string().optional(),
  failureCount: z.number().int(),
  git: z.string().optional(),
  lastSuccessfulBuild: z.string().nullable().optional(),
  lastTimeUpdated: z.string().datetime(),
  result: codebaseBranchResultEnum,
  // The operator types status.status as a free-form string (codebaseBranchStatusEnum
  // lists only the values the UI maps); keep this lenient to match the CRD.
  status: z.string(),
  username: z.string(),
  value: z.string(),
  versionHistory: z.array(z.string()).nullable().optional(),
});

const codebaseBranchLabelsSchema = krciCommonLabelsSchema.extend({
  [codebaseBranchLabels.codebase]: z.string(),
  // Present only when the codebase-operator has flagged this branch as stale.
  [codebaseBranchLabels.stale]: z.string().optional(),
});

export const codebaseBranchSchema = kubeObjectBaseSchema.extend({
  metadata: kubeObjectMetadataSchema.extend({
    labels: codebaseBranchLabelsSchema,
  }),
  spec: codebaseBranchSpecSchema,
  status: codebaseBranchStatusSchema.optional(),
});

export const codebaseBranchDraftSchema = kubeObjectBaseDraftSchema.extend({
  metadata: kubeObjectDraftMetadataSchema.extend({
    labels: codebaseBranchLabelsSchema,
  }),
  spec: codebaseBranchSpecSchema,
});
