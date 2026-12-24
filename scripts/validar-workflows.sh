#!/usr/bin/env bash
# Valida .github/workflows con actionlint: versión y SHA-256 fijados, sin
# instalación global. `ACTIONLINT_BIN` salta la descarga (pruebas y local).
set -euo pipefail

version=1.7.7
if [ -n "${ACTIONLINT_BIN:-}" ]; then
  exec "$ACTIONLINT_BIN" -no-color
fi

case "$(uname -s)-$(uname -m)" in
  Linux-x86_64)  plat=linux_amd64;  sha=023070a287cd8cccd71515fedc843f1985bf96c436b7effaecce67290e7e0757 ;;
  Darwin-arm64)  plat=darwin_arm64; sha=2693315b9093aeacb4ebd91a993fea54fc215057bf0da2659056b4bc033873db ;;
  Darwin-x86_64) plat=darwin_amd64; sha=28e5de5a05fc558474f638323d736d822fff183d2d492f0aecb2b73cc44584f5 ;;
  *) echo "::error::Sin actionlint fijado para $(uname -s)-$(uname -m)" >&2; exit 2 ;;
esac

dir=$(mktemp -d "${TMPDIR:-/tmp}/actionlint.XXXXXX")
trap 'rm -rf "$dir"' EXIT
curl -fsSL --retry 3 -o "$dir/actionlint.tar.gz" \
  "https://github.com/rhysd/actionlint/releases/download/v${version}/actionlint_${version}_${plat}.tar.gz"
# Si el hash no cuadra, no se ejecuta nada descargado.
echo "$sha  $dir/actionlint.tar.gz" | shasum -a 256 -c - >/dev/null \
  || { echo "::error::El SHA-256 de actionlint no coincide" >&2; exit 2; }
tar -xzf "$dir/actionlint.tar.gz" -C "$dir" actionlint
"$dir/actionlint" -no-color
