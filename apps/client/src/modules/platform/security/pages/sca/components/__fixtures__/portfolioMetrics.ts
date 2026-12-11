import type { DependencyTrackProjectMetrics, PortfolioMetrics } from "@my-project/shared";

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_DAY = Date.UTC(2026, 10, 2, 9);

type SeverityCounts = Pick<PortfolioMetrics, "critical" | "high" | "medium" | "low" | "unassigned">;

const total = (counts: SeverityCounts) =>
  counts.critical + counts.high + counts.medium + counts.low + counts.unassigned;

const VIOLATIONS = { policyViolationsFail: 9, policyViolationsWarn: 11, policyViolationsInfo: 7 };

function portfolioDay(index: number, counts: SeverityCounts): PortfolioMetrics {
  const vulnerabilities = total(counts);
  const audited = 40 + index * 6;
  return {
    ...counts,
    vulnerabilities,
    findingsTotal: vulnerabilities,
    findingsAudited: audited,
    findingsUnaudited: vulnerabilities - audited,
    ...VIOLATIONS,
    policyViolationsTotal:
      VIOLATIONS.policyViolationsFail + VIOLATIONS.policyViolationsWarn + VIOLATIONS.policyViolationsInfo,
    projects: 14,
    vulnerableProjects: 9,
    components: 1840,
    vulnerableComponents: 212,
    suppressed: 3,
    inheritedRiskScore: 1284,
    policyViolationsAudited: 12,
    policyViolationsUnaudited: 15,
    policyViolationsSecurityTotal: 10,
    policyViolationsSecurityAudited: 4,
    policyViolationsSecurityUnaudited: 6,
    policyViolationsLicenseTotal: 12,
    policyViolationsLicenseAudited: 6,
    policyViolationsLicenseUnaudited: 6,
    policyViolationsOperationalTotal: 5,
    policyViolationsOperationalAudited: 2,
    policyViolationsOperationalUnaudited: 3,
    firstOccurrence: FIRST_DAY + index * DAY_MS,
    lastOccurrence: FIRST_DAY + index * DAY_MS + 60 * 60 * 1000,
  };
}

const DAYS: SeverityCounts[] = [
  { critical: 18, high: 52, medium: 118, low: 41, unassigned: 9 },
  { critical: 17, high: 55, medium: 112, low: 43, unassigned: 9 },
  { critical: 17, high: 58, medium: 109, low: 40, unassigned: 8 },
  { critical: 15, high: 54, medium: 103, low: 38, unassigned: 8 },
  { critical: 16, high: 49, medium: 101, low: 36, unassigned: 7 },
  { critical: 14, high: 47, medium: 97, low: 37, unassigned: 7 },
  { critical: 13, high: 46, medium: 99, low: 35, unassigned: 6 },
  { critical: 13, high: 44, medium: 94, low: 33, unassigned: 6 },
  { critical: 12, high: 42, medium: 92, low: 32, unassigned: 5 },
  { critical: 12, high: 41, medium: 90, low: 31, unassigned: 5 },
];

/** Days of a portfolio in which every severity has findings each day; the last day is what the widgets print. */
export const PORTFOLIO_METRICS: PortfolioMetrics[] = DAYS.map((counts, index) => portfolioDay(index, counts));

const PROJECT_COUNTS: SeverityCounts = { critical: 3, high: 11, medium: 24, low: 8, unassigned: 2 };
const PROJECT_TOTAL = total(PROJECT_COUNTS);

/** The metrics of one project, with every severity above 0. */
export const PROJECT_METRICS: DependencyTrackProjectMetrics = {
  ...PROJECT_COUNTS,
  vulnerabilities: PROJECT_TOTAL,
  findingsTotal: PROJECT_TOTAL,
  findingsAudited: 20,
  findingsUnaudited: PROJECT_TOTAL - 20,
  policyViolationsTotal: 6,
  policyViolationsFail: 2,
  policyViolationsWarn: 3,
  policyViolationsInfo: 1,
  components: 214,
  services: 2,
  policyViolationsLicenseTotal: 3,
  policyViolationsOperationalTotal: 1,
  policyViolationsSecurityTotal: 2,
  inheritedRiskScore: 129,
  vulnerableComponents: 31,
};
