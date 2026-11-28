#!/usr/bin/env sh
# Prueba piloto en Safari (WebKit, iPhone 13) y Chrome (Pixel 7) con la imagen oficial de Playwright.
# Necesita la app servida: npm run build && npx vite preview --host 0.0.0.0 --port 4315
# Uso: e2e/run.sh [url]   (por defecto http://localhost:4315/). Capturas en e2e/out-<navegador>/
set -e
cd "$(dirname "$0")/.."
URL="${1:-http://localhost:4315/}"
for b in webkit chromium; do
  mkdir -p "e2e/out-$b"
  podman run --rm --network host --ipc host --security-opt label=disable \
    -v "$PWD:/app" -w /app mcr.microsoft.com/playwright:v1.59.1-noble \
    node e2e/pilot.mjs "$b" "$URL" "/app/e2e/out-$b"
done
