/** The colors of a status in the SCA charts, and the fill of an empty `default` bar (`PASSED`). */
export const STATUS_COLORS = {
  PASSED: "#10B981",
  FAILED: "#DC2626",
  WARNING: "#F59E0B",
  AUDITED: "#10B981",
  UNAUDITED: "#6B7280",
} as const;

export type StatusColor = (typeof STATUS_COLORS)[keyof typeof STATUS_COLORS];
