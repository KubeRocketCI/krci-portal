// Zod binds `describe` per schema at build time: a schema built before this extension loses its OpenAPI description.
import "zod-openapi/extend";

export { z, ZodError } from "zod";
