import { pipelineRunLabels, pipelineType, type PipelineRun } from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import type { K8sClient } from "../../../../clients/k8s/index.js";
import type { PipelineRunFacade } from "../../../../facades/pipelineRun/index.js";
import { tektonInputSchemas } from "../../../../schemas/tektonInput.js";
import { validationCause } from "../../../../utils/restErrorReason/index.js";
import { withAccess } from "../../apiErrors.js";
import { assertBranchAcceptsBuild } from "../../branchGuard.js";
import { getCodebase, getProjectBranch } from "../../lookup.js";

interface BuildRerunScope {
  k8sClient: K8sClient;
  facade: Pick<PipelineRunFacade, "findNewerBuildRun">;
  namespace: string;
  source: PipelineRun;
}

export async function assertBuildRerunAllowed({
  k8sClient,
  facade,
  namespace,
  source,
}: BuildRerunScope): Promise<void> {
  const labels = source.metadata.labels;
  const project = labels?.[pipelineRunLabels.codebase];
  const branch = labels?.[pipelineRunLabels.codebaseBranch];
  if (labels?.[pipelineRunLabels.pipelineType] !== pipelineType.build || !project || !branch) return;

  if (!isLabelValue(project) || !isLabelValue(branch)) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `Source run '${source.metadata.name}' has the Project label '${project}' and the Branch label '${branch}': not Kubernetes label values`,
      cause: validationCause("branch_not_found", { project, branch }),
    });
  }

  const codebase = await withAccess("Projects", "get", namespace, () => getCodebase(k8sClient, namespace, project));
  const codebaseBranch = await withAccess("Branches", "list", namespace, () =>
    getProjectBranch(k8sClient, namespace, project, branch)
  );
  await assertBranchAcceptsBuild(k8sClient, { namespace, project, codebase, codebaseBranch });

  const newer = await facade.findNewerBuildRun(source, { namespace, project, branchResource: branch });
  if (newer) {
    throw new TRPCError({
      code: "CONFLICT",
      message: `Build run '${newer.metadata.name}' of Branch '${codebaseBranch.spec.branchName}' of Project '${project}' is newer than Source run '${source.metadata.name}'`,
      cause: validationCause("rerun_superseded", {
        pipelineRun: source.metadata.name,
        newerPipelineRun: newer.metadata.name,
        namespace,
      }),
    });
  }
}

function isLabelValue(value: string): boolean {
  return tektonInputSchemas.k8sLabelValue.safeParse(value).success;
}
