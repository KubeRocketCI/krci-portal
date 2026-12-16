import { t } from "../../trpc.js";
import { create, get, list } from "./procedures/index.js";

export const branchRouter = t.router({
  create,
  get,
  list,
});
