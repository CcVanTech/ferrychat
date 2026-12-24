#!/usr/bin/env bash
# Validación rápida del CI: ningún `.env` ni llave real entre los archivos
# versionados. Sin dependencias. Revisa el árbol actual, no el historial.
set -uo pipefail
estado=0

envs=$(git ls-files | grep -E '(^|/)\.env($|\.)' | grep -vE '\.example$' || true)
if [ -n "$envs" ]; then
  echo "::error::Hay archivos .env versionados:"
  echo "$envs"
  estado=1
fi

# Llaves privadas, OpenRouter/OpenAI/Anthropic, GitHub, AWS, Google y Meta.
patron='-----BEGIN ([A-Z]+ )?PRIVATE KEY-----|sk-(or-v1|ant|proj)-[A-Za-z0-9_-]{32,}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|EAA[A-Za-z0-9]{100,}'
# Solo archivo y línea: el valor no debe quedar en el registro del CI.
hallazgos=$(git grep -nIE -e "$patron" | cut -d: -f1,2 || true)
if [ -n "$hallazgos" ]; then
  echo "::error::Posibles secretos en:"
  echo "$hallazgos"
  estado=1
fi

[ "$estado" = 0 ] && echo "Sin secretos a la vista."
exit $estado
