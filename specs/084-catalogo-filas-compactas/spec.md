# 084 — «Buscar en catálogo»: filas compactas en Tarjetas y Lista

**Feature Branch**: `feat/issue-7-flujo-pedido-bandeja`

**Created**: 2026-12-18

**Status**: Aprobada; implementada junto con este spec.

**Carril**: ligero (Principio VI). Sin migración, sin API nueva, sin cambio de
contrato y sin reglas de negocio nuevas (el tope por stock, el «Deshacer» y la
entrega de renglones con «Listo» son los de hoy). Todo vive tras `PEDIDOS=on`.
Continúa 081 (catálogo visual) y 082 (cajón de pedido); convive con la 083, que
cambia la vista **inicial** y su persistencia (no se toca aquí).

## Problema

En el diálogo «Buscar en catálogo» (`CatalogoPedido`, `catalogo-articulos.tsx`)
las tarjetas ocupan mucho (foto, nombre en dos líneas reservadas, stock, precio
y un stepper grande), la vista Lista repite un diseño distinto, el selector de
vista son dos botones sueltos, el texto «Máx. N» se repite bajo cada stepper y
«Gestionar inventario» queda suelto al final de la lista.

## Qué cambia

Solo presentación e interacción local.

1. Selector de vista: un par de íconos (▦ tarjetas, ≡ lista) dentro de una
   píldora; la activa con fondo suave de acento.
2. Título y subtítulo (SKU · unidad) pegados, sin hueco vertical.
3. Se quita el texto visible «Máx. N» bajo el stepper (el tope no cambia).
4. **Lista** = fila compacta como la Lista del cajón (082), **sin foto**:
   casilla, nombre, SKU · unidad debajo, chip ×N que abre el stepper compacto
   en la misma fila, precio a la derecha, todo en un solo contenedor con
   separadores. **Tarjetas** conserva la **foto** grande arriba y el borde de
   selección de 2 px de siempre, y suma casilla, chip ×N y la misma regla de
   nombre y precio (corrección del usuario: la foto se revierte en Tarjetas).
5. «Gestionar inventario» pasa al menú ⋮ del diálogo.

## Criterios de aceptación

Los selectores son orientativos; lo vinculante es el comportamiento y el
nombre accesible (en español).

### A. Selector de vista

- A1. Un grupo (`role="group"`, «Vista del catálogo») dentro de **una sola
  píldora** (borde, `p-0.5`) con dos botones de ícono: ▦ y ≡. Exactamente uno
  está `aria-pressed`; el activo lleva fondo suave de acento (`brand-tint`) y el
  inactivo solo hover.
- A2. Los nombres accesibles **no cambian**: «Ver en rejilla» (tarjetas) y «Ver
  en lista», con su tooltip. Área táctil ≥ 44 px (pseudo-elemento).

### B. Contenido común de Tarjetas y Lista

- B1. Ambas vistas muestran, por artículo: **casilla** (18 px visibles, 44
  táctiles), **nombre** (arriba), `SKU · unidad · Stock N` (debajo), **chip ×N**
  (solo si está en el pedido) y **precio**. La **Lista no lleva foto**; las
  **Tarjetas sí** (ver C).
- B2. **La casilla agrega o quita del pedido.** Su nombre accesible es
  «Agregar `<artículo>`» (constante) con `aria-pressed`: desmarcada → pulsarla
  agrega 1; marcada → pulsarla quita el artículo (con el «Deshacer» de hoy).
  Sin stock y fuera del pedido: casilla deshabilitada y, en lugar del chip, el
  texto «Sin stock».
- B3. Un artículo en el pedido se marca: en Lista con fondo suave de acento (sin
  franja ni borde lateral de acento); en Tarjetas con el borde de **2 px**
  `border-primary` y fondo `brand-tint`, como siempre.
- B4. En **Lista**, el chip «×N» es un botón con `aria-expanded` y nombre «Cambiar cantidad de
  `<artículo>`: N `<unidad>`(s)». Al activarlo, **en la misma fila/tarjeta**
  (debajo) abre el stepper compacto (el de 082), con el campo seleccionado y
  enfocado; activarlo de nuevo lo cierra y devuelve el foco al chip. Solo un
  editor abierto a la vez; quitar el artículo lo cierra. El stepper es
  `Cantidad de <artículo>` con `−`/`+` («Quitar uno»/«Agregar uno») y llega a 0
  para quitar. **No hay stepper grande** en el catálogo.
- B5. **Tope sin cambios**: el máximo del stepper sigue siendo
  `max(topeDeStock, 1)`; botón «+» deshabilitado en el tope. **No** se muestra
  «Máx. N» en el catálogo, ni bajo el stepper ni en «En el pedido»
  (`bandeja-pedido.tsx`); el stock visible en la fila basta.

### C. Tarjetas vs Lista

- C1. **Tarjetas**: rejilla de 2–3 columnas (`columnasRejilla`), una tarjeta
  redondeada (`rounded-[14px]`, borde de 2 px) por artículo con separación
  (`gap-2`). De arriba abajo: **foto** (`MiniaturaArticulo` `tamano="lg"`,
  `max-h-[120px]`, redondeada; con la cadena foto → ícono de categoría →
  monograma de la 081), fila de casilla + nombre + `SKU · unidad · Stock`, y
  fila de chip ×N + precio.
- C2. **Lista**: un solo contenedor redondeado con borde y **separadores de 1 px**
  entre filas (sin tarjetas individuales), una columna, **sin foto**.

### C2. Tarjetas: casilla en la esquina y stepper a todo el ancho

- C2a. En **Tarjetas** la casilla va en la **esquina superior derecha de la
  tarjeta, sobre la foto** (≈ 16 px del borde derecho y del superior), de 22 px
  visibles con **fondo sólido** (`bg-background`, borde y sombra leve) que
  contrasta con cualquier imagen y **área táctil ≥ 44 px**. Marcada, pasa a
  `primary`. Mismo nombre accesible («Agregar X», `aria-pressed`). En **Lista**
  la casilla sigue a la izquierda de la fila (18 px).
- C2b. **Tocar la tarjeta** (fuera de sus controles) o su casilla **agrega 1**.
  Mientras el artículo está en el pedido, en la tarjeta **no hay chip ×N**: el
  **stepper compacto ocupa todo el ancho** de la tarjeta (`className="w-full"`),
  con «−» a la izquierda, «+» a la derecha y el valor centrado (ancho = interior
  de la tarjeta, ± 2 px). Fuera del pedido, la tarjeta solo ofrece el estado de
  agregar (casilla y, si no hay stock, «Sin stock»).
- C2c. Quitar —con la casilla o con «−» hasta 0— devuelve la tarjeta al estado de
  agregar (con el «Deshacer» de siempre) y **el foco vuelve a la casilla** de esa
  tarjeta (no se pierde). Estando ya en el pedido, tocar el cuerpo de la tarjeta
  **no** quita. Sin stock: ni el toque ni la casilla agregan.
- C2d. El stepper compacto soporta `className="w-full"` (grupo a todo el ancho,
  campo flexible entre «−» y «+»); sin esa clase conserva su tamaño de siempre.
- C2e. La regla de nombre/precio/×N (E) sigue valiendo: el nombre una línea con
  «…», el precio nunca se corta y baja de línea si hace falta. La **Lista** (chip
  ×N que abre el stepper en la fila) no cambia.

### D. Título y subtítulo juntos

- D1. El nombre y la línea `SKU · unidad · Stock` van pegados (≤ 2 px entre
  líneas); sin la altura mínima reservada para dos líneas de nombre.

### E. Nombre, precio y ×N (regla aprobada)

- E0. La regla vale en ambas vistas (en Tarjetas el ancho es menor: el precio baja
  a su línea antes).
- E1. El **nombre** se corta con «…» en **una línea**; su texto completo está en
  `title` y forma parte del nombre accesible de la casilla y del chip.
- E2. El **precio** y el chip **×N nunca se cortan** (`shrink-0`, cifras
  tabulares, `whitespace-nowrap`). El **SKU** se corta (con «…») antes que el
  nombre.
- E3. Si no caben nombre legible (≥ 11 rem) + ×N + precio en una línea, **el
  precio baja a su propia línea** bajo el bloque de texto (alineado a la derecha)
  y la fila crece; el chip se queda arriba.
- E4. Probado con un precio grande (USD 78,450.00) y un nombre largo a 375 px y a
  1440 px: sin desborde horizontal del diálogo y sin cortar precio ni ×N.

### F. «Gestionar inventario» en el menú ⋮

- F1. El encabezado del diálogo ofrece el menú ⋮ (`MenuMasPanel`, «Más
  acciones») con el ítem «Gestionar inventario», enlace a `/inventory`.
- F2. Ya no hay enlace «Gestionar inventario» suelto al final de la lista. El
  enlace «Ir a Inventario» del estado de catálogo vacío se conserva (es la acción
  principal de ese vacío).
- F3. Teclado: el menú abre con Enter/Espacio, ↑/↓ mueven el foco y Esc lo cierra
  devolviendo el foco al botón (comportamiento ya existente de `MenuMasPanel`);
  Esc con el menú abierto **no** cierra el diálogo.

### G. Sin regresiones

- G1. Búsqueda, chips de categoría, avisos de cambio, «Actualizar inventario»,
  «Deshacer», la bandeja «En el pedido» y «Listo» funcionan como hoy.
- G2. Tokens de `globals.css` (claro y oscuro); sin hex sueltos.

## Decisiones

- **D1 — La casilla es «agregar/quitar».** El catálogo no tiene selección para
  quitar en lote como el cajón; la casilla del diseño aprobado hace de «Agregar»
  (conserva el nombre «Agregar X» que el E2E ya usa) y el chip ×N, de edición.
- **D2 — El stepper grande deja de usarse en el catálogo.** Sigue existiendo
  `Stepper` (y su pista «Máx. N», para quien la pida) porque otros lugares lo
  usan; aquí solo se emplea la variante compacta.
- **D3 — Foto solo en Tarjetas (corrección).** La primera versión quitó la foto
  de las dos vistas; el usuario pidió **restaurarla en Tarjetas** (con el borde de
  2 px) y mantener la **Lista compacta sin foto**, como la fila de Lista.

## Qué NO se hace

- No cambia el tope por stock, ni los avisos, ni la bandeja «En el pedido»
  (salvo ocultar su «Máx. N»).
- No se quita la foto de las Tarjetas (revertido).
- No cambia la vista inicial ni su persistencia (083).
- No hay API, BD ni reglas nuevas.

## Plan de self-test vivo (Principio IX)

Playwright contra la app aislada (BD propia, mocks): capturas del catálogo en
Tarjetas y Lista, claro y oscuro, 375 y 1440 px; con un artículo de precio
USD 78,450.00 y nombre largo (E4); casilla agrega/quita; chip abre stepper en la
fila; tope sin «Máx.»; menú ⋮ con «Gestionar inventario» que enlaza a
`/inventory`; E2E de cajones sigue en verde (`Agregar <nombre>` intacto).
