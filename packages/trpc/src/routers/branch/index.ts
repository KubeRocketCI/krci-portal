import { t } from "../../trpc.js";
import { get, list } from "./procedures/index.js";

export const branchRouter = t.router({
  get,
  list,
});
