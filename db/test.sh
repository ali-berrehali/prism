#!/bin/sh
# Prism — database test: load schema + seed twice (idempotency proof),
# run the verification queries, and fail on any mismatch.
#
# Usage: bash db/test.sh
# Requires: a running PostgreSQL 16 cluster and passwordless sudo to the
# postgres superuser (sudo -u postgres psql). Uses a scratch database
# named prism_test; drops and recreates it on every run. Nothing else
# in the cluster is touched.
set -eu

DB=prism_test
PSQL="sudo -u postgres psql -v ON_ERROR_STOP=1 -q"
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

echo "== drop/create scratch database $DB =="
sudo -u postgres psql -q -c "DROP DATABASE IF EXISTS $DB;"
sudo -u postgres psql -q -c "CREATE DATABASE $DB;"

echo "== load schema + seed (first pass) =="
$PSQL -d "$DB" -f "$DIR/schema.sql"
$PSQL -d "$DB" -f "$DIR/seed.sql"

echo "== load schema + seed (second pass — must be clean) =="
$PSQL -d "$DB" -f "$DIR/schema.sql"
$PSQL -d "$DB" -f "$DIR/seed.sql"

echo "== verify =="
OUTPUT=$($PSQL -d "$DB" -f "$DIR/verify.sql")
printf '%s\n' "$OUTPUT"

echo "== assert: no FAIL rows =="
case "$OUTPUT" in
    *FAIL*) echo "FAIL: at least one verification check failed" >&2; exit 1 ;;
esac

PASS_COUNT=$(printf '%s\n' "$OUTPUT" | grep -c 'PASS' || true)
if [ "$PASS_COUNT" -lt 22 ]; then
    echo "FAIL: expected at least 22 PASS rows, found $PASS_COUNT" >&2
    exit 1
fi

echo "== all $PASS_COUNT checks PASS; second load clean (idempotent) =="
echo "== dropping scratch database $DB =="
sudo -u postgres psql -q -c "DROP DATABASE $DB;"
