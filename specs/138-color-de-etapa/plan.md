# 138 — Plan

## Puerta constitucional previa

Dato org-first (`pipeline_stage.organization_id` ya presente), consultas con
`scoped()`, sin integraciones ni secretos nuevos. Migración aditiva propia:
solo añade una columna nullable; las instalaciones viejas arrancan sin pasos
manuales y las etapas existentes quedan con `color = NULL` (derivación de
siempre). No cambia ningún contrato público: `/api/pipeline/stages` es API
interna y solo suma la llave `color` en la respuesta y el `StageDto`; el
`PATCH` acepta una llave opcional nueva sin quitar ni renombrar las actuales.

## Diseño

- **Esquema y migración:** añadir `color text` nullable a `pipeline_stage` en
  `src/lib/db/schema.ts` con `$type<TonoEtapa>()` (import de tipo desde
  `src/lib/pipeline-colores.ts`; no hay ciclo de runtime porque el módulo de
  colores solo importa tipos). Sin CHECK en base: la lista cerrada se valida
  en Zod y en el helper `esTonoEtapa`, igual que otras listas ampliables.
  Generar con `pnpm db:generate`: `drizzle/0062_color_etapa.sql`
  (`ALTER TABLE "pipeline_stage" ADD COLUMN "color" text;`), snapshot
  `drizzle/meta/0062_snapshot.json` y entrada nueva en
  `drizzle/meta/_journal.json`. No se editan migraciones viejas ni se escribe
  backfill (el default `NULL` ya es el comportamiento correcto).
- **Tipos y lógica pura (`src/lib/pipeline-colores.ts`):** definir
  `CLAVES_TONO` (`neutral|brand|warning|success|danger`), `TonoEtapa` derivado
  de esa tupla, `TONOS_ETAPA` con los nombres en español (`Neutro`, `Azul`,
  `Ámbar`, `Verde`, `Rojo`), `esTonoEtapa` y `nombreDeTono`. `tonoDeEtapa`
  acepta `Pick<StageDto, "kind" | "color">`: si `color` es un tono válido lo
  devuelve; si es `null`, ausente o desconocido, deriva como antes (won ⇒
  success, lost ⇒ danger, abiertas ⇒ ciclo brand/warning por posición).
- **DTO y tablero:** `StageDto` gana `color?: TonoEtapa | null`. `etapasDto`
  en `src/server/pipeline/board.ts` incluye `color: s.color ?? null`. El `GET`
  de etapas ya devuelve las filas crudas con la columna.
- **API (`src/server/http/pipeline-stage.ts`):** `patchSchema` añade
  `color: z.enum(CLAVES_TONO).nullable().optional()`. El `update` solo toca
  `color` cuando `body.data.color !== undefined`, así omitir lo conserva y
  `null` lo borra. Se mantienen `scoped()`, transacción, constancia
  `etapa.editada`, 404 y respuestas `{ stage }`. `pipeline-stages.ts` (`POST`)
  no cambia.
- **UI (`src/components/pipeline/selector-color-etapa.tsx` y
  `stage-manager.tsx`):** componente cliente `SelectorColorEtapa` con botón
  circular (~28 px; 44 px táctil en móvil) que pinta el punto con el token del
  tono; abre un `role="menu"` anclado con cinco `menuitemradio` (muestra +
  nombre, ✓ en la activa), navegación con flechas/Inicio/Fin, Escape cierra y
  devuelve el foco, clic fuera cierra. `StageManager` lo inserta en cada fila,
  envía `PATCH { color }`, invalida `cacheEtapas`, llama `onChanged()`, muestra
  el error del servidor si falla y deshabilita el selector mientras guarda. El
  color de la etapa se muestra en el botón selector (sin barra lateral en la
  fila) y en el tablero; los puntos usan `bg-text-3/bg-brand/bg-warning/bg-success/
  bg-danger`; nada de hex ni opacidades Tailwind sobre variables.
- **Pruebas:** unitarias de `pipeline-colores` (color explícito gana, `neutral`
  admitido, sin color deriva como hoy, valores inválidos se ignoran) y prueba
  Postgres aislada `color-etapa-postgres.test.ts` del handler `PATCH`
  (guardar, neutral, `null`, omitido conserva, 422 sin escribir, aislamiento
  por organización) con `aux-bd-efimera.ts`, omitida si no hay
  `POSTGRES_PRUEBAS_URL`.
- **Verificación:** `pnpm typecheck` y pruebas de lo tocado mientras se
  programa; al cerrar, typecheck, lint y suite completa según `AGENTS.md`.
  Esta rama no corre build ni suite completa si así se pide en el encargo;
  la prueba Postgres queda pendiente si no hay servidor local disponible.
  `pipeline-client.tsx` (en manos de otro cambio) debe añadir `neutral` a su
  `TONO_STRIP` al integrar.
