#!/usr/bin/env bash
# Validación rápida del CI: ningún `.env` ni llave real entre los archivos
# versionados. Sin dependencias. Revisa el árbol actual, no el historial.
# Salida: 0 sin hallazgos · 1 hallazgos · 2 git falló (no se pudo revisar).
# Nunca imprime el valor encontrado: solo archivo y línea.
set -o pipefail

if ! archivos=$(git ls-files); then
  echo "::error::git ls-files falló: no se pudieron revisar los secretos" >&2
  exit 2
fi

estado=0
envs=$(grep -E '(^|/)\.env($|\.)' <<<"$archivos" | grep -vE '\.example$' || true)
if [ -n "$envs" ]; then
  echo "::error::Hay archivos .env versionados:"
  echo "$envs"
  estado=1
fi

# Llaves privadas, OpenRouter/OpenAI/Anthropic, GitHub, AWS, Google y Meta.
patron='-----BEGIN ([A-Z]+ )?PRIVATE KEY-----|sk-(or-v1|ant|proj)-[A-Za-z0-9_-]{32,}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|EAA[A-Za-z0-9]{100,}'
# git grep: 0 hay coincidencias, 1 no hay, cualquier otra cosa es un error.
hallazgos=$(git grep -nIE -e "$patron" 2>/dev/null)
rc=$?
case $rc in
  0) ;;
  1) hallazgos="" ;;
  *)
    echo "::error::git grep falló: no se pudieron revisar los secretos" >&2
    exit 2
    ;;
esac
if [ -n "$hallazgos" ]; then
  echo "::error::Posibles secretos en (archivo:línea, sin el valor):"
  cut -d: -f1,2 <<<"$hallazgos"
  estado=1
fi

if [ "$estado" = 0 ]; then
  echo "Sin secretos a la vista."
fi
exit $estado
