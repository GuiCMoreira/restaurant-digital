#!/usr/bin/env bash
# Instala e compila o pacote de tipos e os quatro serviços.
set -euo pipefail
cd "$(dirname "$0")/.."

npm ci --include=dev --prefix packages/shared-types
npm run build --prefix packages/shared-types

for service in order kitchen sale notification; do
  npm ci --include=dev --prefix "services/$service-service"
  npm run build --prefix "services/$service-service"
done
