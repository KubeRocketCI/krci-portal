import { tektonResultAnnotations } from "../../../../../../tektonResults/annotations.js";
import { pipelineRunAnnotations } from "../../annotations.js";
import { pipelineRunLabels } from "../../labels.js";
import { createRandomString, truncateName } from "../../../../../../../utils/index.js";
import { PipelineRun } from "../../types.js";
import { bindGitCredentialsWorkspace } from "../gitSource/index.js";

const rerunIdentifier = "r-";

const SYSTEM_LABEL_PREFIXES = ["tekton.dev/", "triggers.tekton.dev/"];

const removeSystemLabels = (labels: Record<string, string> | undefined) => {
  if (!labels) return;
  for (const key of Object.keys(labels)) {
    if (SYSTEM_LABEL_PREFIXES.some((p) => key.startsWith(p))) {
      delete labels[key];
    }
  }
};

/*
  Exact keys, not prefixes: `tekton.dev/v1beta1TaskRuns` is stripped (it makes the
  new run adopt the original TaskRuns' status instead of executing);
  `tekton.dev/v1beta1Resources` is kept (required by pipelines using
  PipelineResources). Revisit once v1beta1 is removed from Tekton.

  Add a key only if a consumer reads the annotation to decide something
  (queueCancelReason, pipelineReported; see annotations.ts). The other
  tekton-pipeline-queue annotations (queue, queue-lane, queue-admitted-at) are
  informational and are kept.
  */
const EPHEMERAL_ANNOTATION_KEYS = [
  "tekton.dev/v1beta1TaskRuns",
  "kubectl.kubernetes.io/last-applied-configuration",
  tektonResultAnnotations.tektonResultRef,
  tektonResultAnnotations.tektonRecordRef,
  tektonResultAnnotations.tektonLogRef,
  tektonResultAnnotations.historySource,
  pipelineRunAnnotations.queueCancelReason,
  pipelineRunAnnotations.pipelineReported,
];

const removeEphemeralAnnotations = (annotations: Record<string, string> | undefined) => {
  if (!annotations) return;
  for (const key of EPHEMERAL_ANNOTATION_KEYS) {
    delete annotations[key];
  }
};

const getNamePrefixForRerun = (name: string) => {
  const namePostfix = `-${createRandomString(4)}`;

  const truncatedName = truncateName(name, rerunIdentifier.length + namePostfix.length);
  let end = truncatedName.length;
  while (end > 0 && (truncatedName[end - 1] === "." || truncatedName[end - 1] === "-")) {
    end--;
  }

  const fullPipelineRunName = `${rerunIdentifier}${truncatedName.slice(0, end)}${namePostfix}`;

  return fullPipelineRunName;
};

const generateNewPipelineRunPayload = ({ pipelineRun, rerun }: { pipelineRun: PipelineRun; rerun: boolean }) => {
  const { annotations, labels, name: sourceName, namespace, generateName } = pipelineRun.metadata;

  const baseName = sourceName.startsWith(rerunIdentifier) ? sourceName.slice(rerunIdentifier.length) : sourceName;

  const payload = structuredClone(pipelineRun);

  function getName() {
    if (rerun) {
      return getNamePrefixForRerun(baseName);
    }

    return generateName || `${baseName}-`;
  }

  // Clone annotations and labels: callers pass the watch-cache object, and the
  // stripping below mutates in place.
  payload.metadata = {
    annotations: structuredClone(annotations) ?? {},
    name: getName(),
    labels: structuredClone(labels) ?? {},
    namespace,
  } as PipelineRun["metadata"];
  if (rerun) {
    payload.metadata.labels = payload.metadata.labels || {};
    payload.metadata.labels[pipelineRunLabels.rerunOf] = sourceName;
  }

  removeSystemLabels(payload.metadata.labels as Record<string, string>);

  removeEphemeralAnnotations(payload.metadata.annotations as Record<string, string>);

  const metadata = payload.metadata as Record<string, unknown>;
  Object.keys(metadata).forEach((i) => metadata[i] === undefined && delete metadata[i]);

  delete payload.status;

  delete payload.spec?.status;

  bindGitCredentialsWorkspace(payload);

  return payload;
};

export const createRerunPipelineRun = (pipelineRun: PipelineRun) => {
  return generateNewPipelineRunPayload({
    pipelineRun,
    rerun: true,
  });
};
