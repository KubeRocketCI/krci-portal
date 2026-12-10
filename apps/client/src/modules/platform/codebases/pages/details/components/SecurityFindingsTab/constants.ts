import { SCAN_FINDINGS_DEFAULT_PAGE_SIZE } from "@my-project/shared";

/** Said when the project has no Environment: by the Runtime table and by the running side of Built vs running. */
export const NO_ENVIRONMENT_HINT = "The project is not deployed to any Environment.";

export const NO_SCAN_DATA_MESSAGE = "DefectDojo holds no data for this scan any more.";

export const FINDINGS_PAGE_SIZES = [SCAN_FINDINGS_DEFAULT_PAGE_SIZE, 25, 50];
