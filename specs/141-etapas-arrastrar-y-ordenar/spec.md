# 141 — Etapas: arrastrar para reordenar y filas alineadas

**Carril ligero.** En «Gestionar etapas» del Pipeline se reordena arrastrando
el asa de cada fila (o con teclado), sin flechas «Subir/Bajar».

- Cada fila tiene siempre la misma estructura: asa de arrastre (`GripVertical`),
  selector de color a la izquierda del nombre, campo del nombre `flex-1` y un
  carril derecho de ancho fijo con la papelera (etapas abiertas) o la píldora
  `ganado`/`perdido` (etapas ancla). Los inputs quedan del mismo ancho y las
  píldoras alineadas; a 375 px no desborda.
- El asa es un botón (`aria-label="Reordenar <etapa>"`, `cursor-grab`,
  `touch-none`, mínimo 32 px y 44 px en móvil, hover con token). Arrastrar
  mueve la fila con `@dnd-kit` (`PointerSensor` con distancia 5 px y
  `KeyboardSensor` con `sortableKeyboardCoordinates`): la fila origen queda
  como hueco discontinuo (`border-dashed`, fondo `bg-subtle`, contenido
  invisible) mientras las demás se deslizan; un `DragOverlay` flota con
  `shadow-pop` y `pointer-events-none`.
- Teclado: Espacio/Enter levanta, ↑/↓ mueve, Espacio/Enter suelta y Escape
  cancela el arrastre sin cerrar el diálogo. El `DndContext` anuncia en
  español («Se levantó…», «Se movió a la posición N de M», «Se soltó…»).
- Al soltar se actualiza el orden de forma optimista y se persiste con
  `PATCH /api/pipeline/stages/:id` (posiciones 0..n-1, solo las que cambian;
  la tabla no tiene índice único sobre posición, así que los PATCH van en
  paralelo). Se invalida `cacheEtapas` y se llama a `onChanged()`; si algún
  PATCH falla se revierte el orden y se muestra el error.
- Renombrar al perder el foco, agregar, eliminar con reasignación y el estado
  de guardado/error del color siguen igual. Sin colores literales ni
  opacidades sobre variables de tema.

**Cálculo:** `src/lib/etapas-orden.ts` concentra `reordenarPorArrastre`,
`ordenarEtapas`, `ordenarEtapasPor` y `cambiosDePosicion`.

**Puerta constitucional:** sin migraciones, sin cambios en `/api/bot/*` ni en
la forma de las respuestas; el PATCH de posición ya existía.

**Verificación:** `tests/unit/etapas-orden.test.ts` y
[guion en vivo](../../tests/e2e/us2-pipeline.md) (paso de gestión de etapas).
