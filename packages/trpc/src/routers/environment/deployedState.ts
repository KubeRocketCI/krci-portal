import { findRepositoryImage, NO_DEPLOYED_VERSION, z, type Application } from "@my-project/shared";
import type { EnvironmentProject } from "../../schemas/environment.js";
import { textOrNull } from "../../schemas/nullableText.js";

const optionalOf = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const optionalText = optionalOf(z.string());

const sourceSchema = z.object({
  targetRevision: optionalText,
  helm: optionalOf(
    z.object({ parameters: optionalOf(z.array(z.object({ name: optionalText, value: optionalText }).catch({}))) })
  ),
});

type Source = z.infer<typeof sourceSchema>;

/** One odd Application does not fail the list. */
const applicationSchema = z.object({
  spec: optionalOf(
    z.object({ source: optionalOf(sourceSchema), sources: optionalOf(z.array(sourceSchema.catch({}))) })
  ),
  status: optionalOf(
    z.object({
      health: optionalOf(z.object({ status: optionalText })),
      sync: optionalOf(z.object({ status: optionalText })),
      operationState: optionalOf(
        z.object({ phase: optionalText, message: optionalText, startedAt: optionalText, finishedAt: optionalText })
      ),
      conditions: optionalOf(
        z.array(z.object({ type: optionalText, message: optionalText, lastTransitionTime: optionalText }).catch({}))
      ),
      summary: optionalOf(
        z.object({ externalURLs: optionalOf(z.array(z.unknown())), images: optionalOf(z.array(z.unknown())) })
      ),
    })
  ),
});

type DeployedState = Omit<
  EnvironmentProject,
  "project" | "versionSource" | "latestVersion" | "stableVersion" | "argocdUrl"
>;

const notDeployed = (): DeployedState => ({
  deployed: false,
  deployedVersion: null,
  health: null,
  sync: null,
  customValues: false,
  imageDigest: null,
  operation: null,
  conditions: [],
  ingressUrls: [],
  deployedAt: null,
});

function helmParameter(sources: readonly Source[], name: string): string | undefined {
  for (const source of sources) {
    const value = source.helm?.parameters?.find((parameter) => parameter.name === name)?.value;
    if (value) return value;
  }
  return undefined;
}

const strings = (values: readonly unknown[] | undefined): string[] =>
  (values ?? []).filter((value): value is string => typeof value === "string");

/** `status.summary.images` lists `<repository>:<tag>@<digest>`. */
function imageDigest(repository: string | undefined, images: readonly string[]): string | null {
  if (!repository) return null;
  return textOrNull(findRepositoryImage(images, repository)?.split("@")[1]);
}

/**
 * The cd-pipeline-operator sets `imageTag` to `NaN` for a Project with no Version: the Application takes it as
 * `image.tag` and as the last segment of `targetRevision`.
 * Differs from `getDeployedVersion` of the Portal page, which reads the tag or the revision by the type of the Project.
 */
function deployedVersion(sources: readonly Source[], spec: Source | undefined): string | null {
  const tag = helmParameter([...sources, ...(spec ? [spec] : [])], "image.tag");
  const revision = (sources[0] ?? spec)?.targetRevision?.split("/").at(-1);
  const version = tag ?? revision;
  return version && version !== NO_DEPLOYED_VERSION ? version : null;
}

export function readDeployedState(application: Application | undefined): DeployedState {
  if (!application) return notDeployed();

  const { spec, status } = applicationSchema.parse(application);
  const sources = spec?.sources ?? [];
  const version = deployedVersion(sources, spec?.source);
  const operation = {
    phase: textOrNull(status?.operationState?.phase),
    message: textOrNull(status?.operationState?.message),
    startedAt: textOrNull(status?.operationState?.startedAt),
    finishedAt: textOrNull(status?.operationState?.finishedAt),
  };

  return {
    deployed: version !== null,
    deployedVersion: version,
    health: textOrNull(status?.health?.status),
    sync: textOrNull(status?.sync?.status),
    customValues: sources.length > 1,
    imageDigest: imageDigest(
      helmParameter([...sources, ...(spec?.source ? [spec.source] : [])], "image.repository"),
      strings(status?.summary?.images)
    ),
    operation: Object.values(operation).some((value) => value !== null) ? operation : null,
    conditions: (status?.conditions ?? []).flatMap(({ type, message, lastTransitionTime }) =>
      type ? [{ type, message: message ?? "", lastTransitionTime: textOrNull(lastTransitionTime) }] : []
    ),
    ingressUrls: strings(status?.summary?.externalURLs),
    deployedAt: operation.finishedAt,
  };
}
