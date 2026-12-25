import { useBasicCRUD } from "@/k8s/api/hooks/useBasicCRUD";
import {
  createUsePermissionsHook,
  createUseWatchListHook,
  createUseWatchItemHook,
  UseWatchItemParamsWithoutResourceConfig,
  UseWatchListParamsWithoutResourceConfig,
} from "@/k8s/api/hooks/hook-creators";
import { getK8sGitServerSecretRefSupportQueryCacheKey } from "@/k8s/api/hooks/useWatch/query-keys";
import { useClusterStore } from "@/k8s/store";
import { useTRPCClient } from "@/core/providers/trpc";
import { k8sGitServerConfig, GitServer } from "@my-project/shared";
import { useQuery } from "@tanstack/react-query";

export const useGitServerCRUD = () => {
  const { triggerCreate, triggerEdit, triggerDelete, mutations } = useBasicCRUD(k8sGitServerConfig);

  return {
    triggerCreateGitServer: triggerCreate,
    triggerEditGitServer: triggerEdit,
    triggerDeleteGitServer: triggerDelete,
    mutations: {
      gitServerCreateMutation: mutations.createMutation,
      gitServerEditMutation: mutations.editMutation,
      gitServerDeleteMutation: mutations.deleteMutation,
    },
  };
};

export const useGitServerPermissions = createUsePermissionsHook(k8sGitServerConfig);
export const useGitServerWatchList = (params?: UseWatchListParamsWithoutResourceConfig<GitServer>) =>
  createUseWatchListHook<GitServer>(k8sGitServerConfig)(params);
export const useGitServerWatchItem = (params: UseWatchItemParamsWithoutResourceConfig<GitServer>) =>
  createUseWatchItemHook<GitServer>(k8sGitServerConfig)(params);

export const useGitServerSecretRefSupport = (): { hasSecretRef: boolean; isLoading: boolean } => {
  const trpc = useTRPCClient();
  const clusterName = useClusterStore((state) => state.clusterName);

  const query = useQuery({
    queryKey: getK8sGitServerSecretRefSupportQueryCacheKey(clusterName),
    queryFn: () => trpc.k8s.gitServerSecretRefSupport.query({ clusterName }),
  });

  return { hasSecretRef: query.data?.secretRef ?? false, isLoading: query.isLoading };
};
