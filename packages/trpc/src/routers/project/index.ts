import { t } from "../../trpc.js";
import { get, list } from "./procedures/index.js";

export const projectRouter = t.router({
  get,
  list,
});
