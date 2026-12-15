import { t } from "../../trpc.js";
import { get, list } from "./procedures/index.js";

export const scaRouter = t.router({
  get,
  list,
});
