# 089 — Pipeline: filtros, totales, «Nuevo trato» y colores (T5)

**Tipo:** ligero · **Estado:** implementado · **Migración:** ninguna (usa `contact.origin` de 086)

El tablero del Pipeline deja de ser solo un kanban: se filtra por prioridad y por
origen del cliente, resume el dinero de cada columna, deja crear un trato sin salir
del tablero y da a cada columna su color. No toca el modelo de datos ni ningún
contrato público (la API interna `/api/pipeline/*` la consume solo la UI).

## Qué se hace

- **Filtros** por prioridad (Alta/Media/Baja/Sin prioridad) y por origen
  (`contact.origin`: WhatsApp, Instagram, Facebook, TikTok, Otro y «Sin origen»),
  con chips activos y «Limpiar». Se aplican SOLO a la vista, en el cliente, sobre
  los leads que ya trae `GET /api/pipeline/board` (que ahora incluye `origin`).
- **Totales por columna**: la suma de los montos sumables (moneda del negocio) y la
  cantidad de tratos visibles, respetando los filtros — el total y el conteo salen
  de los leads ya filtrados, no del tablero completo.
- **«Nuevo trato»**: botón + `DialogoModal` (foco inicial en el buscador, Escape
  cierra y devuelve el foco al botón). Busca un contacto existente, elige la etapa
  inicial (solo abiertas) y un monto opcional. Crea por `POST /api/pipeline/leads`,
  que reutiliza `createLeadForContact` (la puerta de la bitácora). Datos inválidos
  → error dentro del diálogo y no se crea nada.
- **Color por columna** derivado del tipo de etapa y su posición, sin columna nueva:
  ganada = verde, perdida = rojo, abiertas alternan el acento del negocio y el ámbar
  por posición. Puro en `src/lib/pipeline-colores.ts`, traducido a tokens de tema.

## Decisiones

- **Reutilizar `createLeadForContact`**, no duplicarlo: es la única forma de que un
  lead nazca (posición, `onConflictDoNothing` sobre `lead_contact_uq` y el evento de
  nacimiento). El nuevo `crearTrato` añade la comprobación que aquella, por servir
  al webhook, no hace: que contacto y etapa sean de ESTA organización.
- **Filtros en el cliente**: el tablero ya envía todos los leads y filtra/suma en el
  cliente; añadir `?priority=…&origin=…` al servidor duplicaría lógica sin beneficio.
  `cumpleFiltros` vive en `src/lib/pipeline-filtros.ts` (puro, testeable).
- **Un trato por contacto**: un contacto que ya tiene trato sale deshabilitado en el
  buscador; el servidor lo respalda con 409 `lead_exists`.
- **Etapa inicial solo abierta**: un trato no puede nacer perdido (el CHECK de la
  bitácora exige motivo en `lost`) ni ganado (no tiene sentido). El selector
  ofrece solo etapas abiertas **y el servidor lo valida de nuevo** (`crearTrato`
  rechaza `won`/`lost` con `stage_not_open` → 422 `invalid_stage`) ANTES de
  escribir nada: sin validar en el servidor, una etapa perdida daría 500 y dejaría
  un trato huérfano sin evento de bitácora.
- **Alta + monto atómicos**: el monto viaja en el MISMO `INSERT` que el alta
  (`createLeadForContact` lo admite con un parámetro opcional aditivo), no en un
  `UPDATE` posterior. Un fallo a mitad no deja un trato sin monto (con reintento en
  409); revienta entero sin dejar trato ni evento.
- **Sin migración**: `contact.origin` ya existe (086). No se agregan columnas.
- Fuera de alcance: filtros «pago» y «Con saldo» (dependen de `order_payment`, que
  llena T2), códigos de descuento y Resultados nuevos.

## Rutas y archivos

| Ruta | Qué |
|---|---|
| `src/lib/pipeline-filtros.ts` | catálogo de origen + `FiltrosPipeline` + `cumpleFiltros` (puro) |
| `src/lib/pipeline-colores.ts` | `tonoDeEtapa(kind, position)` (puro) |
| `src/server/leads/crear-trato.ts` | `crearTrato`: aislamiento + creación por la puerta + monto |
| `src/server/http/pipeline-leads.ts` + `src/app/api/pipeline/leads/route.ts` | `POST /api/pipeline/leads` (201 / 404 / 409 / 422) |
| `src/app/api/pipeline/board/route.ts` | añade `origin` al contacto de cada tarjeta |
| `src/components/pipeline/filtros-pipeline.tsx` | barra de chips + «Limpiar» |
| `src/components/pipeline/nuevo-trato-dialog.tsx` | el diálogo |
| `src/components/pipeline/pipeline-client.tsx` | integra filtros, «Nuevo trato», color y totales filtrados |

## Pruebas

- `tests/unit/pipeline-filtros.test.ts`: combinación de dimensiones (Y) y de chips
  (O), «Sin prioridad»/«Sin origen» (NULL), `hayFiltros`.
- `tests/unit/pipeline-colores.test.ts`: ganada/perdida fijas, abiertas alternan por
  posición, desenlaces no repiten tonos de abiertas.
- `scripts/test-pipeline-postgres.mjs`: aislamiento por organización, contacto/etapa
  de otro negocio no crean trato, un trato por contacto, nacimiento en la bitácora,
  monto opcional sin tocar `stage_id`, etapas ganada/perdida rechazadas sin dejar
  fila huérfana, y atomicidad de alta + monto (un fallo en el INSERT no deja trato;
  el reintento funciona).
- `tests/e2e/us-pipeline-filtros-nuevo-trato.md` + `scripts/e2e-pipeline-filtros.mjs`
  (incluye etapas ganada/perdida → 422).

## Sugerencia para T0.1

Ninguna.

## Pendientes conocidos

- H4 — la demo no siembra `contact.origin`; con ella el filtro por origen solo demuestra «Sin origen» (fuera de T5 si hay tarea de seed).
- H5 — el buscador del diálogo recorta a 30 resultados sin aviso de «hay más» (el servidor limita a 200).
- H6 — los totales viven dentro de `totalesDeEtapa` (componente) y no se prueban con filtros; extraer a `lib/` y probarlo.
- H7 — el documento de autoevaluación en `docs/evaluacion/revision-tanda-1/t5.md` se versiona en la rama; confirmar si se quiere.
