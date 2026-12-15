import type { inferRouterOutputs, inferRouterInputs } from "@trpc/server";
import { t } from "../trpc.js";
import { agentSubstrateRouter } from "./agentSubstrate/index.js";
import { authRouter } from "./auth/index.js";
import { branchRouter } from "./branch/index.js";
import { configRouter } from "./config/index.js";
import { defectDojoRouter } from "./defectDojo/index.js";
import { deploymentRouter } from "./deployment/index.js";
import { dependencyTrackRouter } from "./dependencyTrack/index.js";
import { environmentRouter } from "./environment/index.js";
import { gitfusionRouter } from "./gitfusion/index.js";
import { k8sRouter } from "./k8s/index.js";
import { krciAuditRouter } from "./krciAudit/index.js";
import { notificationsRouter } from "./notifications/index.js";
import { prometheusRouter } from "./prometheus/index.js";
import { pipelineRunRouter } from "./pipelineRun/index.js";
import { projectRouter } from "./project/index.js";
import { scaRouter } from "./sca/index.js";
import { sonarqubeRouter } from "./sonarqube/index.js";
import { tektonResultsRouter } from "./tektonResults/index.js";

export const appRouter = t.router({
  agentSubstrate: agentSubstrateRouter,
  auth: authRouter,
  config: configRouter,
  defectDojo: defectDojoRouter,
  dependencyTrack: dependencyTrackRouter,
  gitfusion: gitfusionRouter,
  k8s: k8sRouter,
  krciAudit: krciAuditRouter,
  notifications: notificationsRouter,
  prometheus: prometheusRouter,
  pipelineRun: pipelineRunRouter,
  project: projectRouter,
  // After `config` and `k8s`: trpc-to-openapi takes the description of an error status from the first procedure that sends it.
  branch: branchRouter,
  deployment: deploymentRouter,
  environment: environmentRouter,
  sca: scaRouter,
  sonarqube: sonarqubeRouter,
  tektonResults: tektonResultsRouter,
});

export const createCaller = t.createCallerFactory(appRouter);

export type AppRouter = typeof appRouter;
export type RouterInput = inferRouterInputs<AppRouter>;
export type RouterOutput = inferRouterOutputs<AppRouter>;
