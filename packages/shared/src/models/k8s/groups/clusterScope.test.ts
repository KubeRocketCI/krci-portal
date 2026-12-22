import { describe, expect, it } from "vitest";
import type { K8sResourceConfig } from "../common/types.js";
import { k8sCustomResourceDefinitionConfig } from "./ApiExtensions/CustomResourceDefinition/constants.js";
import { k8sTenantConfig } from "./Capsule/Tenant/constants.js";
import { k8sEventConfig } from "./Core/Event/constants.js";
import { k8sNamespaceConfig } from "./Core/Namespace/constants.js";
import { k8sNodeConfig } from "./Core/Node/constants.js";
import { k8sPersistentVolumeConfig } from "./Core/PersistentVolume/constants.js";
import { k8sPersistentVolumeClaimConfig } from "./Core/PersistentVolumeClaim/constants.js";
import { k8sServiceConfig } from "./Core/Service/constants.js";
import { k8sIngressConfig } from "./Networking/Ingress/constants.js";
import { k8sClusterRoleConfig } from "./RBAC/ClusterRole/constants.js";
import { k8sClusterRoleBindingConfig } from "./RBAC/ClusterRoleBinding/constants.js";
import { k8sRoleConfig } from "./RBAC/Role/constants.js";
import { k8sRoleBindingConfig } from "./RBAC/RoleBinding/constants.js";
import { k8sStorageClassConfig } from "./Storage/StorageClass/constants.js";
import { k8sReplicaSetConfig } from "./apps/ReplicaSet/constants.js";

/** `clusterScoped` selects the request URL: a wrong value gives a 404. */
describe("resource scope", () => {
  it.each<K8sResourceConfig>([
    k8sCustomResourceDefinitionConfig,
    k8sTenantConfig,
    k8sNamespaceConfig,
    k8sNodeConfig,
    k8sPersistentVolumeConfig,
    k8sClusterRoleConfig,
    k8sClusterRoleBindingConfig,
    k8sStorageClassConfig,
  ])("$kind is cluster-scoped", (config) => {
    expect(config.clusterScoped).toBe(true);
  });

  it.each<K8sResourceConfig>([
    k8sReplicaSetConfig,
    k8sEventConfig,
    k8sPersistentVolumeClaimConfig,
    k8sServiceConfig,
    k8sIngressConfig,
    k8sRoleConfig,
    k8sRoleBindingConfig,
  ])("$kind is namespace-scoped", (config) => {
    expect(config.clusterScoped).not.toBe(true);
  });
});
