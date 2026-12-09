#!/usr/bin/env bash
# Report breaking changes of the contract document against the last release.
# Usage: openapi-breaking.sh [BASE REVISION]
#          default BASE: the document at the highest vX.Y.Z tag
#          default REVISION: the document of the working tree
#        openapi-breaking.sh --check-rules
#          on scripts/openapi-breaking-fixtures: a removed optional response field
#          is one error; a new response enum value is no finding
# Needs oasdiff on PATH.
# Exit: 0 with findings (report mode); non-zero when a comparison cannot run
# or --check-rules fails.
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
    console.log("openapi-breaking: rules check passed");
  ' "$tmp/removed-field.out" "$tmp/new-enum-value.out"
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
    notice "no vX.Y.Z tag; nothing to compare"
    exit 0
  fi
  if ! git -C "$root" cat-file -e "$tag:$document" 2>/dev/null; then
    notice "$tag has no $document; nothing to compare"
    exit 0
  fi
  base="$tmp/base.json"
  git -C "$root" show "$tag:$document" > "$base"
  revision="$root/$document"
  echo "openapi-breaking: base $tag:$document"
else
  echo "usage: openapi-breaking.sh [BASE REVISION] | --check-rules" >&2
  exit 2
fi

if [ -n "${GITHUB_ACTIONS:-}" ]; then
  oasdiff breaking --config "$config" --format githubactions "$base" "$revision"
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    oasdiff breaking --config "$config" --format markdown "$base" "$revision" >> "$GITHUB_STEP_SUMMARY"
  fi
else
  oasdiff breaking --config "$config" --format text "$base" "$revision"
fi
