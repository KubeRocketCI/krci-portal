import { k8sResourceNameSchema } from "@my-project/shared";
import { z } from "zod";
import { tektonInputSchemas } from "./tektonInput.js";

/** "" is the core group; any other group is a DNS subdomain. */
export const apiGroupSchema = z.union([z.literal(""), k8sResourceNameSchema]);

export interface ApiGroupVersion {
  group: string;
  version: string;
}

/** Manifest `apiVersion`: `<version>` for the core group, `<group>/<version>` otherwise. */
export const manifestApiVersionSchema = z
  .string()
  .regex(/^([^/]+\/)?[^/]+$/)
  .transform((apiVersion): ApiGroupVersion => {
    const slash = apiVersion.indexOf("/");
    return slash === -1
      ? { group: "", version: apiVersion }
      : { group: apiVersion.slice(0, slash), version: apiVersion.slice(slash + 1) };
  })
  .pipe(z.object({ group: apiGroupSchema, version: tektonInputSchemas.dnsLabel }));
