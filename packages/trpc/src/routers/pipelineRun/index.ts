import { t } from "../../trpc.js";
import { build, get, list, logs, start, stop, update } from "./procedures/index.js";

export const pipelineRunRouter = t.router({
  start,
  build,
  stop,
  update,
  get,
  list,
  logs,
});
