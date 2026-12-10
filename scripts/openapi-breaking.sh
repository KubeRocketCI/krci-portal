#!/usr/bin/env bash
# Fail on breaking changes of the contract document against the last release.
# Usage: openapi-breaking.sh [BASE REVISION]
#          default BASE: the document at the highest vX.Y.Z tag
#          default REVISION: the document of the working tree
#        openapi-breaking.sh --check-rules
#          on scripts/openapi-breaking-fixtures: a removed optional response field
#          is one error and fails the comparison in the text and githubactions
#          formats; a new response enum value is no finding
# Needs oasdiff on PATH.
# Exit: non-zero when the comparison finds an ERR level change, when a
# comparison cannot run, when --check-rules fails, or when
# .oasdiff-err-ignore.txt has lines and err-ignore-base in .oasdiff.yaml is not
# the base tag. With no base tag or no document at it: non-zero in GitHub
# Actions, 0 with a notice elsewhere. WARN and INFO findings are reported and
# do not fail.
# Bash 3.2 compatible (macOS /bin/bash).
set -euo pipefail

root=$(git rev-parse --show-toplevel)
document=packages/trpc/api/openapi.json
config="$root/.oasdiff.yaml"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

notice() {
  if [ -n "${GITHUB_ACTIONS:-}" ]; then
    echo "::warning::openapi-breaking: $1"
  else
    echo "openapi-breaking: $1" >&2
  fi
}

fail() {
  if [ -n "${GITHUB_ACTIONS:-}" ]; then
    echo "::error::openapi-breaking: $1"
  else
    echo "openapi-breaking: $1" >&2
  fi
  exit 1
}

# no_base MESSAGE: in CI a missing base fails the check; a local run skips it.
no_base() {
  if [ -n "${GITHUB_ACTIONS:-}" ]; then
    fail "$1"
  fi
  notice "$1; nothing to compare"
  exit 0
}

check_rules() {
  fixtures="$root/scripts/openapi-breaking-fixtures"
  oasdiff breaking --config "$config" --format json "$fixtures/base.json" "$fixtures/removed-field.json" > "$tmp/removed-field.out"
  oasdiff breaking --config "$config" --format json "$fixtures/base.json" "$fixtures/new-enum-value.json" > "$tmp/new-enum-value.out"

  # oasdiff JSON level 3 is ERR.
  node -e '
    const fs = require("fs");
    const [removedOut, addedOut] = process.argv.slice(1);
    const read = (f) => JSON.parse(fs.readFileSync(f, "utf8") || "[]");
    const removed = read(removedOut);
    const added = read(addedOut);
    const failures = [];
    if (removed.length !== 1 || removed[0].id !== "response-optional-property-removed" || removed[0].level !== 3) {
      failures.push("removed optional response field: want one response-optional-property-removed error, got " + JSON.stringify(removed));
    }
    if (added.length !== 0) {
      failures.push("new response enum value: want no finding, got " + JSON.stringify(added));
    }
    if (failures.length > 0) {
      console.error(failures.join("\n"));
      process.exit(1);
    }
  ' "$tmp/removed-field.out" "$tmp/new-enum-value.out"

  # oasdiff exits 1 on a finding at the --fail-on level and with another code
  # on a usage or configuration error.
  for format in text githubactions; do
    status=0
    oasdiff breaking --config "$config" --fail-on ERR --format "$format" \
      "$fixtures/base.json" "$fixtures/removed-field.json" > "$tmp/fail-on.out" 2>&1 || status=$?
    if [ "$status" -ne 1 ] || ! grep -q 'response-optional-property-removed' "$tmp/fail-on.out"; then
      echo "removed optional response field, --format $format: want exit 1 with response-optional-property-removed, got exit $status:" >&2
      cat "$tmp/fail-on.out" >&2
      exit 1
    fi
  done

  echo "openapi-breaking: rules check passed"
}

# check_err_ignore_base TAG: a non-empty ERR ignore list holds findings against
# the tag in the err-ignore-base comment of the config; fail when the base is
# another tag.
check_err_ignore_base() {
  ignore="$root/.oasdiff-err-ignore.txt"
  if ! grep -q '[^[:space:]]' "$ignore" 2>/dev/null; then
    return 0
  fi
  listed=$(grep -E '^# err-ignore-base:' "$config" | head -n 1 || true)
  listed=${listed#\# err-ignore-base:}
  listed=${listed// /}
  if [ "$listed" != "$1" ]; then
    fail ".oasdiff-err-ignore.txt lists findings against ${listed:-no tag}, the base is $1: remove the lines of the changes that $1 holds (every line when $1 is tagged from main) and set err-ignore-base in .oasdiff.yaml to $1"
  fi
}

if [ "$#" -eq 1 ] && [ "$1" = "--check-rules" ]; then
  check_rules
  exit 0
elif [ "$#" -eq 2 ]; then
  base=$1
  revision=$2
elif [ "$#" -eq 0 ]; then
  tag=$(git -C "$root" tag --list 'v*' --sort=-v:refname | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | head -n 1 || true)
  if [ -z "$tag" ]; then
    no_base "no vX.Y.Z tag"
  fi
  if ! git -C "$root" cat-file -e "$tag:$document" 2>/dev/null; then
    no_base "$tag has no $document"
  fi
  check_err_ignore_base "$tag"
  base="$tmp/base.json"
  git -C "$root" show "$tag:$document" > "$base"
  revision="$root/$document"
  echo "openapi-breaking: base $tag:$document"
else
  echo "usage: openapi-breaking.sh [BASE REVISION] | --check-rules" >&2
  exit 2
fi

if [ -n "${GITHUB_ACTIONS:-}" ]; then
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    oasdiff breaking --config "$config" --format markdown "$base" "$revision" >> "$GITHUB_STEP_SUMMARY"
  fi
  oasdiff breaking --config "$config" --fail-on ERR --format githubactions "$base" "$revision"
else
  oasdiff breaking --config "$config" --fail-on ERR --format text "$base" "$revision"
fi
