/** The `gitBranchName` input schema of the REST routes takes the same limit. */
export const GIT_BRANCH_NAME_MAX_LENGTH = 253;

interface GitBranchNameRule {
  isValid: (name: string) => boolean;
  message: string;
}

// Latin and Cyrillic letters, digits, CJK and fullwidth forms, and the symbols / . _ - @ # $ % !
const ALLOWED_CHARACTERS =
  /^[a-zA-Z0-9/._\-а-яА-Я\u4e00-\u9fff\u3040-\u309f\u30a0-\u30ff\u3400-\u4dbf\uff00-\uffef@#$%!]+$/;

const GIT_BRANCH_NAME_RULES: readonly GitBranchNameRule[] = [
  {
    isValid: (name) => name.length >= 1,
    message: "Branch name must be at least 1 character long",
  },
  {
    isValid: (name) => /^[^/.-]/.test(name),
    message: "Branch name cannot start with a slash (/), dot (.), or dash (-)",
  },
  {
    isValid: (name) => /[^/.-]$/.test(name),
    message: "Branch name cannot end with a slash (/), dot (.), or dash (-)",
  },
  {
    isValid: (name) => /^(?!.*[/.-]{2})/.test(name),
    message: "Branch name cannot contain consecutive slashes (/), dots (.), or dashes (-)",
  },
  {
    isValid: (name) => ALLOWED_CHARACTERS.test(name),
    message: "Branch name contains unsupported characters",
  },
  {
    isValid: (name) => name.length <= GIT_BRANCH_NAME_MAX_LENGTH,
    message: `Branch name must be at most ${GIT_BRANCH_NAME_MAX_LENGTH} characters long`,
  },
];

/** Returns the message of the first violated rule, or null for a valid Git branch name. */
export const validateGitBranchName = (name: string): string | null =>
  GIT_BRANCH_NAME_RULES.find((rule) => !rule.isValid(name))?.message ?? null;
