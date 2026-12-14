import { TRPCError } from "@trpc/server";
import { z } from "@my-project/shared";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { callerTokenOf } from "../../../../utils/callerToken/index.js";
import { ERROR_NO_SESSION_FOUND } from "../../errors/index.js";

/** `apiUrl`: the origin of `PORTAL_URL`, the `KRCI_API_URL` of `krci-mcp-server`. */
export const authAssistantConnectionProcedure = protectedProcedure
  .input(z.void())
  .output(
    z.object({
      apiUrl: z.string(),
      token: z.string(),
      tokenExpiresAt: z.number().nullable(),
    })
  )
  .query(({ ctx }) => {
    const callerToken = callerTokenOf(ctx.session);
    if (!callerToken) {
      throw new TRPCError(ERROR_NO_SESSION_FOUND);
    }

    return {
      apiUrl: new URL(ctx.portalUrl).origin,
      token: callerToken.token,
      tokenExpiresAt: callerToken.expiresAt,
    };
  });
