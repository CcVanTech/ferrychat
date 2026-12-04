# Rebrand FerryChat

FerryChat es un fork MIT de **Vocero CRM** (ver `LICENSE`). El renombre a
FerryChat se aplicó en el commit `171fb41`; el histórico (`specs/`,
`CHANGELOG.md`, `docs/bitacora-*`, `docs/plan-*`, `drizzle/`) se conserva
intacto a propósito. Esta guía y `scripts/rebrand.mjs` permiten repetir el
rebautizo tras cada sincronización con el upstream sin reescribir el pasado.

## Mapeo

| Antes | Después |
|---|---|
| `Vocero CRM` / `Vocero` | `FerryChat` |
| `vocero-crm` | `ferrychat` |
| `ghcr.io/kevinrivm/vocero-crm` | `ghcr.io/ccvantech/ferrychat` |
| `VOCERO_CRM_VERSION` | `FERRYCHAT_VERSION` |
| `VOCERO_API_KEY` / `VOCERO_MCP_URL` | `FERRYCHAT_API_KEY` / `FERRYCHAT_MCP_URL` |
| usuario/entrypoint `vocero` / `vocero-entrypoint.sh` | `ferrychat` / `ferrychat-entrypoint.sh` |
| compose `vocero-dev` | `ferrychat-dev` |
| BD/volúmenes/bucket `vocero*` | `ferrychat*` |
| cookies `vocero-theme` / `vocero-apariencia` | `ferrychat-theme` / `ferrychat-apariencia` |
| `plugin/vocero`, skill `configurar-vocero` | `plugin/ferrychat`, skill `configurar-ferrychat` |

## NO renombrar (y por qué)

- **`LICENSE`** y el crédito de autoría: es la licencia MIT del proyecto
  original; el fork debe conservarla.
- **Cabeceras `X-Vocero-*` / `x-vocero-*`** y la ruta **`/vocero/dispatch`**:
  son contrato entre el CRM y el cerebro (Nea); renombrarlas rompe cerebros
  ya desplegados.
- **`Vocero Cloud`**, **`vocerocrm.com`**, **`vocerocrm-cloud`**: nombre y
  dominio del producto upstream; se citan como origen, no como esta app.
- **Claves de tema `vocero` / `vocero-oscuro`**: son valores guardados en la
  BD y en cookies; renombrarlas perdería la apariencia elegida.
- **Logo «v»** (`isVoceroName`, `voceroFaviconSvg`, `marcaVocero`): la «v» es
  la marca de Vocero y solo se dibuja si la instancia se llama así.
- **`specs/`**, **`CHANGELOG.md`**, **`docs/bitacora-*`**, **`docs/plan-*`**,
  **`drizzle/`**: documentación y migraciones históricas.
- **`canario-de-formato-vocero`**: cadena congelada de una prueba de hash;
  cambiarla invalida el canario.

Casos legítimos que el script protege además de la lista anterior:
`vocero-core` (rutas de `specs/` citadas desde docs), `heredado de Vocero`,
`originó a Vocero`, `se llame Vocero`, `la marca Vocero` y
`de la marca Vocero`. Son frases de la guía de diseño y de los ADR que hablan
del nombre original; si aparece una nueva, añádela al patrón `PROTEGIDO` de
`scripts/rebrand.mjs` y a esta lista.

## Rama de sincronización

`main` es el producto FerryChat: allí vive el rebrand y allí se trabaja. Para no
volver a ensuciar `main` en cada sincronización, la integración con el upstream
pasa por una rama aparte:

| Rama | Qué es |
|---|---|
| `main` | El producto FerryChat. |
| `sync/upstream` | La rama de sincronización: recibe `upstream/main`, se le reaplica el rebrand y desde ahí se mergea a `main`. Solo local hasta que decidas publicarla. |

```bash
pnpm sync:upstream                           # fetch + merge + rebrand + commit
git switch main && git merge sync/upstream   # main avanza limpio
git push origin main
```

`scripts/sync-upstream.mjs` se niega a correr con el árbol sucio, no abre editor
si hay conflictos (deja el merge en curso y explica los pasos) y termina con
`rebrand.mjs --check`. `--dry-run` imprime el plan sin tocar nada y
`--no-fetch` reutiliza lo que ya hay en local. Nunca hace push ni force.

La primera vez la rama nace del upstream, que no trae `scripts/rebrand.mjs`,
este script ni esta guía: el script los repone desde la rama del producto antes
de rebautizar. Lanzarlo desde una rama que tampoco los tenga aborta sin tocar
nada.

Si la rama aún no existe en local:

```bash
git branch --no-track sync/upstream upstream/main
```

`--no-track` importa: sin él, git deja la rama siguiendo a `upstream/main` y un
`git push` sin destino podría apuntar al repo del upstream.

> **No uses el botón «Sync fork» de GitHub.** Sincroniza `main` directamente con
> el upstream y se salta el rebrand y la rama de integración: dejaría el
> producto con marcas de Vocero mezcladas. El sync se hace con
> `pnpm sync:upstream`.

## Flujo tras un merge del upstream

Un merge del upstream nunca se hace sobre `main`:

```bash
pnpm sync:upstream                           # deja sync/upstream rebautizada
# revisa el resultado: git log, git diff main...sync/upstream
git switch main && git merge sync/upstream
pnpm typecheck && pnpm lint && pnpm test
git push origin main
```

Si hay conflictos, el script se detiene con el merge en curso y sin abrir
editor: resuélvelos, `git add`, `git commit` y vuelve a lanzar
`node scripts/sync-upstream.mjs --no-fetch` para reaplicar el rebrand y cerrar.

A mano, el mismo camino paso a paso:

```bash
git fetch upstream
git switch sync/upstream
git merge --no-edit upstream/main
node scripts/rebrand.mjs          # reaplica el mapeo
git add -A
git commit -m "chore(rebrand): aplicar FerryChat tras sync con upstream"
git switch main && git merge sync/upstream
```

El CI corre también en `sync/upstream`, con `pnpm rebrand:check` como un gate
más: si el merge dejó deriva de marca, se ve en la rama antes de tocar `main`.

En CI o local, `node scripts/rebrand.mjs --check` (o `pnpm rebrand:check`)
detecta deriva sin escribir: sale 1 si habría cambios y 0 si todo está limpio.
Una segunda ejecución real no debe cambiar nada.

## Nota

El script solo toca las rutas de producto (`src/`, `tests/`, `scripts/`,
`plugin/`, docs de producto, infraestructura y configuración). Nunca procesa
el histórico ni los binarios, y salta enteros los archivos que definen los
identificadores permitidos (`src/lib/brand.ts`, `src/lib/temas.ts`,
`scripts/rebrand.mjs`, `tests/unit/marca-sin-vocero.test.ts`, esta guía, etc.).
Por eso el histórico seguirá mostrando «Vocero» en búsquedas: es correcto.
