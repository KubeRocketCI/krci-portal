import { t } from "../../trpc.js";
import { build, get, start, stop } from "./procedures/index.js";

export const pipelineRunRouter = t.router({
  start,
  build,
  stop,
  get,
});
