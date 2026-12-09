import fs from "fs";
import https from "https";

import { KubeConfig } from "@kubernetes/client-node";
import { K8sApiError, K8sResourceConfig, KubeObjectBase, KubeObjectListBase } from "@my-project/shared";
import fetch from "node-fetch";

import { CLUSTER_SCOPED_CORE_RESOURCES, isCoreKubernetesResource } from "../../routers/k8s/constants/index.js";
import { CustomSession } from "../../context/types.js";

export { isCoreKubernetesResource };

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type PatchType = "strategic" | "merge" | "json";
export type PatchSubresource = "scale" | "status";

/** One type entry of a discovery document. */
export interface DiscoveredResource {
  name: string;
  namespaced: boolean;
  kind: string;
}

export type DiscoveryDocument = { status: "served"; resources: DiscoveredResource[] } | { status: "absent" };

// SelfSubjectReview response shape (authentication.k8s.io/v1). The generated
// V1SelfSubjectReview / V1UserInfo types are not re-exported from
// @kubernetes/client-node's top-level index, so we declare minimal
// plain-object interfaces for the fields we consume.
export interface K8sSelfSubjectUserInfo {
  username?: string;
  uid?: string;
  groups?: string[];
  extra?: Record<string, string[]>;
}

export interface K8sSelfSubjectReviewResponse {
  apiVersion?: string;
  kind?: string;
  status?: {
    userInfo?: K8sSelfSubjectUserInfo;
  };
}

export interface K8sResourceAttributes {
  verb: string;
  group: string;
  version: string;
  resource: string;
  namespace: string;
}

export class K8sClient {
  KubeConfig: KubeConfig | null;
  // Captures the specific reason the KubeConfig could not be initialized so
  // `getInitializedK8sClient` can surface it in the TRPCError message instead
  // of a generic "client could not be initialized" string. Operators rely on
  // this to distinguish "no session" from "missing cluster config" from
  // "missing current context" when triaging KRCI integration-view failures.
  kubeConfigInitError: string | null = null;

  constructor(session: CustomSession | undefined) {
    if (!session || !session.user) {
      this.KubeConfig = null;
      this.kubeConfigInitError = "No active session for this request.";
      return;
    }

    this.KubeConfig = new KubeConfig();

    if (process.env.NODE_ENV === "production") {
      this.KubeConfig.loadFromCluster();
    } else {
      this.KubeConfig.loadFromDefault();
    }

    const userName = session.user?.data?.email || "oidc-user";
    const userToken = session.user?.secret.idToken;

    if (!userToken) {
      this.KubeConfig = null;
      this.kubeConfigInitError = "No access token provided in session.";
      return;
    }

    this.KubeConfig.users = [
      {
        name: userName,
        token: userToken,
      },
    ];

    const cluster = this.KubeConfig.getCurrentCluster();
    if (!cluster) {
      this.KubeConfig = null;
      this.kubeConfigInitError = "No cluster configuration found in kubeconfig.";
      return;
    }

    const currentContext = this.KubeConfig.getCurrentContext();
    if (!currentContext) {
      this.KubeConfig = null;
      this.kubeConfigInitError = "No current context found in kubeconfig.";
      return;
    }

    this.KubeConfig.contexts = [
      {
        name: currentContext,
        cluster: cluster.name,
        user: userName,
      },
    ];
    this.KubeConfig.setCurrentContext(currentContext);
  }

  /**
   * Builds a K8sClient that authenticates with a raw bearer token, without
   * requiring a full session. Used by the Service Account token login path to
   * validate a token against the cluster (via {@link getSelfSubjectReview})
   * before any session exists. Reuses the standard constructor by passing a
   * minimal synthetic session carrying only the token, so cluster/CA loading
   * and token injection behave exactly as for a real session.
   */
  static fromToken(token: string): K8sClient {
    const now = Date.now();
    const syntheticSession = {
      user: {
        data: undefined,
        secret: {
          idToken: token,
          idTokenExpiresAt: now + 60_000,
          accessToken: token,
          accessTokenExpiresAt: now + 60_000,
          refreshToken: "",
        },
      },
    } as unknown as CustomSession;

    return new K8sClient(syntheticSession);
  }

  /**
   * Calls the Kubernetes SelfSubjectReview API
   * (POST /apis/authentication.k8s.io/v1/selfsubjectreviews) to validate the
   * bearer token injected into this client and return the caller's identity.
   * This is the same mechanism `kubectl auth whoami` uses. Requires Kubernetes
   * 1.28+ (GA; 1.26-1.27 expose it as beta). Throws K8sApiError on non-2xx.
   */
  async getSelfSubjectReview(): Promise<K8sSelfSubjectReviewResponse> {
    const url = `${this.currentClusterServer()}/apis/authentication.k8s.io/v1/selfsubjectreviews`;
    const body = {
      apiVersion: "authentication.k8s.io/v1",
      kind: "SelfSubjectReview",
      metadata: {},
      spec: {},
    };

    return this.makeRequest("POST", url, body) as unknown as K8sSelfSubjectReviewResponse;
  }

  /** `kubectl auth can-i` for the token of this client. `undefined`: no answer (evaluation error, no status). */
  async checkSelfSubjectAccess(attributes: K8sResourceAttributes): Promise<boolean | undefined> {
    const url = `${this.currentClusterServer()}/apis/authorization.k8s.io/v1/selfsubjectaccessreviews`;
    const body = {
      apiVersion: "authorization.k8s.io/v1",
      kind: "SelfSubjectAccessReview",
      spec: { resourceAttributes: attributes },
    };

    const { status } = (await this.makeRequest("POST", url, body)) as unknown as {
      status?: { allowed?: boolean; evaluationError?: string };
    };
    if (status?.allowed === true) return true;
    if (!status || status.evaluationError) return undefined;
    return false;
  }

  private currentClusterServer(): string {
    if (!this.KubeConfig) {
      throw new Error("KubeConfig is not initialized");
    }
    const cluster = this.KubeConfig.getCurrentCluster();
    if (!cluster) {
      throw new Error("No current cluster found");
    }
    return cluster.server;
  }

  /**
   * Helper method to load certificate data from inline base64 or file
   */
  private loadCertificate(data: string | undefined, file: string | undefined): string | undefined {
    if (data) {
      return Buffer.from(data, "base64").toString("utf8");
    }
    if (file) {
      try {
        return fs.readFileSync(file, "utf8");
      } catch (error) {
        console.error(`Failed to read certificate file ${file}:`, error);
        return undefined;
      }
    }
    return undefined;
  }

  /**
   * Unified method to list any Kubernetes resource (core or custom). Returns the
   * single page returned by the API server (subject to the API server's chunk
   * limit, typically 500 items by default). Use {@link listAllResources} when the
   * full set is required.
   */
  async listResource(
    resourceConfig: K8sResourceConfig,
    namespace?: string,
    labelSelector?: string,
    options?: { limit?: number; continueToken?: string; fieldSelector?: string }
  ): Promise<KubeObjectListBase<KubeObjectBase>> {
    if (!this.KubeConfig) {
      throw new Error("KubeConfig is not initialized");
    }

    const url = this.buildResourceUrl(resourceConfig, { namespace });
    const queryParams = new URLSearchParams();

    if (labelSelector) {
      queryParams.append("labelSelector", labelSelector);
    }
    if (options?.fieldSelector) {
      queryParams.append("fieldSelector", options.fieldSelector);
    }
    if (options?.limit && options.limit > 0) {
      queryParams.append("limit", String(options.limit));
    }
    if (options?.continueToken) {
      queryParams.append("continue", options.continueToken);
    }

    const fullUrl = queryParams.toString() ? `${url}?${queryParams.toString()}` : url;

    return this.makeRequest("GET", fullUrl) as unknown as KubeObjectListBase<KubeObjectBase>;
  }

  /**
   * List every page of a resource by following the API server's `continue` token.
   * Use when a single-page response could miss items (e.g. ReplicaSet history of a
   * long-lived Deployment exceeding the default 500-item chunk limit).
   */
  async listAllResources(
    resourceConfig: K8sResourceConfig,
    namespace?: string,
    labelSelector?: string,
    options?: { pageSize?: number; maxPages?: number }
  ): Promise<KubeObjectListBase<KubeObjectBase>> {
    const pageSize = options?.pageSize;
    const maxPages = options?.maxPages ?? 20;

    let continueToken: string | undefined;
    let pages = 0;
    const items: KubeObjectBase[] = [];
    let lastPage: KubeObjectListBase<KubeObjectBase> | undefined;

    do {
      const page = await this.listResource(resourceConfig, namespace, labelSelector, {
        limit: pageSize,
        continueToken,
      });
      items.push(...(page.items ?? []));
      lastPage = page;
      continueToken = (page.metadata as { continue?: string } | undefined)?.continue;
      pages += 1;
    } while (continueToken && pages < maxPages);

    if (continueToken) {
      // Pagination cap hit with a non-empty continue token — callers receive a
      // truncated result and have no other signal. Warn so the gap is at least
      // diagnosable in server logs (e.g. rollback failing with NOT_FOUND for a
      // valid RS that lives beyond the cap).
      console.warn(
        `listAllResources: maxPages cap of ${maxPages} reached for ${resourceConfig.kind}` +
          `${namespace ? ` in namespace ${namespace}` : ""}; results are truncated.`
      );
    }

    // Reuse the last page's envelope (kind/apiVersion/metadata.resourceVersion)
    // and replace the items array with the accumulated set.
    return { ...lastPage!, items };
  }

  /**
   * Fetch an arbitrary Kubernetes API path (e.g. Metrics API).
   * The path is appended to the cluster server URL.
   */
  async fetchApiPath<T = unknown>(path: string): Promise<T> {
    if (!this.KubeConfig) {
      throw new Error("KubeConfig is not initialized");
    }

    const cluster = this.KubeConfig.getCurrentCluster();
    if (!cluster) {
      throw new Error("No current cluster found");
    }

    const url = `${cluster.server}${path}`;
    return this.makeRequest("GET", url) as unknown as T;
  }

  /**
   * Get a specific resource by name
   */
  async getResource(resourceConfig: K8sResourceConfig, name: string, namespace?: string): Promise<KubeObjectBase> {
    if (!this.KubeConfig) {
      throw new Error("KubeConfig is not initialized");
    }

    const url = this.buildResourceUrl(resourceConfig, { namespace, name });
    return this.makeRequest("GET", url);
  }

  /**
   * Delete a specific resource by name.
   *
   * `dryRun` still runs the full admission chain — including validating webhooks — and
   * reports their verdict, without persisting anything.
   */
  async deleteResource(
    resourceConfig: K8sResourceConfig,
    name: string,
    namespace?: string,
    options?: { dryRun?: boolean }
  ): Promise<KubeObjectBase> {
    if (!this.KubeConfig) {
      throw new Error("KubeConfig is not initialized");
    }

    const url = this.buildResourceUrl(resourceConfig, { namespace, name });
    return this.makeRequest("DELETE", options?.dryRun ? `${url}?dryRun=All` : url);
  }

  /**
   * Create a new resource
   */
  async createResource(
    resourceConfig: K8sResourceConfig,
    namespace: string | undefined,
    body: object
  ): Promise<KubeObjectBase> {
    if (!this.KubeConfig) {
      throw new Error("KubeConfig is not initialized");
    }

    const url = this.buildResourceUrl(resourceConfig, { namespace });
    return this.makeRequest("POST", url, body);
  }

  /**
   * Replace (update) an existing resource
   */
  async replaceResource(
    resourceConfig: K8sResourceConfig,
    name: string,
    namespace: string | undefined,
    body: object
  ): Promise<KubeObjectBase> {
    if (!this.KubeConfig) {
      throw new Error("KubeConfig is not initialized");
    }

    const url = this.buildResourceUrl(resourceConfig, { namespace, name });
    return this.makeRequest("PUT", url, body);
  }

  /**
   * Patch an existing resource
   */
  async patchResource(
    resourceConfig: K8sResourceConfig,
    name: string,
    namespace: string | undefined,
    body: object,
    patchType: PatchType = "strategic",
    subresource?: PatchSubresource
  ): Promise<KubeObjectBase> {
    if (!this.KubeConfig) {
      throw new Error("KubeConfig is not initialized");
    }

    const url = this.buildResourceUrl(resourceConfig, { namespace, name, subresource });
    return this.makeRequest("PATCH", url, body, patchType);
  }

  /**
   * Fetch the discovery document for one group/version.
   *
   * Core group is `group: ""` and lives at /api/<version>; everything else at
   * /apis/<group>/<version>. A 404 means the group/version is not served — a
   * normal state for an optional add-on, so it is reported, not thrown. Every
   * other failure (401, 403, 5xx, timeout, malformed body) throws.
   */
  async fetchDiscoveryDocument(group: string, version: string): Promise<DiscoveryDocument> {
    if (!this.KubeConfig) {
      throw new Error("KubeConfig is not initialized");
    }

    const path = group ? `/apis/${group}/${version}` : `/api/${version}`;

    let document: { resources?: unknown };
    try {
      document = await this.fetchApiPath<{ resources?: unknown }>(path);
    } catch (error) {
      if (error instanceof K8sApiError && error.statusCode === 404) {
        return { status: "absent" };
      }
      throw error;
    }

    // fetchApiPath casts its JSON unchecked. An unvalidated body would scan as an
    // empty resource list and report every plural absent.
    if (!Array.isArray(document.resources)) {
      throw new Error(`Malformed discovery document at ${path}: "resources" is not an array`);
    }

    const resources = (document.resources as DiscoveredResource[]).filter(
      // Subresources ("pods/log") are not types.
      (resource) => typeof resource?.name === "string" && !resource.name.includes("/")
    );

    return { status: "served", resources };
  }

  /**
   * Discover pluralName and scope for a given apiVersion + kind via the K8s discovery API.
   */
  async discoverResource(apiVersion: string, kind: string): Promise<{ pluralName: string; namespaced: boolean }> {
    const [group, version] = apiVersion.includes("/") ? apiVersion.split("/") : ["", apiVersion];

    const document = await this.fetchDiscoveryDocument(group, version);

    const resource =
      document.status === "served" ? document.resources.find((candidate) => candidate.kind === kind) : undefined;

    if (!resource) {
      throw new Error(`Resource kind "${kind}" not found in apiVersion "${apiVersion}"`);
    }

    return { pluralName: resource.name, namespaced: resource.namespaced };
  }

  /**
   * Build the appropriate Kubernetes API URL for any resource
   */
  private buildResourceUrl(
    resourceConfig: K8sResourceConfig,
    options: { namespace?: string; name?: string; subresource?: string }
  ): string {
    const cluster = this.KubeConfig!.getCurrentCluster();
    if (!cluster) {
      throw new Error("No current cluster found");
    }

    const { server } = cluster;
    const { namespace, name, subresource } = options;

    const isNamespaced =
      !resourceConfig.clusterScoped &&
      !CLUSTER_SCOPED_CORE_RESOURCES.has(resourceConfig.kind) &&
      resourceConfig.kind !== "Namespace";

    // Extract version from either version field or apiVersion field
    const version = resourceConfig.version || resourceConfig.apiVersion?.split("/").pop() || "v1";

    const basePath = isCoreKubernetesResource(resourceConfig)
      ? `/api/${version}`
      : resourceConfig.group
        ? `/apis/${resourceConfig.group}/${version}`
        : `/apis/${version}`;

    const resourcePath =
      isNamespaced && namespace ? `namespaces/${namespace}/${resourceConfig.pluralName}` : resourceConfig.pluralName;

    let url = `${server}${basePath}/${resourcePath}`;

    if (name) {
      url += `/${name}`;
    }

    if (subresource) {
      url += `/${subresource}`;
    }

    // Ensure no double slashes anywhere in the path (applied after all segments are appended)
    return url.replace(/([^:])\/{2,}/g, "$1/");
  }

  /**
   * Make authenticated HTTP request to Kubernetes API
   */
  private async makeRequest(
    method: HttpMethod,
    url: string,
    body?: object,
    patchType?: PatchType
  ): Promise<KubeObjectBase | KubeObjectListBase<KubeObjectBase>> {
    if (!this.KubeConfig) {
      throw new Error("KubeConfig is not initialized");
    }

    const currentUser = this.KubeConfig.getCurrentUser();
    const currentCluster = this.KubeConfig.getCurrentCluster();

    // Load certificates from inline data or files
    const ca = this.loadCertificate(currentCluster?.caData, currentCluster?.caFile);
    const cert = this.loadCertificate(currentUser?.certData, currentUser?.certFile);
    const key = this.loadCertificate(currentUser?.keyData, currentUser?.keyFile);

    const agent = new https.Agent({
      ca,
      cert,
      key,
      keepAlive: true,
      rejectUnauthorized: !currentCluster?.skipTLSVerify,
    });

    const requestHeaders: Record<string, string> = {
      Accept: "application/json",
    };

    const opts = {
      method,
      headers: requestHeaders,
      agent,
      body: undefined as string | undefined,
    };

    if (body && ["POST", "PUT", "PATCH"].includes(method)) {
      if (method === "PATCH") {
        requestHeaders["Content-Type"] =
          patchType === "merge"
            ? "application/merge-patch+json"
            : patchType === "json"
              ? "application/json-patch+json"
              : "application/strategic-merge-patch+json";
      } else {
        requestHeaders["Content-Type"] = "application/json";
      }
      opts.body = JSON.stringify(body);
    }

    this.KubeConfig.applyToHTTPSOptions(opts);

    const response = await fetch(url, opts);

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new K8sApiError(response.status, response.statusText, errorText);
    }

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      return response.json() as unknown as KubeObjectBase | KubeObjectListBase<KubeObjectBase>;
    }

    return response.text() as unknown as KubeObjectBase | KubeObjectListBase<KubeObjectBase>;
  }
}
