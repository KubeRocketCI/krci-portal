import type { PipelineRun } from "@my-project/shared";

const FRACTION = /\.(\d+)/;

/**
 * The Result `create_time` of a run history run, in µs: the precision of Tekton Results.
 * `Date.parse` keeps ms only. 0 when the time does not parse.
 */
export function historyTimeUs(run: PipelineRun): number {
  const time = run.metadata.creationTimestamp ?? "";
  const ms = Date.parse(time);
  if (Number.isNaN(ms)) return 0;
  const fraction = FRACTION.exec(time)?.[1] ?? "";
  return ms * 1000 + Number(fraction.padEnd(6, "0").slice(3, 6));
}

export function isoOfUs(us: number): string {
  const iso = new Date(Math.floor(us / 1000)).toISOString();
  return `${iso.slice(0, -1)}${String(us % 1000).padStart(3, "0")}Z`;
}
