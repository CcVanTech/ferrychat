# 138 — Tareas

- [x] Añadir `color` nullable a `pipeline_stage` con `$type<TonoEtapa>()` y
      generar la migración aditiva Drizzle (`0060_curious_viper.sql`); revisar
      SQL, snapshot y journal.
- [x] Ampliar `src/lib/pipeline-colores.ts` con `CLAVES_TONO`, `TONOS_ETAPA`
      (etiquetas en español), `esTonoEtapa`, `nombreDeTono` y `tonoDeEtapa`
      con color explícito válido ganando sobre la derivación.
- [x] Añadir `color` a `StageDto` y a `etapasDto` del tablero.
- [x] Aceptar `color` (tono válido, `null` o omitido) en
      `PATCH /api/pipeline/stages/:id` con Zod, conservando permisos, 404,
      constancia y respuesta `{ stage }`.
- [x] Crear `SelectorColorEtapa` (punto con paleta accesible) e integrarlo en
      `StageManager` con guardado, error, estado ocupado y barra de color en la
      fila usando solo tokens del tema.
- [x] Actualizar `tests/unit/pipeline-colores.test.ts` y escribir la prueba
      Postgres `tests/unit/color-etapa-postgres.test.ts`.
- [ ] Correr la prueba Postgres de color de etapa contra un servidor local
      (`POSTGRES_PRUEBAS_URL=… pnpm vitest run color-etapa-postgres`); en esta
      sesión no había `POSTGRES_PRUEBAS_URL` disponible, la prueba queda
      escrita y omitida por `skipIf`.
- [x] Verificar typecheck y pruebas unitarias de lo tocado; anotar pendientes
      de integración (`TONO_STRIP` con `neutral` en `pipeline-client.tsx`,
      entrada de `specs/README.md`).
