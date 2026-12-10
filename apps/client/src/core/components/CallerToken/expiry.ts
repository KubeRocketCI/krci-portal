import { humanize } from "@/core/utils/date-humanize";

export type TokenExpiry =
  { state: "valid"; expiresAt: number; timeLeft: string } | { state: "expired"; expiresAt: number } | { state: "none" };

/** `expiresAt`: epoch ms from the `exp` claim; `null` for a token with no `exp`. */
export function tokenExpiry(expiresAt: number | null, now: number): TokenExpiry {
  if (expiresAt === null) return { state: "none" };

  const left = expiresAt - now;
  if (left <= 0) return { state: "expired", expiresAt };

  return {
    state: "valid",
    expiresAt,
    timeLeft: humanize(left, { largest: 2, round: true, conjunction: " and ", serialComma: false }),
  };
}
