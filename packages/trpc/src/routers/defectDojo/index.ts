import { t } from "../../trpc.js";
import {
  getCodebaseFindings,
  getCodebaseSecurityLine,
  getConnection,
  getEnvironmentSummary,
  getExposedSecrets,
  getExposedSecretsSummary,
  getFindingsScope,
  getPipelineEnvironments,
  getScanFindings,
  getSecurityOverview,
  getSecurityOverviewCodebases,
  getVulnerabilities,
  getVulnerabilitiesSummary,
} from "./procedures/index.js";

export const defectDojoRouter = t.router({
  getCodebaseFindings,
  getCodebaseSecurityLine,
  getConnection,
  getEnvironmentSummary,
  getExposedSecrets,
  getExposedSecretsSummary,
  getFindingsScope,
  getPipelineEnvironments,
  getScanFindings,
  getSecurityOverview,
  getSecurityOverviewCodebases,
  getVulnerabilities,
  getVulnerabilitiesSummary,
});
