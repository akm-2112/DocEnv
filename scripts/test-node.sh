#!/bin/sh
# Run a package's Node tests. A skipped test counts as a failure, because the
# API tests skip themselves when TEST_DATABASE_URL is missing.
set -eu
log=$(mktemp)
trap 'rm -f "$log"' EXIT
status=0
node --experimental-strip-types --test --test-reporter=spec --test-reporter-destination=stdout \
  --test-reporter=tap --test-reporter-destination="$log" test/*.test.mjs || status=$?
[ "$status" -eq 0 ] || exit "$status"
grep -q '^# pass [1-9]' "$log" || { echo 'No tests ran.' >&2; exit 1; }
grep -q '^# skipped 0$' "$log" && grep -q '^# todo 0$' "$log" || { echo 'Some tests were skipped.' >&2; exit 1; }
