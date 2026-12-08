#!/bin/sh
set -e

# Start Python FastAPI intelligence service on internal loopback
python3 -m uvicorn app.main:app --app-dir /app/apps/intelligence --host 127.0.0.1 --port 8000 &
PY_PID=$!

# Optionally start embedded background worker on free tier (postgres_outbox / bullmq)
WORKER_PID=""
if [ "${ENABLE_EMBEDDED_WORKER:-true}" = "true" ]; then
  node /app/apps/worker/dist/index.js &
  WORKER_PID=$!
fi

cleanup() {
  echo "Shutting down ClientSphere services..."
  [ -n "$WORKER_PID" ] && kill -TERM "$WORKER_PID" 2>/dev/null || true
  kill -TERM "$PY_PID" 2>/dev/null || true
  exit 0
}
trap cleanup TERM INT

# Start Express API in foreground on Render's assigned $PORT
exec node /app/apps/api/dist/server.js
