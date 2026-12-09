/**
 * Severity constants for the Security module, used by the DependencyTrack, Trivy and DefectDojo views.
 * The chip classes (`SEVERITY_BADGE_CLASSES`, `CLEAN_BADGE_CLASSES`) read the `--severity-*` tokens of `tailwind.css`,
 * which switch with the theme, so they carry no `dark:` variant.
 */

/**
 * Base color palette - hex values for charts and inline styles
 */
const COLORS = {
  // Primary severity colors
  RED_600: "#DC2626", // Critical
  ORANGE_600: "#EA580C", // High
  AMBER_500: "#F59E0B", // Medium
  BLUE_500: "#3B82F6", // Low
  GRAY_500: "#6B7280", // Unknown/Unassigned

  // Background colors (for badges and cards)
  RED_100: "#FEE2E2",
  ORANGE_100: "#FFEDD5",
  AMBER_100: "#FEF3C7",
  BLUE_100: "#DBEAFE",
  GRAY_100: "#F3F4F6",

  // Status colors
  GREEN_500: "#22C55E", // Success
  GREEN_600: "#16A34A", // Success (darker)
} as const;

/**
 * Severity level hex colors for charts and inline styles
 * Use these when you need hex values (e.g., Recharts, inline styles)
 */
export const SEVERITY_COLORS = {
  CRITICAL: COLORS.RED_600,
  HIGH: COLORS.ORANGE_600,
  MEDIUM: COLORS.AMBER_500,
  LOW: COLORS.BLUE_500,
  UNKNOWN: COLORS.GRAY_500,
  UNASSIGNED: COLORS.GRAY_500, // Alias for SCA compatibility
} as const;

/**
 * Severity background hex colors for charts and inline styles
 */
export const SEVERITY_BG_COLORS = {
  CRITICAL: COLORS.RED_100,
  HIGH: COLORS.ORANGE_100,
  MEDIUM: COLORS.AMBER_100,
  LOW: COLORS.BLUE_100,
  UNKNOWN: COLORS.GRAY_100,
  UNASSIGNED: COLORS.GRAY_100,
} as const;

interface ChipClasses {
  bg: string;
  text: string;
  border: string;
  combined: string;
}

/** The arguments are whole class names: Tailwind finds a class only as a whole string. */
const chip = (bg: string, text: string, border: string): ChipClasses => ({
  bg,
  text,
  border,
  combined: `${bg} ${text}`,
});

const INFO_CHIP = chip(
  "bg-severity-info-soft",
  "text-severity-info-soft-foreground",
  "border-severity-info-soft-border"
);

/**
 * INFO, UNKNOWN and UNASSIGNED take the Info chip: security tools use "INFO" as a low-priority severity level.
 */
export const SEVERITY_BADGE_CLASSES = {
  CRITICAL: chip(
    "bg-severity-critical-soft",
    "text-severity-critical-soft-foreground",
    "border-severity-critical-soft-border"
  ),
  HIGH: chip("bg-severity-high-soft", "text-severity-high-soft-foreground", "border-severity-high-soft-border"),
  MEDIUM: chip("bg-severity-medium-soft", "text-severity-medium-soft-foreground", "border-severity-medium-soft-border"),
  LOW: chip("bg-severity-low-soft", "text-severity-low-soft-foreground", "border-severity-low-soft-border"),
  UNKNOWN: INFO_CHIP,
  UNASSIGNED: INFO_CHIP,
  INFO: INFO_CHIP,
} as const;

interface FillClasses {
  fill: string;
  onFill: string;
}

type ColorLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";

export const SEVERITY_FILL_CLASSES = {
  CRITICAL: { fill: "bg-severity-critical", onFill: "text-severity-critical-foreground" },
  HIGH: { fill: "bg-severity-high", onFill: "text-severity-high-foreground" },
  MEDIUM: { fill: "bg-severity-medium", onFill: "text-severity-medium-foreground" },
  LOW: { fill: "bg-severity-low", onFill: "text-severity-low-foreground" },
  INFO: { fill: "bg-severity-info", onFill: "text-severity-info-foreground" },
} as const satisfies Record<ColorLevel, FillClasses>;

export const CLEAN_BADGE_CLASSES = chip(
  "bg-severity-clean-soft",
  "text-severity-clean-soft-foreground",
  "border-severity-clean-soft-border"
);

/**
 * Type definitions
 */
export type SeverityLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN" | "UNASSIGNED" | "INFO";

function colorLevel(severity: string | undefined): ColorLevel {
  const upper = severity?.toUpperCase();
  return upper === "CRITICAL" || upper === "HIGH" || upper === "MEDIUM" || upper === "LOW" ? upper : "INFO";
}

/**
 * Severity order for sorting (higher value = more severe)
 * Used for consistent severity-based sorting across tables
 */
export const SEVERITY_ORDER: Record<string, number> = {
  CRITICAL: 5,
  HIGH: 4,
  MEDIUM: 3,
  LOW: 2,
  UNKNOWN: 1,
} as const;

/**
 * Compare function for sorting items by severity level
 * Handles case-insensitive comparison
 *
 * @param severityA - First severity level
 * @param severityB - Second severity level
 * @returns Negative if A < B, positive if A > B, zero if equal
 *
 * @example
 * // Sort ascending (least severe first)
 * items.sort((a, b) => compareBySeverity(a.severity, b.severity));
 *
 * @example
 * // Sort descending (most severe first)
 * items.sort((a, b) => compareBySeverity(b.severity, a.severity));
 */
export function compareBySeverity(severityA: string | undefined, severityB: string | undefined): number {
  const orderA = SEVERITY_ORDER[severityA?.toUpperCase() ?? ""] ?? 0;
  const orderB = SEVERITY_ORDER[severityB?.toUpperCase() ?? ""] ?? 0;
  return orderA - orderB;
}

/**
 * Get severity hex color from severity level string
 * Handles case-insensitive input
 *
 * @param severity - Severity level (CRITICAL, HIGH, MEDIUM, LOW, UNKNOWN, UNASSIGNED)
 * @returns Hex color string
 *
 * @example
 * getSeverityColor("CRITICAL") // "#DC2626"
 * getSeverityColor("high") // "#EA580C"
 * getSeverityColor(undefined) // "#6B7280" (gray)
 */
export function getSeverityColor(severity: string | undefined): string {
  const upper = severity?.toUpperCase() as SeverityLevel | undefined;
  switch (upper) {
    case "CRITICAL":
      return SEVERITY_COLORS.CRITICAL;
    case "HIGH":
      return SEVERITY_COLORS.HIGH;
    case "MEDIUM":
      return SEVERITY_COLORS.MEDIUM;
    case "LOW":
      return SEVERITY_COLORS.LOW;
    case "INFO":
    case "UNKNOWN":
    case "UNASSIGNED":
    default:
      return SEVERITY_COLORS.UNKNOWN;
  }
}

/**
 * Get severity background hex color from severity level string
 * Handles case-insensitive input
 *
 * @param severity - Severity level
 * @returns Background hex color string
 */
export function getSeverityBgColor(severity: string | undefined): string {
  const upper = severity?.toUpperCase() as SeverityLevel | undefined;
  switch (upper) {
    case "CRITICAL":
      return SEVERITY_BG_COLORS.CRITICAL;
    case "HIGH":
      return SEVERITY_BG_COLORS.HIGH;
    case "MEDIUM":
      return SEVERITY_BG_COLORS.MEDIUM;
    case "LOW":
      return SEVERITY_BG_COLORS.LOW;
    case "INFO":
    case "UNKNOWN":
    case "UNASSIGNED":
    default:
      return SEVERITY_BG_COLORS.UNKNOWN;
  }
}

/**
 * Get Tailwind CSS classes for severity badge
 * Handles case-insensitive input
 *
 * @param severity - Severity level
 * @returns Object with Tailwind class strings for bg, text, border, and combined
 */
export function getSeverityBadgeClasses(severity: string | undefined): (typeof SEVERITY_BADGE_CLASSES)[SeverityLevel] {
  return SEVERITY_BADGE_CLASSES[colorLevel(severity)];
}

/** The fill of a bar block or a filled chip, and the color of a label printed on it: never white with a shadow. */
export function getSeverityFillClasses(severity: string | undefined): FillClasses {
  return SEVERITY_FILL_CLASSES[colorLevel(severity)];
}

/**
 * CVSS score text color classes (Tailwind) based on CVSS 3.x severity ranges
 * - Critical: 9.0 - 10.0
 * - High: 7.0 - 8.9
 * - Medium: 4.0 - 6.9
 * - Low: 0.1 - 3.9
 * - None: 0.0
 */
export const CVSS_SCORE_TEXT_CLASSES = {
  CRITICAL: "text-red-600 dark:text-red-400",
  HIGH: "text-orange-600 dark:text-orange-400",
  MEDIUM: "text-amber-600 dark:text-amber-400",
  LOW: "text-blue-600 dark:text-blue-400",
  NONE: "text-gray-500 dark:text-gray-400",
} as const;

/**
 * Get Tailwind text color class for CVSS score
 * Based on CVSS 3.x severity rating scale
 *
 * @param score - CVSS score (0.0 - 10.0)
 * @returns Tailwind text color class string
 *
 * @example
 * getCvssScoreColorClass(9.5) // "text-red-600 dark:text-red-400"
 * getCvssScoreColorClass(7.2) // "text-orange-600 dark:text-orange-400"
 * getCvssScoreColorClass(5.0) // "text-amber-600 dark:text-amber-400"
 * getCvssScoreColorClass(2.1) // "text-blue-600 dark:text-blue-400"
 */
export function getCvssScoreColorClass(score: number | undefined | null): string {
  if (score === undefined || score === null) return CVSS_SCORE_TEXT_CLASSES.NONE;
  if (score >= 9.0) return CVSS_SCORE_TEXT_CLASSES.CRITICAL;
  if (score >= 7.0) return CVSS_SCORE_TEXT_CLASSES.HIGH;
  if (score >= 4.0) return CVSS_SCORE_TEXT_CLASSES.MEDIUM;
  if (score > 0) return CVSS_SCORE_TEXT_CLASSES.LOW;
  return CVSS_SCORE_TEXT_CLASSES.NONE;
}
