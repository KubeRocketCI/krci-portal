import type { ToastOptions } from "@/core/components/Snackbar";
import { PATH_PIPELINERUN_DETAILS_FULL } from "@/modules/platform/tekton/pages/pipelinerun-details/route";

export const pipelineRunCreatedToastOptions = ({
  clusterName,
  namespace,
  name,
}: {
  clusterName: string;
  namespace: string;
  name: string;
}): ToastOptions => ({
  duration: 8000,
  route: { to: PATH_PIPELINERUN_DETAILS_FULL, params: { clusterName, namespace, name } },
});
