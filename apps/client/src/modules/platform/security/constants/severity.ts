/**
 * Severity constants for the Security module, used by the DependencyTrack, Trivy, SonarQube and DefectDojo views.
 * Every color reads the `--severity-*` tokens of `tailwind.css`, which switch with the theme.
 */

type ColorLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";

const fillToken = (level: ColorLevel) => `var(--severity-${level.toLowerCase()})`;

/**
 * The fills as CSS colors, for what takes no class: Recharts strokes and fills, inline styles. Never a text color: a
 * word or figure in a severity color takes `getSeverityBadgeClasses(...).text`.
 */
export const SEVERITY_COLORS = {
  CRITICAL: fillToken("CRITICAL"),
  HIGH: fillToken("HIGH"),
  MEDIUM: fillToken("MEDIUM"),
  LOW: fillToken("LOW"),
  INFO: fillToken("INFO"),
  UNKNOWN: fillToken("INFO"),
  UNASSIGNED: fillToken("INFO"),
} as const satisfies Record<SeverityLevel, string>;

/** In severity order, the order of the SCA bar, the trend chart's lines and tooltip, and the metrics list. */
export const DEPENDENCY_TRACK_SEVERITIES = [
  { key: "critical", label: "Critical", color: SEVERITY_COLORS.CRITICAL },
  { key: "high", label: "High", color: SEVERITY_COLORS.HIGH },
  { key: "medium", label: "Medium", color: SEVERITY_COLORS.MEDIUM },
  { key: "low", label: "Low", color: SEVERITY_COLORS.LOW },
  { key: "unassigned", label: "Unassigned", color: SEVERITY_COLORS.UNASSIGNED },
] as const;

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
 * The CVSS 3.x rating of a score: Critical from 9.0, High from 7.0, Medium from 4.0, Low above 0. A score of 0, a
 * negative one, NaN or none has no rating.
 */
export function cvssSeverity(score: number | undefined | null): Exclude<ColorLevel, "INFO"> | undefined {
  if (score === undefined || score === null || Number.isNaN(score) || score <= 0) return undefined;
  if (score >= 9) return "CRITICAL";
  if (score >= 7) return "HIGH";
  if (score >= 4) return "MEDIUM";
  return "LOW";
}

/** The text color of a CVSS score: the tinted chip text of its rating, Info's without one. */
export function getCvssScoreColorClass(score: number | undefined | null): string {
  return getSeverityBadgeClasses(cvssSeverity(score)).text;
}
