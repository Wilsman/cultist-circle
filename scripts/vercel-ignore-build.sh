#!/bin/bash
# Vercel's Ignored Build Step (vercel.json "ignoreCommand").
# Exit 0 skips the build; any other exit builds.
#
# Skips only when every file changed since the last successful deployment is
# documentation: anything under docs/, or a .md file outside public/ (files in
# public/ are served by the site). Builds whenever the changes can't be
# worked out, so an error never skips a build.

base="${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}"
changed=$(git diff --name-only "$base" HEAD) || exit 1

# Nothing changed, as in a redeploy of the same commit: build.
[ -n "$changed" ] || exit 1

# Any file that isn't documentation: build.
if printf '%s\n' "$changed" |
  awk '!/^docs\// && !(/\.md$/ && !/^public\//) { found = 1 } END { exit !found }'; then
  exit 1
fi

echo "Only documentation changed since $base; skipping the build."
exit 0
