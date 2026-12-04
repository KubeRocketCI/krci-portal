import { ACTOR_STATE_GROUP, actorStateGroupSchema, sortByName, type ActorRow } from "@my-project/shared";
import type { SelectOption } from "@/core/components/form";
import { ACTOR_STATE_GROUP_LABEL } from "../constants/actorState";
import { agentProfileFilterValue, agentProfileLabel } from "../constants/agentFilter";

/**
 * `_` cannot be in atespace, Codebase, agent profile or worker pool names, so this value cannot collide with one. The
 * `all` of `createExactMatchFunction` of the core Filter provider can be an agent profile name.
 */
export const ALL_FILTER_VALUE = "__all__";

export const ALL_OPTION: SelectOption = { label: "All", value: ALL_FILTER_VALUE };

export const exactMatch =
  (valueOf: (actor: ActorRow) => string | undefined) =>
  (actor: ActorRow, value: string): boolean =>
    !value || value === ALL_FILTER_VALUE || valueOf(actor) === value;

export const codebaseMatch = exactMatch((actor) => actor.agent?.codebase?.name);

export const agentProfileMatch = exactMatch((actor) =>
  actor.agent ? agentProfileFilterValue(actor.agent.agentProfile) : undefined
);

export const actorStateMatch = exactMatch((actor) => ACTOR_STATE_GROUP[actor.state]);

export const actorStateOptions: SelectOption[] = [
  ALL_OPTION,
  ...actorStateGroupSchema.options.map((group) => ({ label: ACTOR_STATE_GROUP_LABEL[group], value: group })),
];

const sortedOptions = (names: Iterable<string>): SelectOption[] =>
  [...new Set(names)].sort(sortByName).map((name) => ({ label: name, value: name }));

export function codebaseOptions(actors: ActorRow[]): SelectOption[] {
  return [ALL_OPTION, ...sortedOptions(actors.flatMap(({ agent }) => (agent?.codebase ? [agent.codebase.name] : [])))];
}

export function agentProfileOptions(actors: ActorRow[]): SelectOption[] {
  const agents = actors.flatMap(({ agent }) => (agent ? [agent] : []));
  const options = [
    ALL_OPTION,
    ...sortedOptions(agents.flatMap(({ agentProfile }) => (agentProfile ? [agentProfile] : []))),
  ];
  if (agents.some(({ agentProfile }) => agentProfile === null)) {
    options.push({ label: agentProfileLabel(null), value: agentProfileFilterValue(null) });
  }
  return options;
}

export const agentRows = (actors: ActorRow[]): ActorRow[] => actors.filter(({ agent }) => agent !== null);
