import React from "react";
import { tokenExpiry, type TokenExpiry } from "./expiry";

const TICK_MS = 1000;

export function useTokenExpiry(expiresAt: number | null): TokenExpiry {
  const [now, setNow] = React.useState(Date.now);
  const [shownExpiresAt, setShownExpiresAt] = React.useState(expiresAt);

  // `now` is the time of the mount or of the last tick, up to a second old.
  if (shownExpiresAt !== expiresAt) {
    setShownExpiresAt(expiresAt);
    setNow(Date.now());
  }

  React.useEffect(() => {
    if (expiresAt === null) return;
    const interval = setInterval(() => {
      const tick = Date.now();
      setNow(tick);
      if (tick >= expiresAt) clearInterval(interval);
    }, TICK_MS);
    return () => clearInterval(interval);
  }, [expiresAt]);

  return tokenExpiry(expiresAt, now);
}
