# Contributing to KRCI Portal

:+1::tada: First off, thanks for taking the time to contribute! :tada::+1:

The following is a set of guidelines for contributing to KRCI Portal, hosted in the [KubeRocketCI Organization](https://github.com/KubeRocketCI) on GitHub. These are mostly guidelines, not rules. Use your best judgment, and feel free to propose changes to this document in a pull request.

#### Table Of Contents

[Code of Conduct](#code-of-conduct)

[How Can I Contribute?](#how-can-i-contribute)

* [Reporting Bugs](#reporting-bugs)
* [Suggesting Enhancements](#suggesting-enhancements)
* [Pull Requests](#pull-requests)

[Styleguides](#styleguides)

* [Git Commit Messages](#git-commit-messages)
* [TypeScript Styleguide](#typescript-styleguide)

## Code of Conduct

This project and everyone participating in it is governed by the [KRCI Portal Code of Conduct](CODE_OF_CONDUCT.md). By participating, you are expected to uphold this code. Please report unacceptable behavior to [SupportEPMD-EDP@epam.com](mailto:SupportEPMD-EDP@epam.com).

## How Can I Contribute?

### Reporting Bugs

This section guides you through submitting a bug report for KRCI Portal. Following these guidelines helps maintainers and the community understand your report, reproduce the behavior, and find related reports.

Before creating an issue, please perform a [cursory search](https://github.com/search?q=repo%3AKubeRocketCI%2Fkrci-portal+is%3Aissue&type=issues) to see if the problem has already been reported. If it has **and the issue is still open**, add a comment to the existing issue instead of opening a new one.

> **Note:** If you find a **Closed** issue that seems like it is the same thing that you're experiencing, open a new issue and include a link to the original issue in the body of your new one.

#### How Do I Submit A (Good) Bug Report?

Bugs are tracked as [GitHub issues](https://guides.github.com/features/issues/). Create an issue on the repository and provide the following information by filling in [the template](https://github.com/KubeRocketCI/krci-portal/.github/blob/main/.github/ISSUE_TEMPLATE/bug_report.md).

Explain the problem and include additional details to help maintainers reproduce the problem:

* **Use a clear and descriptive title** for the issue to identify the problem.
* **Describe the exact steps which reproduce the problem** in as many details as possible. For example, start by explaining how you started KRCI Portal, e.g. which command exactly you used in the terminal, or how you started KRCI Portal otherwise. When listing steps, **don't just say what you did, but explain how you did it**.
* **Provide specific examples to demonstrate the steps**. Include links to files or GitHub projects, or copy/pasteable snippets, which you use in those examples. If you're providing snippets in the issue, use [Markdown code blocks](https://help.github.com/articles/markdown-basics/#multiple-lines).
* **Describe the behavior you observed after following the steps** and point out what exactly is the problem with that behavior.
* **Explain which behavior you expected to see instead and why.**
* **Include screenshots and animated GIFs** which show you following the described steps and clearly demonstrate the problem.

Include details about your configuration and environment:

* **Which version of KRCI Portal are you using?**
* **What's the name and version of the Kubernetes cluster you're using**?
* **Which browser and version are you using?** (for frontend issues)
* **What's the name and version of the OS you're using?**

### Suggesting Enhancements

This section guides you through submitting an enhancement suggestion for KRCI Portal, including completely new features and minor improvements to existing functionality. Following these guidelines helps maintainers and the community understand your suggestion and find related suggestions.

Before creating enhancement suggestions, please perform a [cursory search](https://github.com/search?q=repo%3AKubeRocketCI%2Fkrci-portal+is%3Aissue&type=issues) to see if the enhancement has already been suggested. If it has, add a comment to the existing issue instead of opening a new one. When you are creating an enhancement suggestion, please [include as many details as possible](#how-do-i-submit-a-good-enhancement-suggestion). Fill in [the template](https://github.com/KubeRocketCI/krci-portal/.github/blob/main/.github/ISSUE_TEMPLATE/feature_request.md), including the steps that you imagine you would take if the feature you're requesting existed.

#### How Do I Submit A (Good) Enhancement Suggestion?

Enhancement suggestions are tracked as [GitHub issues](https://guides.github.com/features/issues/). Create an issue on repository and provide the following information:

* **Use a clear and descriptive title** for the issue to identify the suggestion.
* **Provide a step-by-step description of the suggested enhancement** in as many details as possible.
* **Provide specific examples to demonstrate the steps**. Include copy/pasteable snippets which you use in those examples, as [Markdown code blocks](https://help.github.com/articles/markdown-basics/#multiple-lines).
* **Describe the current behavior** and **explain which behavior you expected to see instead** and why.
* **Include screenshots and animated GIFs** which help you demonstrate the steps or point out the part of KRCI Portal which the suggestion is related to.
* **Explain why this enhancement would be useful**
* **Which version of KRCI Portal are you using?**
* **What's the name and version of the Kubernetes cluster you're using**?

#### Local development

KRCI Portal can be developed locally. For instructions on how to do this, see the sections in the [Local Development](https://docs.kuberocketci.io/docs/developer-guide/local-development) documentation.

### Pull Requests

The process described here has several goals:

* Maintain KRCI Portal's quality
* Fix problems that are important to users
* Engage the community in working toward the best possible version of KRCI Portal

Please follow these steps to have your contribution considered by the maintainers:

1. Follow all instructions in [the template](/.github/PULL_REQUEST_TEMPLATE.md)
2. Follow the [styleguides](#styleguides)
3. After you submit your pull request, verify that all [status checks](https://help.github.com/articles/about-status-checks/) are passing <details><summary>What if the status checks are failing?</summary>If a status check is failing, and you believe that the failure is unrelated to your change, please leave a comment on the pull request explaining why you believe the failure is unrelated. A maintainer will re-run the status check for you. If we conclude that the failure was a false positive, then we will open an issue to track that problem with our status check suite.</details>

While the prerequisites above must be satisfied prior to having your pull request reviewed, the reviewer(s) may ask you to complete additional design work, tests, or other changes before your pull request can be ultimately accepted.

## Styleguides

### Pull Request

* Merge request can't contain more than one commit. Please squash your commits.

### Git Commit Messages

Commit messages **must** follow the platform format for Jira traceability and changelog generation:

**Format:** `EPMDEDP-<ID>: <type>: <description>`

**Example:** `EPMDEDP-16058: feat: add feature`

**Allowed types:**

| Type     | Purpose                    |
|----------|----------------------------|
| feat     | New feature                |
| fix      | Bug fix                    |
| docs     | Documentation changes      |
| style    | Code style/formatting      |
| refactor | Code refactoring           |
| test     | Adding/updating tests      |
| chore    | Maintenance tasks          |

Use the `!` suffix after the type for breaking changes (e.g. `feat!: change API`).

**Additional guidelines:**

* Use the present tense ("Add feature" not "Added feature")
* Use the imperative mood ("Move cursor to..." not "Moves cursor to...")
* Limit the first line to 85 characters or less
* Write the body and the PR body as facts, then the list of changes; leave out the account of the investigation
* Reference issues and pull requests liberally after the first line

### TypeScript Styleguide

* Use TypeScript for all new code
* Follow the existing code style and formatting
* Use meaningful variable and function names
* A comment states why the code exists where the surrounding context does not show it. When in doubt, leave no comment.
* Comment only what the code cannot show. A comment earns its line when a reader cannot get its fact from the code within 5 lines or one go-to-definition: a cross-file fact, an invariant, an upstream or server-version constraint, null semantics, an ordering contract, a surprising default. A story or test doc comment states the fixture fact that the assertions rely on.
* A comment or field doc whose fact the code shows within that bound is removed, also on an exported type.
* A comment that makes sense only next to the diff is removed: the intent of the change, what it replaces, a repeat of a test title or a lint config.
* Each kept or rewritten comment: its claim is checked against the code it names, also a claim carried over from the old text.
* Prefer functional programming patterns where appropriate
* Use strict type checking

### Testing

* Write unit tests for new functionality
* Ensure all tests pass before submitting a pull request
* Use Vitest for testing
* Aim for high test coverage
* Write integration tests for complex features

### Agent skills

* Skills live in `.claude/skills/<name>/SKILL.md`, agents in `.claude/agents/`
* Name an exact symbol or path only for an entry point that is hard to find, the subject of a trap, an exemplar (at most 3) or a command
* One fact has one home: not in two skills, not in a skill and `CLAUDE.md`
* State what the code does today, with no history
* Cite a repo path root-relative in a code span, leave out line numbers
* Before a release, or after a larger refactor, run `/doctor prompt-audit .claude/skills` in a Claude Code session and correct what it reports
* After a change run `claude plugin validate .claude --strict`: CI does not run it

### Code Quality

* Run `pnpm lint` to check for linting errors
* Run `pnpm format:check` to verify code formatting
* Run `pnpm test:coverage` to ensure adequate test coverage
* Follow the existing project structure and conventions
