export const getMajorMinorPatchOfVersion = (
  version: string
): {
  major: number;
  minor: number;
  patch: number;
} => {
  const [major, minor, patch] = version.split(".").map((el) => +el);

  return { major, minor, patch };
};

export const createVersioningString = (version: string, postfix: string): string =>
  !postfix ? version : `${version}-${postfix}`;

export const getVersionAndPostfixFromVersioningString = (
  versioning: string
): {
  version: string;
  postfix: string;
} => {
  const [version, ...postfix] = versioning.split("-");

  return { version, postfix: postfix.join("-") };
};

/** The version of a new non-release Branch: the Git branch name goes before the postfix of the Default Branch version. */
export const createBranchVersion = (
  versionStart: string,
  defaultBranchVersion: string,
  branchName: string
): { version: string; postfix: string } => {
  const { postfix: defaultPostfix } = getVersionAndPostfixFromVersioningString(defaultBranchVersion);
  const postfix = [branchName, defaultPostfix].filter(Boolean).join("-");

  return { version: createVersioningString(versionStart, postfix), postfix };
};

export const createReleaseNameString = (major: number, minor: number): string => `release/${major}.${minor}`;
