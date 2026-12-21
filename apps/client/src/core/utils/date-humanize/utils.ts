import { humanize } from ".";
import { HUMANIZE_DURATION_OPTIONS } from "./constants";

/**
 * Default date format options for consistent timestamp display
 */
const DATE_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
} as const;

/**
 * Format a timestamp string to a localized date string
 * @param timestamp - ISO 8601 timestamp string
 * @returns Formatted date string or "N/A" if invalid
 */
export function formatTimestamp(timestamp?: string): string {
  if (!timestamp) {
    return "N/A";
  }

  try {
    const date = new Date(timestamp);
    return date.toLocaleString("en-US", DATE_FORMAT_OPTIONS);
  } catch {
    return "N/A";
  }
}

/**
 * Default date format options for Unix timestamp display (includes year and seconds)
 */
const UNIX_DATE_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
} as const;

/**
 * Format a Unix timestamp (milliseconds) to a localized date string
 * @param timestamp - Unix timestamp in milliseconds or ISO 8601 string
 * @param options - Optional Intl.DateTimeFormatOptions to customize output
 * @returns Formatted date string or "N/A" if invalid
 */
export function formatUnixTimestamp(
  timestamp?: number | string,
  options: Intl.DateTimeFormatOptions = UNIX_DATE_FORMAT_OPTIONS
): string {
  if (!timestamp) {
    return "N/A";
  }

  try {
    const date = new Date(timestamp);
    return date.toLocaleString("en-US", options);
  } catch {
    return "N/A";
  }
}

/**
 * Calculate and format duration between two timestamps
 * @param startTime - Start timestamp (ISO 8601)
 * @param endTime - End timestamp (ISO 8601). If not provided, uses current time
 * @returns Formatted duration string or null if startTime is missing/invalid
 */
export function formatDuration(startTime?: string, endTime?: string): string | null {
  if (!startTime) {
    return null;
  }

  try {
    const start = new Date(startTime).getTime();
    // The browser clock can be behind the cluster clock.
    const end = endTime ? new Date(endTime).getTime() : Math.max(Date.now(), start);
    const duration = end - start;

    return humanize(duration, HUMANIZE_DURATION_OPTIONS);
  } catch {
    return null;
  }
}

/**
 * Format a timestamp as a relative time string (e.g., "5m ago", "2h ago", "3d ago")
 * @param timestamp - ISO 8601 timestamp string
 * @returns Relative time string or "-" if invalid
 */
export function formatRelativeTime(timestamp: string | undefined): string {
  if (!timestamp) return "-";

  const now = Date.now();
  const then = new Date(timestamp).getTime();
  if (Number.isNaN(then)) return "-";
  const diffMs = now - then;

  if (diffMs < 0) return "just now";

  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}
