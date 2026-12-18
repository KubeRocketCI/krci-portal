import {
  BUILD_MANAGED_PARAM_NAMES,
  createRerunPipelineRun,
  k8sPipelineConfig,
  pipelineRunLabels,
  pipelineType,
  type Pipeline,
  type PipelineRun,
  z,
} from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import type { K8sClient } from "../../../../clients/k8s/index.js";
import type { TRPCContext } from "../../../../context/types.js";
import { PipelineRunFacade, requestFaultLog } from "../../../../facades/pipelineRun/index.js";
import { createLiveRun, isEnvironmentRunType } from "../../../../facades/pipelineRun/liveStore.js";
import { toPipelineRunObject } from "../../../../facades/pipelineRun/object.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { optionalNamespaceSchema } from "../../../../schemas/pipelineRunNamespace.js";
import { startRunOutputSchema, type StartRunOutput } from "../../../../schemas/pipelineRunStartOutput.js";
import { tektonInputSchemas } from "../../../../schemas/tektonInput.js";
import { validationCause } from "../../../../utils/restErrorReason/index.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { assertPipelineRunAccess, toPublicApiError, withAccess } from "../../apiErrors.js";
import { defaultNamespace } from "../../defaultNamespace.js";
import { mergeDraftParams } from "../../helpers.js";
import { getResourceOrThrowNotFound } from "../../lookup.js";
import { assertBuildRerunAllowed } from "./buildGuards.js";
import { assertEnvironmentRerunAllowed } from "./environmentGuards.js";

const rerunInputSchema = z
  .object({
    name: tektonInputSchemas.k8sSubdomainName,
    namespace: optionalNamespaceSchema,
    params: z.record(tektonInputSchemas.paramName, z.string()).optional(),
    dryRun: z.boolean().optional().default(false),
  })
  .strict();

type RerunInput = z.output<typeof rerunInputSchema>;

const MANAGED_BUILD_PARAMS: ReadonlySet<string> = new Set(BUILD_MANAGED_PARAM_NAMES);
const MANAGED_DEPLOY_PARAMS: ReadonlySet<string> = new Set([
  "CDSTAGE",
  "CDPIPELINE",
  "APPLICATIONS_PAYLOAD",
  "KUBECONFIG_SECRET_NAME",
]);

export const pipelineRunRerunProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "POST",
      path: "/v1/pipelineruns/{name}/reruns",
      protect: true,
      tags: ["pipelinerun"],
      summary: "Create a Rerun of a PipelineRun",
      description:
        "Copies the Source run and overlays named text params. Answers 201 with `kind` `created` and the new run, " +
        "or `kind` `dryRun` and its manifest. GitLab Build and Review runs build the same commit; GitHub runs and " +
        "Portal-started Build runs build the current head of the Branch. Gerrit and Bitbucket are not confirmed. " +
        "A Rerun of a Build run with a Project label and a Branch label answers 409 when the Branch is not ready or " +
        "stale (`branch_not_ready`, `branch_stale`), when a Build run of the Branch is in progress " +
        "(`build_in_progress`), and when a Build run of the Branch is newer (`rerun_superseded`); " +
        "404 `branch_not_found` when the Branch does not exist. A Rerun of a Deploy run or a Clean run with the " +
        "labels `cdpipeline` and `cdstage` answers 409 when a Deploy run or a Clean run of the Environment has no " +
        "completion time (`deploy_in_progress`), and when one of them is newer (`rerun_superseded`). " +
        "A dry run is not refused.",
      errorResponses: [400, 401, 403, 404, 409, 500, 503],
    },
    successStatus: 201,
  })
  .input(rerunInputSchema)
  .output(startRunOutputSchema)
  .mutation(async ({ input, ctx }): Promise<StartRunOutput> => {
    try {
      return await rerun(input, ctx);
    } catch (error) {
      throw toPublicApiError(error, ctx, "PipelineRun rerun refused");
    }
  });

async function rerun(input: RerunInput, ctx: TRPCContext): Promise<StartRunOutput> {
  const namespace = input.namespace ?? defaultNamespace();
  const k8sClient = getInitializedK8sClient(ctx);
  await assertPipelineRunAccess(k8sClient, "create", namespace);
  const facade = new PipelineRunFacade(k8sClient, ctx.portalUrl, requestFaultLog(ctx));
  const source = await facade.manifest({ namespace, name: input.name });

  const overrides = input.params ?? {};
  const overriddenNames = Object.keys(overrides);
  const type = source.metadata.labels?.[pipelineRunLabels.pipelineType];
  assertNoManagedParam(type, overriddenNames);
  await assertPipelineAndTextParams(k8sClient, source, namespace, overriddenNames);

  const draft = createRerunPipelineRun(source);
  if (overriddenNames.length > 0) mergeDraftParams(draft, overrides);
  if (input.dryRun) return { kind: "dryRun", manifest: draft as Record<string, unknown> };

  await assertBuildRerunAllowed({ k8sClient, facade, namespace, source });
  await assertEnvironmentRerunAllowed({ k8sClient, facade, namespace, source });
  const created = await createLiveRun(k8sClient, namespace, draft);
  return { kind: "created", pipelineRun: toPipelineRunObject(created, "live", ctx.portalUrl) };
}

function assertNoManagedParam(type: string | undefined, names: string[]): void {
  let managed: ReadonlySet<string> | undefined;
  if (type === pipelineType.build || type === pipelineType.review) {
    managed = MANAGED_BUILD_PARAMS;
  } else if (isEnvironmentRunType(type)) {
    managed = MANAGED_DEPLOY_PARAMS;
  }
  const managedParam = names.find((name) => managed?.has(name));
  if (managedParam) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `param '${managedParam}' cannot be overridden`,
      cause: validationCause("managed_param_override", { param: managedParam }),
    });
  }
}

async function assertPipelineAndTextParams(
  k8sClient: K8sClient,
  source: PipelineRun,
  namespace: string,
  names: string[]
): Promise<void> {
  const pipelineReference = source.spec?.pipelineRef;
  if (pipelineReference?.resolver) return;
  const pipelineName =
    pipelineReference?.name ?? source.metadata.labels?.[pipelineRunLabels.pipeline] ?? source.metadata.name;
  if (!pipelineReference?.name && !source.spec?.pipelineSpec) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `Pipeline '${pipelineName}' not found`,
      cause: validationCause("pipeline_not_found", { pipeline: pipelineName, namespace }),
    });
  }

  const declarations = pipelineReference?.name
    ? (
        await withAccess("Pipelines", "get", namespace, () =>
          getResourceOrThrowNotFound<Pipeline>(
            () => k8sClient.getResource(k8sPipelineConfig, pipelineName, namespace) as Promise<Pipeline>,
            `pipeline '${pipelineName}' not found`,
            { reason: "pipeline_not_found", params: { pipeline: pipelineName, namespace } }
          )
        )
      ).spec.params
    : source.spec?.pipelineSpec?.params;

  for (const param of names) {
    const declaration = declarations?.find(({ name }) => name === param);
    if (!declaration || (declaration.type ?? "string") !== "string") {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `param '${param}' is not declared as a text param of Pipeline '${pipelineName}'`,
        cause: validationCause("param_not_declared", {
          param,
          pipeline: pipelineName,
          ...(declaration?.type && { type: declaration.type }),
        }),
      });
    }
  }
}
