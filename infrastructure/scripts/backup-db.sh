#!/usr/bin/env sh
set -eu

# Controlled PostgreSQL backup helper for Oryven Docker deployments.
# Usage: ./infrastructure/scripts/backup-db.sh [output_dir] [retention_days]

BACKUP_DIR="${1:-./backups}"
RETENTION_DAYS="${2:-14}"
CONTAINER_NAME="${ORYVEN_POSTGRES_CONTAINER:-oryven_postgres}"
POSTGRES_USER="${POSTGRES_USER:-oryven}"
POSTGRES_DB="${POSTGRES_DB:-oryven}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TMP_SQL="${BACKUP_DIR}/.oryven-${POSTGRES_DB}-${TIMESTAMP}.sql"
OUTPUT_FILE="${BACKUP_DIR}/oryven-${POSTGRES_DB}-${TIMESTAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"
trap 'rm -f "${TMP_SQL}"' EXIT

echo "Creating compressed PostgreSQL backup at ${OUTPUT_FILE}..."
docker exec "${CONTAINER_NAME}" pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --clean --if-exists --no-owner --no-privileges > "${TMP_SQL}"
gzip -9 -c "${TMP_SQL}" > "${OUTPUT_FILE}"
rm -f "${TMP_SQL}"

echo "Pruning backups older than ${RETENTION_DAYS} days in ${BACKUP_DIR}..."
find "${BACKUP_DIR}" -type f -name "oryven-*.sql.gz" -mtime +"${RETENTION_DAYS}" -delete

echo "Backup completed successfully: ${OUTPUT_FILE}"
