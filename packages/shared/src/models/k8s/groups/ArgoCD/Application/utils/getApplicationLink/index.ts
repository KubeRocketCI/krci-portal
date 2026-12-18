import { applicationLabels } from "../../labels.js";

/** Throws a TypeError when `argoCDUrl` is not a URL. */
export const getApplicationLink = (
  argoCDUrl: string | URL,
  deployment: string,
  environment: string,
  project: string
): string => {
  const link = new URL("/applications", argoCDUrl);
  link.searchParams.append(
    "labels",
    `${applicationLabels.pipeline}=${deployment},${applicationLabels.stage}=${environment},${applicationLabels.appName}=${project}`
  );

  return link.href;
};
