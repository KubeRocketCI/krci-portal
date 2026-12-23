import { stripLeadingSlash } from "../../../../../../../utils/index.js";
import { gitProvider } from "../../../common/index.js";
import type { GitServer } from "../../types.js";
import { getGitServerSSHHost } from "../getGitServerSSHHost/index.js";

export function getGitServerSSHCloneUrl(spec: GitServer["spec"], gitUrlPath: string): string {
  // "git" is the CRD default of gitUser.
  const { gitUser = "git", sshPort } = spec;
  const gitHost = getGitServerSSHHost(spec);
  const path = stripLeadingSlash(gitUrlPath);

  if (spec.gitProvider === gitProvider.gerrit) {
    const port = sshPort ? `:${sshPort}` : "";

    return `ssh://${gitUser}@${gitHost}${port}/${path}`;
  }

  return `${gitUser}@${gitHost}:${path}`;
}
