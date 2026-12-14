import { z } from "../../../../../zod.js";
import { persistentVolumeDraftSchema, persistentVolumeSchema } from "./schema.js";

export type PersistentVolume = z.infer<typeof persistentVolumeSchema>;
export type PersistentVolumeDraft = z.infer<typeof persistentVolumeDraftSchema>;
