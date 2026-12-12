import { t } from "../../trpc.js";
import { get, list } from "./procedures/index.js";

export const deploymentRouter = t.router({
  get,
  list,
});
