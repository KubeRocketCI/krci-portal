import { z } from "@my-project/shared";

/** Not an enum: a Kubernetes value that the Portal does not know must not fail a list. */
export const nullableTextSchema = z.string().nullable();

export const statusSchema = nullableTextSchema.describe(
  "The status that the platform reports, for example `created`, `in_progress`, `failed`."
);

export const statusMessageSchema = nullableTextSchema.describe("The detailed message of the status.");

export const textOrNull = (value: string | null | undefined): string | null => value || null;
