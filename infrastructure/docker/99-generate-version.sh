#!/bin/sh
set -eu

BOOT_EPOCH="$(date -u +%Y%m%dT%H%M%SZ)"
BOOT_ID="$(cat /proc/sys/kernel/random/uuid 2>/dev/null || od -An -N8 -tx1 /dev/urandom | tr -d ' \n')"
VERSION="${ORYVEN_BOOT_VERSION:-${BOOT_EPOCH}-${BOOT_ID}}"
STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

printf '{"version":"%s","startedAt":"%s"}\n' "$VERSION" "$STARTED_AT" > /usr/share/nginx/html/version.json
