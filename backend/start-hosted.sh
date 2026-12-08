#!/usr/bin/env bash
set -euo pipefail

python manage.py migrate --noinput

python manage.py run_post_worker &
worker_pid=$!
daphne -b 0.0.0.0 -p "${PORT:-8000}" core.asgi:application &
web_pid=$!

stop() {
    trap - EXIT INT TERM
    kill "$worker_pid" "$web_pid" 2>/dev/null || true
    wait "$worker_pid" "$web_pid" 2>/dev/null || true
}

trap stop EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Restart the service if either process exits unexpectedly.
wait -n "$worker_pid" "$web_pid"
exit 1
