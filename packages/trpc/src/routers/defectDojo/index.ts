import { t } from "../../trpc.js";
import {
  getCodebaseBranchFindings,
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
  getCodebaseBranchFindings,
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
