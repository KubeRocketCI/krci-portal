import { t } from "../../trpc.js";
import { components, findings, get, list } from "./procedures/index.js";

export const scaRouter = t.router({
  components,
  findings,
  get,
  list,
});
