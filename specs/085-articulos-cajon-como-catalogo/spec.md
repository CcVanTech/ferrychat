# 085 — Artículos del cajón de pedido con las piezas del catálogo

**Feature Branch**: `feat/issue-7-flujo-pedido-bandeja`

**Created**: 2026-12-18

**Status**: Aprobada; implementada junto con este spec.

**Carril**: ligero (Principio VI). Sin migración, sin API nueva, sin cambio de
contrato y sin reglas de negocio nuevas: cantidades, topes, selección, «Quitar»,
«Deshacer», avisos y «Actualizar» del cajón son los de la 082. Solo cambia la
presentación de los renglones y se **comparten componentes** con el catálogo
(084). Todo vive tras `PEDIDOS=on`.

## Problema

«Buscar en catálogo» (084) tiene tarjetas con foto y filas compactas, pero los
«Artículos» del cajón (082: «Nuevo pedido» y detalle de un borrador) dibujan lo
suyo: una vista «Cómoda» con miniatura chica y una Lista casi igual. Son dos
diseños para lo mismo y cada ajuste visual hay que hacerlo dos veces.

## Qué cambia

1. Los renglones del cajón usan las **mismas piezas** que el catálogo, extraídas a
   `src/components/inbox/catalogo-tarjeta.tsx`: `CasillaCatalogo`,
   `TarjetaCatalogo`, `FilaCatalogo`, `ChipCatalogo`, `MetaCatalogo` y
   `EditorCantidad`. Lo que difiere (agregar vs seleccionar, mínimo 0 vs 1, «Máx. N»,
   importes) entra **por props**, no por ramas duplicadas.
2. **Tarjetas** (la vista «Cómoda» del cajón): foto grande arriba, casilla en la
   esquina superior derecha sobre la foto, nombre, `SKU · unidad · Stock N`,
   stepper a la izquierda e importes a la derecha.
3. **Lista**: fila compacta idéntica a la del catálogo, con la casilla **a la
   izquierda** dentro de la fila.

## Criterios de aceptación

### A. Tarjetas del cajón

- A1. De arriba abajo: **foto** (`MiniaturaArticulo` `tamano="lg"`,
  `max-h-[120px]`, redondeada; foto → ícono de categoría → monograma), nombre
  y `SKU · unidad · Stock N` con ajuste en varias líneas, sin cortar el nombre.
  Debajo, **stepper compacto alineado a la izquierda**, sin ocupar todo el ancho,
  e importes a la derecha. Siempre hay stepper: todo renglón del cajón está en el pedido.
- A2. La **casilla** va en la **esquina superior derecha de la tarjeta, sobre la
  foto** (22 px, fondo sólido que contrasta, sombra leve, área táctil ≥ 44 px).
  Es la casilla de **selección** del cajón: nombre «Seleccionar X» /
  «Quitar selección de X» y `aria-pressed`, como en la 082.
- A3. **Tocar el cuerpo** de la tarjeta (fuera de casilla y stepper) alterna la
  selección, igual que hoy. Marcada, la tarjeta lleva **fondo suave de acento sin
  borde ni franja de acento** (082 E3); no usa el borde de 2 px del catálogo.
- A4. Importes: total del renglón siempre; «`<precio>` c/u» solo si la cantidad es
  > 1; punto ámbar con `role="img"` «Precio por actualizar» si hay un cambio de
  precio pendiente. El precio nunca se corta y baja de línea si no cabe.
- A5. «Máx. N» sigue visible **en el cajón** cuando la cantidad llega al tope (082
  B3); el catálogo no lo muestra.
- A6. El mínimo del stepper es 1 (quitar es con la selección y «Quitar»), el
  máximo es el stock (`max`), y los botones se deshabilitan en los topes. Foco y
  teclado (Enter, Esc, ↑/↓) como en la 082.

### B. Lista del cajón

- B1. Fila compacta **sin foto**: casilla, nombre y `SKU · unidad · Stock N`,
  chip «×N» que abre el stepper compacto en la misma fila, e importes a la
  derecha; un solo contenedor con separadores de 1 px.
- B2. La casilla está **a la izquierda dentro de la fila**, con el mismo tamaño
  (18 px) y área táctil (44 px) que en la Lista del catálogo: es el mismo componente
  (`FilaCatalogo` → `CasillaCatalogo`).
- B3. Chip «×N» como en la 082 (C3–C4): `aria-expanded`, un solo editor abierto,
  el foco pasa al campo, segundo toque lo cierra; en el editor, «Máx. N» a la
  izquierda del stepper cuando aplica.
- B4. Regla de nombre y precio: nombre una línea con «…», SKU se corta antes,
  chip ×N e importes nunca; si no cabe un nombre legible, los importes bajan a su
  propia línea.

### C. Reutilización

- C1. El catálogo (`catalogo-articulos.tsx`) y el cajón (`renglones-pedido.tsx`)
  importan las piezas de `catalogo-tarjeta.tsx`; **no hay copias** de la casilla,
  la tarjeta, la fila ni el chip. Cada uno tiene solo un adaptador pequeño
  (`ArticuloDelCatalogo`, `RenglonDelCajon`) que arma las props.
- C2. El comportamiento del catálogo **no cambia** (casilla agrega/quita, tocar la
  tarjeta agrega, mínimo 0, borde de 2 px, «Sin stock»).
- C3. Sin cambios en `panel-pedidos-detalle.tsx` y `panel-pedidos-nuevo.tsx`
  salvo pasar `stock` a cada renglón para mostrar «Stock N».

### D. Lo que no cambia (082)

- D1. Encabezado «Artículos» fijo, toggle «Vista cómoda (con imagen)» / «Vista
  lista (compacta, sin imagen)», botón «Agregar» y orden de los renglones.
- D2. La selección se mantiene al cambiar de vista; «Quitar» y «Deshacer»
  conservan sus reglas y restauran posición y cantidad. La tabla de solo lectura
  no muestra los controles de edición.
- D3. Los avisos (chip, detalle y franja) y «Actualizar» mantienen el
  comportamiento local del borrador: aplicar cambios no guarda el pedido.

## Decisiones

- **D1 — Se conserva el estilo de selección de la 082** (fondo suave, sin borde de
  acento) en las tarjetas del cajón, para no romper 082 E3; el catálogo conserva
  el borde de 2 px (`estiloMarcada`).
- **D2 — «Cómoda» pasa a ser las tarjetas del catálogo.** El nombre accesible del
  toggle no cambia.
- **D3 — «Stock N»** aparece en el cajón porque ahora la meta es la del catálogo;
  si el stock no se conoce, solo `SKU · unidad`.

## Qué NO se hace

- Sin cambios de API, BD ni reglas (stock, estados, permisos, totales).
- No se toca la tabla de solo lectura ni la bandeja plegable (`bandeja-pedido.tsx`).

## Plan de self-test vivo (Principio IX)

Playwright contra la app aislada (BD propia, mocks): Tarjetas del catálogo y
del cajón, y Lista del cajón, claro y oscuro, 375 y 1440 px; en Tarjetas, nombre
largo completo sin desborde y stepper a la izquierda. Selección (casilla y toque),
quitar y deshacer, avisos y «Actualizar», casilla de la Lista a la izquierda;
`node scripts/run-e2e.mjs pedidos --solo-cajones`
(24 comprobaciones).
