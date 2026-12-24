#!/usr/bin/env bash
# Decide qué gates del CI corren para un conjunto de cambios. Sale por stdout
# con `clave=valor` (en CI, `>> "$GITHUB_OUTPUT"`).
#
# Si hay duda, corre todo: sin base usable, con un error de git, con diff vacío,
# en `workflow_dispatch`, en un push a main o con `--completo`. Nunca marca
# Docker por un fallo, y en esos casos `saltable=false`: la marca de Docker no
# puede evitar el build.
#
# Uso local:  clasificar-cambios.sh [--completo] [--base REV]... [--head REV]
# En Actions (GITHUB_EVENT_NAME definido) calcula las bases solo:
#   pull_request → HEAD^1 (el merge de PR contra su base).
#   push         → `before` y la última corrida correcta de la rama; las dos
#                  se comparan (unión) para no dar por bueno un push cuya
#                  corrida anterior falló. Sin una de las dos → todo.
set -o pipefail

completo=0
bases=()
cabeza=HEAD
while [ $# -gt 0 ]; do
  case "$1" in
    --completo) completo=1 ;;
    --base) bases+=("$2"); shift ;;
    --head) cabeza="$2"; shift ;;
    *) echo "clasificar-cambios: argumento desconocido" >&2; exit 2 ;;
  esac
  shift
done

# Insumos que disparan Docker (los mismos que clasifican como "docker" abajo).
# La huella sale solo de estos: src/, workflows y documentación no la mueven.
# Lo que se garantiza es que cambia cuando cambia alguno de estos archivos
# (ruta, modo o contenido); NO que la imagen sea idéntica a la de otra
# construcción: la imagen también copia el resto del repo.
INSUMOS_DOCKER=(Dockerfile ferrychat-entrypoint.sh .dockerignore package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc next.config.ts tsconfig.json tailwind.config.ts postcss.config.mjs drizzle scripts/migrate.mjs scripts/seed scripts/agente-ia.ts)

# Huella: `git ls-files -s` da modo, hash de contenido y ruta de cada insumo.
# Vacía si git falla o si no hay ninguno: entonces la marca no se usa.
huella() {
  local lista
  lista=$(git ls-files -s -- "${INSUMOS_DOCKER[@]}" 2>/dev/null) || return 0
  if [ -z "$lista" ]; then return 0; fi
  printf '%s\n' "$lista" | git hash-object --stdin 2>/dev/null
}

fp=$(huella)

# Saltable: la marca de Docker puede evitar el build solo en un push o PR
# normal. Manual, push a main y cualquier duda fuerzan el build.
saltable=1
if [ "${GITHUB_EVENT_NAME:-}" = workflow_dispatch ]; then saltable=0; fi
if [ "${GITHUB_EVENT_NAME:-}" = push ] && [ "${RAMA:-}" = main ]; then saltable=0; fi

salir_completo() {
  echo "completo=true"
  echo "solo_docs=false"
  echo "lint=true"
  echo "build=true"
  echo "docker=true"
  echo "pruebas=true"
  echo "workflows=true"
  echo "saltable=false"
  echo "fingerprint=$fp"
  exit 0
}

if [ "$completo" = 1 ]; then salir_completo; fi

if [ ${#bases[@]} -eq 0 ] && [ -n "${GITHUB_EVENT_NAME:-}" ]; then
  case "$GITHUB_EVENT_NAME" in
    pull_request) bases=(HEAD^1) ;;
    push)
      if [ -z "${ANTES_PUSH:-}" ] || [[ "$ANTES_PUSH" =~ ^0+$ ]]; then salir_completo; fi
      bases=("$ANTES_PUSH")
      ultima=$(gh api -X GET "repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs" \
        -f branch="$RAMA" -f event=push -f status=success -f per_page=1 \
        --jq '.workflow_runs[0].head_sha // empty' 2>/dev/null) || salir_completo
      if [ -z "$ultima" ]; then salir_completo; fi
      bases+=("$ultima")
      ;;
    *) salir_completo ;;
  esac
fi

if [ ${#bases[@]} -eq 0 ]; then salir_completo; fi

tmp=$(mktemp) || salir_completo
trap 'rm -f "$tmp"' EXIT
for b in "${bases[@]}"; do
  git cat-file -e "$b^{commit}" 2>/dev/null || salir_completo
  git diff -z --no-renames --name-only "$b" "$cabeza" -- >>"$tmp" 2>/dev/null || salir_completo
done

# Un diff vacío tampoco se da por bueno: puede ser un error silencioso.
if [ ! -s "$tmp" ]; then salir_completo; fi

lint=0 build=0 docker=0 workflows=0 solo_docs=1
while IFS= read -r -d '' f; do
  if [[ $f =~ ^(Dockerfile|ferrychat-entrypoint\.sh|\.dockerignore)$ ]]; then
    # Solo la imagen: no mueve tipos, lint ni build.
    docker=1; solo_docs=0
  elif [[ $f =~ ^(drizzle/|package\.json$|pnpm-lock\.yaml$|pnpm-workspace\.yaml$|\.npmrc$|next\.config\.ts$|tsconfig\.json$|tailwind\.config\.ts$|postcss\.config\.mjs$|scripts/migrate\.mjs$|scripts/seed/|scripts/agente-ia\.ts$) ]]; then
    # Insumos de la imagen: entran a Docker y a todos los gates de código.
    docker=1; lint=1; build=1; solo_docs=0
  elif [[ $f =~ ^(\.github/|scripts/(revisar-secretos|clasificar-cambios|decidir-docker|validar-workflows)\.sh$) ]]; then
    # CI y su validación: solo actionlint y pruebas (los tests de CI viven en
    # tests/unit). No compilan TS ni construyen, y nunca disparan Docker.
    workflows=1; solo_docs=0
  elif [[ $f =~ ^scripts/rebrand\.mjs$ ]]; then
    # Lo usa la validación de marca y es código Node: lint y build.
    lint=1; build=1; solo_docs=0
  elif [[ ($f =~ ^(docs|specs)/ && $f != docs/openapi.json) || $f =~ \.md$ ]]; then
    # Documentación: no mueve gates. Las pruebas corren igual: algunas leen
    # CHANGELOG, README o docs/ como fuente.
    :
  elif [[ $f =~ ^tests/ || $f =~ \.test\.tsx?$ ]]; then
    # Solo pruebas: tipos, lint y pruebas, sin build ni imagen.
    lint=1; solo_docs=0
  else
    # Código de la app (incluye docs/openapi.json, que el build importa).
    lint=1; build=1; solo_docs=0
  fi
done <"$tmp"

sino() { if [ "$1" = 1 ]; then echo true; else echo false; fi; }
echo "completo=false"
echo "solo_docs=$(sino $solo_docs)"
echo "lint=$(sino $lint)"
echo "build=$(sino $build)"
echo "docker=$(sino $docker)"
echo "pruebas=true"
echo "workflows=$(sino $workflows)"
echo "saltable=$(sino $saltable)"
echo "fingerprint=$fp"
