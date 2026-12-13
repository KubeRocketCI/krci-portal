import { fixedPipelineName, k8sTriggerTemplateConfig, type Stage, type TriggerTemplate } from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import { K8sClient } from "../../clients/k8s/index.js";
import { tektonInputSchemas } from "../../schemas/tektonInput.js";
import { mapWithConcurrency } from "../../utils/mapWithConcurrency/index.js";
import { validationCause } from "../../utils/restErrorReason/index.js";
import { withAccess } from "../pipelineRun/apiErrors.js";
import { getResourceOrUndefined } from "../pipelineRun/lookup.js";
import { hasEnvironmentPage, type TemplatePipelines } from "./stage.js";

/** Bounds the parallel calls of one request to the Kubernetes API. */
const TRIGGER_TEMPLATE_READ_CONCURRENCY = 8;

/** The webhook admits two Stages with one `spec.name` in one Deployment. */
export function findEnvironment(environments: readonly Stage[], deployment: string, environment: string): Stage {
  const named = environments.filter(({ spec }) => spec.name === environment);
  const found = named.find(hasEnvironmentPage) ?? named[0];
  if (!found) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `stage '${environment}' of cdpipeline '${deployment}' not found`,
      cause: validationCause("environment_not_found", { deployment, environment }),
    });
  }
  return found;
}

/** A Stage value that is not a Kubernetes name is not read: the Kubernetes client refuses some of them with 400, which fails the page. */
export async function readTemplatePipelines(
  k8sClient: Pick<K8sClient, "getResource">,
  namespace: string,
  stages: readonly Stage[]
): Promise<TemplatePipelines> {
  const names = [
    ...new Set(
      stages
        .flatMap(({ spec }) => [spec.triggerTemplate, spec.cleanTemplate])
        .filter((name): name is string => tektonInputSchemas.k8sSubdomainName.safeParse(name).success)
    ),
  ];
  // `get`: the verb of the build call; a Role can grant it without `list`.
  const pipelines = await withAccess("TriggerTemplates", "get", namespace, () =>
    mapWithConcurrency(names, TRIGGER_TEMPLATE_READ_CONCURRENCY, async (name) => {
      const template = await getResourceOrUndefined(
        () => k8sClient.getResource(k8sTriggerTemplateConfig, name, namespace) as Promise<TriggerTemplate>
      );
      return fixedPipelineName(template) ?? null;
    })
  );
  return new Map(names.map((name, index) => [name, pipelines[index]]));
}
