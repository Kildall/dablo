#!/bin/bash
set -e

export REGISTRY=localhost:5000
export REGISTRY_PREFIX=dablo
PLATFORM=linux/arm64

# Ensure buildx builder exists
docker buildx inspect dablo-builder >/dev/null 2>&1 || \
  docker buildx create --name dablo-builder --use
docker buildx use dablo-builder

# Build and push all server images in parallel
echo "==> Building and pushing all server images..."
docker buildx bake \
  -f ./server/docker-bake.hcl \
  --set "*.platform=${PLATFORM}" \
  --push

# Web
echo "==> Building and pushing web..."
docker buildx build \
  --platform "${PLATFORM}" \
  --target prod \
  --tag "${REGISTRY}/${REGISTRY_PREFIX}-web:latest" \
  --push \
  ./web

# LiveKit
echo "==> Building and pushing livekit..."
docker buildx build \
  --platform "${PLATFORM}" \
  --tag "${REGISTRY}/${REGISTRY_PREFIX}-livekit:latest" \
  --push \
  ./livekit

echo "==> Done! All images pushed to ${REGISTRY}/${REGISTRY_PREFIX}-*"
