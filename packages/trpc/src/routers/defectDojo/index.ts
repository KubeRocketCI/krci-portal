import { t } from "../../trpc.js";
import {
  getCodebaseFindings,
  getCodebaseSecurityLine,
  getConnection,
  getEnvironmentSummary,
  getExposedSecrets,
  getFindingsScope,
  getPipelineEnvironments,
  getScanFindings,
  getSecurityOverview,
  getSecurityOverviewCodebases,
  getVulnerabilities,
} from "./procedures/index.js";

export const defectDojoRouter = t.router({
  getCodebaseFindings,
  getCodebaseSecurityLine,
  getConnection,
  getEnvironmentSummary,
  getExposedSecrets,
  getFindingsScope,
  getPipelineEnvironments,
  getScanFindings,
  getSecurityOverview,
  getSecurityOverviewCodebases,
  getVulnerabilities,
});
