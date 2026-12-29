#!/usr/bin/env bash
# ¿Construir la imagen? Salta solo con una marca exacta ya encontrada
# (HIT=true) para la misma huella de insumos, y solo si la corrida es saltable.
# Entorno: DOCKER, SALTABLE, HIT, FINGERPRINT (cadenas "true"/"false"/"").
# Sale por stdout con `construir=true|false` (en CI, `>> "$GITHUB_OUTPUT"`).
# Ante cualquier duda, construye.
set -o pipefail

if [ "${DOCKER:-false}" != true ]; then
  echo "construir=false"
  exit 0
fi

if [ "${SALTABLE:-false}" = true ] && [ "${HIT:-false}" = true ] && [ -n "${FINGERPRINT:-}" ]; then
  echo "Marca encontrada para la huella ${FINGERPRINT}: no se construye." >&2
  echo "construir=false"
  exit 0
fi

echo "Se construye la imagen." >&2
echo "construir=true"
