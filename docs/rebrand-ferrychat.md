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

## Flujo tras un merge del upstream

```bash
git fetch upstream
git merge upstream/main
node scripts/rebrand.mjs          # reaplica el mapeo
pnpm typecheck && pnpm lint && pnpm test
git commit -m "chore(rebrand): aplicar FerryChat tras sync con upstream"
```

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
