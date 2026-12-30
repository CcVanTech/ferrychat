# 138 — Modelo de datos (`0060`)

## Tabla `pipeline_stage` (aditivo)

| Columna | Tipo | Notas |
|---|---|---|
| `color` | `text` nullable | Tono propio del tema: `neutral`, `brand`, `warning`, `success` o `danger`. `NULL` ⇒ se deriva el color por `kind` y `position` como antes de 138. Sin default ni backfill: las filas existentes quedan en `NULL`. |

Sin `CHECK` en base: la lista cerrada se valida con `esTonoEtapa` y con
`z.enum(CLAVES_TONO)` en el `PATCH`, para poder ampliar los tonos sin migración
(igual que otras listas de catálogo).

## Migración `0060_curious_viper`

- Generada por `drizzle-kit generate` desde `src/lib/db/schema.ts`:
  ```sql
  ALTER TABLE "pipeline_stage" ADD COLUMN "color" text;
  ```
- Archivos: `drizzle/0060_curious_viper.sql`, `drizzle/meta/0060_snapshot.json`
  y la entrada `idx: 60` en `drizzle/meta/_journal.json`.
- Reversión: quitar la columna o dejar la rama; no toca datos existentes ni
  otras tablas.

## Tipo en código

- `TonoEtapa = "neutral" | "brand" | "warning" | "success" | "danger"`
  (`src/lib/pipeline-colores.ts`).
- `pipeline_stage.color` se declara con `$type<TonoEtapa>()`; Drizzle lo tipa
  como `TonoEtapa | null` al leer.
- `StageDto.color?: TonoEtapa | null` viaja en el tablero (`board.ts`); el
  `GET /api/pipeline/stages` devuelve la fila cruda con la columna.

## Alcance por organización

La columna vive en una tabla que ya tiene `organization_id NOT NULL`, y toda
lectura/escritura del `PATCH` pasa por `scoped(schema.pipelineStage.organizationId,
session.organizationId, eq(...))`: una etapa de otra organización responde 404.
