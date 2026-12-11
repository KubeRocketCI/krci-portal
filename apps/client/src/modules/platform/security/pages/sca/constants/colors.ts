/**
 * Color constants for SCA dashboard
 *
 * Re-exports the shared severity colors and defines SCA-specific colors
 * (violation colors, EPSS colors, etc.)
 */

// Re-export shared severity colors
export { SEVERITY_COLORS } from "@/modules/platform/security/constants/severity";

// Re-export the status colors the shared bar uses too
export { STATUS_COLORS, type StatusColor } from "@/modules/platform/security/constants/colors";

// Base color palette for SCA-specific colors
const COLORS = {
  RED_600: "#DC2626",
  AMBER_500: "#F59E0B",
  BLUE_500: "#3B82F6",
  GRAY_500: "#6B7280",
  GRAY_600: "#888888",
  PURPLE_500: "#A66BF8",
  // Background colors
  BLUE_100: "#DBEAFE",
} as const;

// Policy violation colors
export const VIOLATION_COLORS = {
  FAIL: COLORS.RED_600,
  WARN: COLORS.AMBER_500,
  INFO: COLORS.BLUE_500,
  SECURITY: COLORS.RED_600,
  LICENSE: COLORS.AMBER_500,
  OPERATIONAL: COLORS.BLUE_500,
} as const;

// Variant colors for generic UI elements
export const VARIANT_COLORS = {
  INFO: COLORS.BLUE_500,
  DANGER: COLORS.RED_600,
  WARNING: COLORS.AMBER_500,
} as const;

// Chart-specific colors
export const CHART_COLORS = {
  AXIS_STROKE: COLORS.GRAY_600,
  TOTAL_LINE: COLORS.GRAY_500,
} as const;

// Chart fill opacity (for area charts)
export const CHART_FILL_OPACITY = "40" as const;

/**
 * For the `ResponsiveContainer` of a chart with a legend: Recharts prints each legend name in its series color, as an
 * inline style; this prints the names in the text color and leaves each icon in its series color.
 */
export const CHART_LEGEND_CLASS = "[&_.recharts-legend-item-text]:text-foreground!";

// Risk score colors (informational/neutral)
export const RISK_SCORE_COLORS = {
  BORDER: COLORS.BLUE_500,
  BACKGROUND: COLORS.BLUE_100,
} as const;

// EPSS chart colors
export const EPSS_COLORS = {
  SCATTER_POINT: COLORS.PURPLE_500,
} as const;

// Type exports
export type ViolationColor = (typeof VIOLATION_COLORS)[keyof typeof VIOLATION_COLORS];
export type VariantColor = (typeof VARIANT_COLORS)[keyof typeof VARIANT_COLORS];
