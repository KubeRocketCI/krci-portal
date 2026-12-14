import { z } from "@my-project/shared";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { createTektonResultsClient } from "../../../../clients/tektonResults/index.js";
import { tektonInputSchemas } from "../../../../schemas/tektonInput.js";

export const listTektonRecordsProcedure = protectedProcedure
  .input(
    z.object({
      namespace: tektonInputSchemas.namespace,
      filter: tektonInputSchemas.celFilter,
      pageSize: z.number().optional().default(50),
      pageToken: z.string().optional(),
      orderBy: z.string().optional().default("create_time desc"),
    })
  )
  .query(async ({ input }) => {
    const { namespace, filter, pageSize, pageToken, orderBy } = input;
    const client = createTektonResultsClient(namespace);

    return await client.listRecords("-", {
      filter,
      pageSize,
      pageToken,
      orderBy,
    });
  });
