import type { RouterOutput } from "@my-project/trpc";

export const CALLER_TOKEN = "eyJhbGciOiJSUzI1NiJ9.eyJleHAiOjIwMDAwMDAwMDB9.c2lnbmF0dXJl";

export const kubeconfigWith = (token: string, tokenExpiresAt: number | null): RouterOutput["k8s"]["kubeconfig"] => ({
  config: {
    apiVersion: "v1",
    kind: "Config",
    "current-context": "in-cluster",
    clusters: [
      { name: "in-cluster", cluster: { server: "https://api.example.com", "certificate-authority-data": "" } },
    ],
    users: [{ name: "user@example.com", user: { token } }],
    contexts: [{ name: "in-cluster", context: { cluster: "in-cluster", user: "user@example.com" } }],
  },
  tokenExpiresAt,
});
