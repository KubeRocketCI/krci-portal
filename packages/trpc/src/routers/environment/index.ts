import { t } from "../../trpc.js";
import { get, list } from "./procedures/index.js";

export const environmentRouter = t.router({
  get,
  list,
});
