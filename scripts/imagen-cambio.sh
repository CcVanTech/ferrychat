#!/usr/bin/env bash
# ¿Hay que construir la imagen Docker? Imprime `cambio=true` o `cambio=false`.
# Compara con el último commit de la rama cuyo CI terminó bien (no con el push
# anterior a secas: pudo fallar o cancelarse sin haber probado la imagen).
# Entorno: GITHUB_EVENT_NAME, GITHUB_REPOSITORY, RAMA y GH_TOKEN. En un PR,
# HEAD es el commit de mezcla: HEAD^1 la base y HEAD^2 la punta de la rama.
set -uo pipefail

patron='^(Dockerfile|\.dockerignore|ferrychat-entrypoint\.sh|package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.npmrc|next\.config\.ts|tsconfig\.json|tailwind\.config\.ts|postcss\.config\.mjs|scripts/migrate\.mjs|scripts/seed/|scripts/imagen-cambio\.sh|\.github/workflows/)'

punta=HEAD
[ "$GITHUB_EVENT_NAME" = pull_request ] && punta=HEAD^2

base=$(gh api -X GET "repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs" \
  -f branch="$RAMA" -f event="$GITHUB_EVENT_NAME" -f status=success -f per_page=1 \
  --jq '.workflow_runs[0].head_sha // empty' 2>/dev/null) || base=""

if [ -n "$base" ] && git fetch --quiet --no-tags --depth=1 origin "$base" 2>/dev/null; then
  echo "Se compara con la última corrida correcta: $base" >&2
elif [ "$GITHUB_EVENT_NAME" = pull_request ]; then
  echo "Sin corrida correcta previa: se revisa el PR entero." >&2
  base=HEAD^1
  punta=HEAD
else
  echo "Sin con qué comparar: se construye." >&2
  echo "cambio=true"
  exit 0
fi

# Si el diff falla, se construye: no se da por buena una imagen sin probar.
if ! archivos=$(git diff --name-only "$base" "$punta"); then
  echo "cambio=true"
elif grep -qE "$patron" <<<"$archivos"; then
  echo "cambio=true"
else
  echo "cambio=false"
fi
