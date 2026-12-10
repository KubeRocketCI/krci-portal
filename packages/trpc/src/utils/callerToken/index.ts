import type { CustomSession } from "../../context/types.js";
import { getTokenExpirationTime } from "../getTokenExpirationTime/index.js";

export interface CallerToken {
  token: string;
  /** Epoch ms from the `exp` claim. `null`: the token has no `exp` or is not a JWT. */
  expiresAt: number | null;
}

/**
 * The bearer that `K8sClient` sends for this session, with the `exp` of that token.
 * `secret.idTokenExpiresAt` is not used: a token login caps it at 24 h or sets a default.
 */
export function callerTokenOf(session: CustomSession): CallerToken | undefined {
  const token = session.user?.secret.idToken;
  if (!token) return undefined;

  let expiresAt: number | null;
  try {
    expiresAt = getTokenExpirationTime(token);
  } catch {
    expiresAt = null;
  }

  return { token, expiresAt };
}
