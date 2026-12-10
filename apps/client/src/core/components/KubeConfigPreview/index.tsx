import { useQuery } from "@tanstack/react-query";
import { useTRPCClient } from "@/core/providers/trpc";
import { DialogProps } from "@/core/providers/Dialog/types";
import { useClusterStore } from "@/k8s/store";
import { CALLER_TOKEN_QUERY_OPTIONS } from "@/core/components/CallerToken/queryOptions";
import { KubeConfigPreviewView } from "./view";

type KubeConfigPreviewDialogProps = DialogProps<object>;

export default function KubeConfigPreviewDialog({ state }: KubeConfigPreviewDialogProps) {
  const { open, closeDialog } = state;
  const trpc = useTRPCClient();
  const { clusterName, defaultNamespace } = useClusterStore();

  const { data, isError, refetch } = useQuery({
    queryKey: ["k8s.kubeconfig", clusterName],
    queryFn: () => trpc.k8s.kubeconfig.query({ namespace: defaultNamespace }),
    enabled: Boolean(clusterName),
    ...CALLER_TOKEN_QUERY_OPTIONS,
  });

  return (
    <KubeConfigPreviewView
      open={open}
      onClose={closeDialog}
      data={data}
      readFailed={isError}
      onRenew={() => refetch()}
    />
  );
}

KubeConfigPreviewDialog.displayName = "KubeConfigPreviewDialog";
