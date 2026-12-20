import { t } from "../../trpc.js";
import { build, deploy, get, list, logs, rerun, start, stop, update } from "./procedures/index.js";

export const pipelineRunRouter = t.router({
  start,
  build,
  deploy,
  stop,
  update,
  get,
  list,
  logs,
  rerun,
});
