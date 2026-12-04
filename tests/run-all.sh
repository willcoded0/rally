#!/usr/bin/env bash
# Full verification: backend + API suites, every browser suite locally, every browser
# suite against the live GitHub Pages frontend (with a disposable API), and read-only
# production smoke checks. Never writes to production data.
cd "$(dirname "$0")/.."
PAGES=${PAGES_URL:-https://willcoded0.github.io/rally}
OUT=${OUT:-/tmp/rally-all}; mkdir -p "$OUT"
pass=0; fail=0; results=()
run() { local name=$1; shift; local log="$OUT/${name//[^a-zA-Z0-9]/_}.log"
  if timeout 900 "$@" >"$log" 2>&1 && ! grep -qE "ISSUES|ISSUE |FAILED|AssertionError" "$log"; then pass=$((pass+1)); results+=("PASS $name")
  else fail=$((fail+1)); results+=("FAIL $name  ($log)"); fi; echo "${results[-1]}"; }
run "django unit tests" .venv/bin/python manage.py test --noinput
run "frontend syntax" node tests/syntax.js
run "API matrix" env DB_FILE=$OUT/api node test.js
run "season simulation" env DB_FILE=$OUT/sim node tests/sim.js
run "six-week practice season" env DB_FILE=$OUT/practice node tests/practice.js
run "sessions" env DB_FILE=$OUT/sessions node tests/sessions.js
for s in e2e usability theme desktop persistence; do
  run "local browser: $s" env DB_FILE=$OUT/l-$s node tests/$s.js
  run "GITHUB PAGES browser: $s" env PAGES_URL=$PAGES DB_FILE=$OUT/p-$s node -r ./tests/pages-mode.js tests/$s.js
done
run "production smoke (read-only)" node tests/pages-smoke.js
printf '\n%s\n' "${results[@]}"; echo "TOTAL: $pass passed, $fail failed"; [ $fail = 0 ]
