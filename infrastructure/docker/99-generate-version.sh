#!/bin/sh
set -eu

BOOT_EPOCH="$(date -u +%Y%m%dT%H%M%SZ)"
BOOT_ID="$(cat /proc/sys/kernel/random/uuid 2>/dev/null || od -An -N8 -tx1 /dev/urandom | tr -d ' \n')"
VERSION="${ORYVEN_BOOT_VERSION:-${BOOT_EPOCH}-${BOOT_ID}}"
STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

printf '{"version":"%s","startedAt":"%s"}\n' "$VERSION" "$STARTED_AT" > /usr/share/nginx/html/version.json

# Stamp all PWA asset links (?v=...) with the current container boot version so Safari/iOS
# never retains stale apple-touch-icon, favicon, or manifest caches across deployments.
if [ -f /usr/share/nginx/html/index.html ]; then
  sed -i "s/?v=[^\"' ]*/?v=${VERSION}/g" /usr/share/nginx/html/index.html
fi
if [ -f /usr/share/nginx/html/manifest.webmanifest ]; then
  sed -i "s/?v=[^\"' ]*/?v=${VERSION}/g" /usr/share/nginx/html/manifest.webmanifest
fi
