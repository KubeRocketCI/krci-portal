import { z } from "../../../../../zod.js";
import { k8sOperation } from "../../../common/index.js";
import { krciCommonLabels } from "./labels.js";

export const ciToolEnum = z.enum(["tekton", "gitlab"]);

// status.status values the UI maps for Codebase, CodebaseBranch, CDPipeline and Stage.
export const krciStatusEnum = z.enum(["created", "initialized", "in_progress", "failed"]);

export const krciConfigMapNamesEnum = z.enum(["edp-config", "krci-config"]);

export const gitProviderEnum = z.enum(["gerrit", "github", "gitlab", "bitbucket"]);

export const monitoringProviderEnum = z.enum(["grafana", "datadog"]);

export const protectedOperationsEnum = z.enum([k8sOperation.update, k8sOperation.delete]);

export const krciCommonLabelsSchema = z.object({
  [krciCommonLabels.editProtection]: z.string().optional(),
});
