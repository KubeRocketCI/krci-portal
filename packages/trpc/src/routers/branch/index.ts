import { t } from "../../trpc.js";
import { create, find, get, list } from "./procedures/index.js";

export const branchRouter = t.router({
  create,
  find,
  get,
  list,
});
