#!/usr/bin/env bash
# Sobe um PostgreSQL descartável, aplica o schema duas vezes e roda os testes de regra.
set -euo pipefail
cd "$(dirname "$0")/../.."
B=${PGBIN:-/usr/lib/postgresql/16/bin}
D=$(mktemp -d /tmp/pgvr.XXXX)
cp supabase/schema.sql test/sql/flows.sql "$D"/
chown -R postgres "$D"
run() { su postgres -c "$1"; }
run "$B/initdb -D $D/db -A trust >/dev/null"
run "$B/pg_ctl -D $D/db -o '-k $D -c listen_addresses=' -l $D/log start >/dev/null"
trap 'run "$B/pg_ctl -D $D/db stop >/dev/null"; rm -rf "$D"' EXIT
P="psql -q -h $D -U postgres -d postgres -v ON_ERROR_STOP=1"
run "$P -c 'create role anon; create role authenticated; create role service_role bypassrls;'"
run "$P -f $D/schema.sql" >/dev/null 2>&1
run "$P -f $D/schema.sql" >/dev/null 2>&1
run "$P -f $D/flows.sql" 2>&1 | grep -E "ok |TODOS|ERROR|esperava"
