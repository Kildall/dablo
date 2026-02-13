#!/bin/bash
set -e

REGISTRY=registry.kildall.ar/dablo
PLATFORM=linux/arm64

# Ensure buildx builder exists
docker buildx inspect dablo-builder >/dev/null 2>&1 || \
  docker buildx create --name dablo-builder --use
docker buildx use dablo-builder

# Server targets (all from server/Dockerfile)
for target in api events autumn january gifbox crond pushd voice-ingress; do
  echo "==> Building and pushing ${target}..."
  docker buildx build \
    --platform "${PLATFORM}" \
    --target "${target}" \
    --tag "${REGISTRY}/${target}:latest" \
    --push \
    ./server
done

# Web
echo "==> Building and pushing web..."
docker buildx build \
  --platform "${PLATFORM}" \
  --target prod \
  --tag "${REGISTRY}/web:latest" \
  --push \
  ./web

# LiveKit
echo "==> Building and pushing livekit..."
docker buildx build \
  --platform "${PLATFORM}" \
  --tag "${REGISTRY}/livekit:latest" \
  --push \
  ./livekit

echo "==> Done! All images pushed to ${REGISTRY}"
