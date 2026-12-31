#!/bin/bash
# Applies every migration to a throwaway Postgres container and checks the access rules.
# Needs Docker. Touches no Supabase database.
set -euo pipefail
cd "$(dirname "$0")/.."
name="ots-rls-test-$$"
docker run -d --rm --name "$name" -e POSTGRES_PASSWORD=test postgres:15-alpine >/dev/null
trap 'docker stop "$name" >/dev/null' EXIT
# The server restarts once while initialising, so wait for the TCP listener
until docker exec "$name" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; do sleep 1; done
cat tests/stubs.sql migrations/*.sql tests/rls.sql |
  docker exec -i "$name" psql -U postgres -v ON_ERROR_STOP=1 -q -o /dev/null
echo "All access rules passed"
