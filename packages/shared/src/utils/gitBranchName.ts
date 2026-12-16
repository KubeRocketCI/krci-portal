/** The `gitBranchName` input schema of the REST routes takes the same limit. */
export const GIT_BRANCH_NAME_MAX_LENGTH = 253;

interface GitBranchNameRule {
  isValid: (name: string) => boolean;
  message: string;
  /** Plain words after "`name`": the REST `invalid_input` rule takes letters, digits, spaces and `, : . + _ -` only. */
  rule: string;
}

export interface GitBranchNameViolation {
  message: string;
  rule: string;
}

// Latin and Cyrillic letters, digits, CJK and fullwidth forms, and the symbols / . _ - @ # $ % !
const ALLOWED_CHARACTERS =
  /^[a-zA-Z0-9/._\-а-яА-Я\u4e00-\u9fff\u3040-\u309f\u30a0-\u30ff\u3400-\u4dbf\uff00-\uffef@#$%!]+$/;

const GIT_BRANCH_NAME_RULES: readonly GitBranchNameRule[] = [
  {
    isValid: (name) => name.length >= 1,
    message: "Branch name must be at least 1 character long",
    rule: "must have 1 or more characters",
  },
  {
    isValid: (name) => /^[^/.-]/.test(name),
    message: "Branch name cannot start with a slash (/), dot (.), or dash (-)",
    rule: "cannot start with a slash, a dot or a dash",
  },
  {
    isValid: (name) => /[^/.-]$/.test(name),
    message: "Branch name cannot end with a slash (/), dot (.), or dash (-)",
    rule: "cannot end with a slash, a dot or a dash",
  },
  {
    isValid: (name) => /^(?!.*[/.-]{2})/.test(name),
    message: "Branch name cannot contain consecutive slashes (/), dots (.), or dashes (-)",
    rule: "cannot have two characters of slash, dot or dash in a row",
  },
  {
    isValid: (name) => ALLOWED_CHARACTERS.test(name),
    message: "Branch name contains unsupported characters",
    rule: "has a character that is not supported",
  },
  {
    isValid: (name) => name.length <= GIT_BRANCH_NAME_MAX_LENGTH,
    message: `Branch name must be at most ${GIT_BRANCH_NAME_MAX_LENGTH} characters long`,
    rule: `must have ${GIT_BRANCH_NAME_MAX_LENGTH} or fewer characters`,
  },
];

/** The first violated rule, or null for a valid Git branch name. */
export const getGitBranchNameViolation = (name: string): GitBranchNameViolation | null => {
  const violated = GIT_BRANCH_NAME_RULES.find((rule) => !rule.isValid(name));
  return violated ? { message: violated.message, rule: violated.rule } : null;
};

/** Returns the message of the first violated rule, or null for a valid Git branch name. */
export const validateGitBranchName = (name: string): string | null => getGitBranchNameViolation(name)?.message ?? null;
