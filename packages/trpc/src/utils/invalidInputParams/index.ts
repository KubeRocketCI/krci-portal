import type { RestErrorParams } from "../restErrorReason/index.js";

const MAX_INVALID_FIELDS = 5;

/** A request key can hold any text. */
const SAFE_PATH_SEGMENT = /^[A-Za-z0-9_./-]{1,64}$/;

const SAFE_OPTION = /^[A-Za-z0-9_.-]{1,64}$/;

/** The rule of a custom issue: `params.rule` of `ctx.addIssue` or `refine`. */
const SAFE_RULE = /^[A-Za-z0-9 ,:.+_-]{1,200}$/;

function fieldLabel(path: readonly unknown[]): string {
  if (path.length === 0) return "input";
  return path.map((segment) => (SAFE_PATH_SEGMENT.test(String(segment)) ? String(segment) : "?")).join(".");
}

function bound(issue: Record<string, unknown>, key: "minimum" | "maximum"): string {
  const value = issue[key];
  return typeof value === "number" || typeof value === "bigint" ? String(value) : "?";
}

function sizeRule(issue: Record<string, unknown>, side: "min" | "max"): string {
  const key = side === "min" ? "minimum" : "maximum";
  const limit = bound(issue, key);
  const word = side === "min" ? "more" : "less";
  const fewer = side === "min" ? "more" : "fewer";
  const inclusive = issue.inclusive !== false;
  const count = issue.exact === true ? `exactly ${limit}` : `${limit} or ${fewer}`;
  switch (issue.origin) {
    case "number":
    case "int":
    case "bigint":
      if (issue.exact === true) return `must be ${limit}`;
      return inclusive ? `must be ${limit} or ${word}` : `must be ${word} than ${limit}`;
    case "string":
      return `must have ${count} characters`;
    case "array":
    case "set":
      return `must have ${count} items`;
    default:
      return "has a value that is not valid";
  }
}

function ruleOf(issue: Record<string, unknown>): string {
  switch (issue.code) {
    case "invalid_type": {
      // Issues carry no `received`. A missing value: `expected` is "nonoptional" (unknown, any), or the default
      // message ends with "received undefined". A custom `error` message hides the second form.
      if (issue.expected === "nonoptional") return "is required";
      if (typeof issue.message === "string" && issue.message.endsWith("received undefined")) return "is required";
      const expected = issue.expected === "int" ? "integer" : issue.expected;
      return typeof expected === "string" && /^[a-z]+$/.test(expected)
        ? `must be ${/^[aeiou]/.test(expected) ? "an" : "a"} ${expected}`
        : "has a type that is not valid";
    }
    case "too_small":
      return sizeRule(issue, "min");
    case "too_big":
      return sizeRule(issue, "max");
    case "invalid_value": {
      const options = Array.isArray(issue.values) ? issue.values.map(String) : [];
      return options.length > 0 && options.every((option) => SAFE_OPTION.test(option))
        ? `must be one of: ${options.join(", ")}`
        : "has a value that is not valid";
    }
    case "invalid_format":
      return "has a format that is not valid";
    case "invalid_key": {
      const [keyIssue] = Array.isArray(issue.issues) ? issue.issues : [];
      return typeof keyIssue === "object" && keyIssue !== null
        ? ruleOf(keyIssue as Record<string, unknown>)
        : "has a value that is not valid";
    }
    case "custom": {
      const rule = (issue.params as { rule?: unknown } | undefined)?.rule;
      return typeof rule === "string" && SAFE_RULE.test(rule) ? rule : "has a value that is not valid";
    }
    default:
      return "has a value that is not valid";
  }
}

function issueRules(raw: unknown): [field: string, rule: string][] {
  if (typeof raw !== "object" || raw === null) return [];
  const issue = raw as Record<string, unknown>;
  const path = Array.isArray(issue.path) ? issue.path : [];
  if (issue.code === "unrecognized_keys" && Array.isArray(issue.keys)) {
    return issue.keys.map((key) => [fieldLabel([...path, key]), "is not a known field"]);
  }
  return [[fieldLabel(path), ruleOf(issue)]];
}

export function invalidInputParams(issues: readonly unknown[]): RestErrorParams<"invalid_input"> {
  const rules = new Map<string, string>();
  for (const [field, rule] of issues.flatMap(issueRules)) {
    if (!rules.has(field)) rules.set(field, rule);
  }
  const fields = [...rules].map(([field, rule]) => ({ field, rule }));
  return {
    fields: fields.slice(0, MAX_INVALID_FIELDS),
    more: Math.max(0, fields.length - MAX_INVALID_FIELDS),
  };
}
