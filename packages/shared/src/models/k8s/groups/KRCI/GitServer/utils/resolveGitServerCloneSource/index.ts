import { stripLeadingSlash } from "../../../../../../../utils/index.js";
import type { GitServer } from "../../types.js";
import { getGitServerSSHCloneUrl } from "../getGitServerSSHCloneUrl/index.js";

const DEFAULT_HTTPS_PORT = 443;

export interface GitServerCloneSource {
  transport: "https" | "ssh";
  cloneUrl: string;
  /** Undefined: the GitServer names no secret. */
  secretName: string | undefined;
}

/** The HTTPS URL has the form of `GitServer.GetHTTPSRepositoryURL` (edp-codebase-operator). */
export function resolveGitServerCloneSource(
  { spec }: Pick<GitServer, "spec">,
  gitUrlPath: string
): GitServerCloneSource {
  const { gitHost, httpsPort, secretRef, nameSshKeySecret } = spec;

  if (secretRef) {
    const port = httpsPort && httpsPort !== DEFAULT_HTTPS_PORT ? `:${httpsPort}` : "";

    return {
      transport: "https",
      cloneUrl: `https://${gitHost}${port}/${stripLeadingSlash(gitUrlPath)}.git`,
      secretName: secretRef.name,
    };
  }

  return {
    transport: "ssh",
    cloneUrl: getGitServerSSHCloneUrl(spec, gitUrlPath),
    secretName: nameSshKeySecret || undefined,
  };
}
