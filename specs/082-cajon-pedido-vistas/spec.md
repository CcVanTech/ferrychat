# 082 — Cajón de pedido: vistas Cómoda y Lista, selección y avisos

**Feature Branch**: `feat/issue-7-flujo-pedido-bandeja`

**Created**: 2026-12-17

**Status**: Implementada (2026-12-18). El diseño aprobado es la maqueta
«cajon-pedido-final» (HTML no versionado; **no se
modifica**: es la referencia de pixeles y de interacción). Este spec fija lo
observable; la maqueta manda en lo visual.

**Carril**: ligero (Principio VI). Sin migración, sin API nueva, sin cambio de
contrato y sin reglas de negocio nuevas. Todo vive tras `PEDIDOS=on`
(`src/server/orders/flag.ts`), igual que la 080/081.

## Problema

Los renglones del pedido en los dos cajones de la Bandeja
(`panel-pedidos-nuevo.tsx` —«Nuevo pedido»— y `panel-pedidos-detalle.tsx`
—pedido existente—) se pintan siempre como tarjetas altas con una miniatura.
Con 6+ artículos hay que desplazarse mucho, quitar uno obliga a pulsar su X
uno por uno, y los avisos de «el precio/stock cambió» aparecen sueltos arriba y
lejos de la lista que afectan. La maqueta aprobada resuelve las tres cosas.

## Qué cambia

Solo la presentación y la interacción local de los renglones; los datos, las
llamadas HTTP y las reglas de stock/estado son las de hoy.

1. **Dos vistas** de los renglones: **Cómoda** (con miniatura) y **Lista**
   (compacta, sin imágenes), con un toggle en el encabezado «Artículos».
2. **Selección múltiple** con casilla y barra fija «N seleccionados · Quitar».
3. **Deshacer** tras quitar.
4. **Avisos de cambios** (precio/stock) en el encabezado «Artículos» y en el
   pie, con una única acción «Actualizar».
5. **Solo lectura** intacta para pedidos no editables.

Las dos pantallas usan el **mismo** componente de renglones (un solo código,
dos sitios de uso), para que no diverjan.

## Criterios de aceptación

Los selectores son orientativos; lo vinculante es el comportamiento y el
nombre accesible (en español).

### A. Encabezado «Artículos» y toggle de vista

- A0. **Cabecera del detalle**: el chip de estado del pedido va en la misma
  fila que el folio pero en el **extremo derecho** (`ml-auto`), separado del
  folio y fuera de su `h3`. Es **el mismo chip de las listas de pedidos**
  (`Chip`: punto de color + etiqueta, sin icono; mismos tonos que
  `TONO_ESTADO` de `pedidos-ui`): no hay colores ni tratamiento propios de la
  cabecera. «Nuevo pedido» no lleva chip (aún no hay estado). El chip con
  icono de `ChipEstadoPedido` queda para las listas del panel y el cancelado.
- A0b. **Qué es fijo y qué se desplaza**: la cabecera (Volver + folio + chip)
  queda fija arriba; «Estado del pedido» (la pista) va **dentro** del cuerpo
  con scroll y se desplaza con el contenido. Entre «Estado del pedido» y
  «Artículos» **no hay divisor** (ni línea ni borde): solo espacio, y poco:
  de la pista al título ≈ 19 px (antes ≈ 39). El contenedor con scroll **no
  tiene relleno superior** (lo pone cada bloque), para que el `sticky top-0`
  se pegue justo bajo la cabecera fija sin hueco (medido: 0 px al desplazar;
  antes 16 px). Igual en «Nuevo pedido» (8 px en reposo, 0 px al desplazar).
- A1. «Artículos» es el **único bloque fijo** (`sticky`, top 0) dentro del
  cuerpo con scroll del cajón: al desplazar, sigue visible y contiene, de izquierda a
  derecha, el título, el chip de avisos (solo si hay), el toggle de vista y el
  botón «Agregar» (abre el buscador de catálogo que ya existe).
- A2. El toggle es un grupo (`role="group"`, nombre «Vista de la lista») con dos
  botones `aria-pressed`: «Vista cómoda (con imagen)» y «Vista lista
  (compacta, sin imagen)». Exactamente uno está presionado.
- A3. La preferencia se guarda **por navegador** en `localStorage` (patrón de
  `src/lib/pedidos-vista.ts` / `borradores.ts`: clave propia
  `ferrychat.pedidos.cajon-vista`, valores `comoda` | `lista`, sin valor o con
  uno roto → **Cómoda**; un fallo de almacenamiento nunca rompe la pantalla ni
  lanza). Es una preferencia **común** a «Nuevo pedido» y al detalle: cambiarla
  en uno se ve al abrir el otro. No viaja al servidor.
- A4. Con el pedido vacío (nuevo, sin renglones) el toggle sigue visible y el
  vacío se pinta en ambas vistas con el texto actual («Aún no hay artículos en
  el pedido.» / el enlace a Inventario si el catálogo está vacío).

### B. Vista Cómoda

- B1. Cada renglón es una tarjeta: miniatura 40 px (`MiniaturaArticulo`, con la
  cadena foto → ícono de categoría → monograma de la 081), nombre hasta 2
  líneas, `SKU · unidad`, casilla de selección arriba a la derecha de la
  tarjeta, y abajo el stepper `− N +` a la izquierda y los importes a la
  derecha.
- B2. Importes: total del renglón siempre; «`<precio> c/u`» **solo si la
  cantidad es > 1**. Si el renglón tiene un cambio de precio pendiente (ver F),
  el total lleva un punto ámbar con `role="img"` y nombre «Precio por
  actualizar».
- B3. En el tope de stock el botón «+» está deshabilitado y junto al stepper
  aparece «Máx. N».

> **Enmienda (issue #14, Fase 1.8) — posición de la casilla en tarjetas.** En
> toda tarjeta seleccionable (Cómoda, «Buscar en catálogo», Inventario y
> Envíos) la casilla va **arriba a la izquierda**, con un área real de
> ≥ 44 × 44 px en pantalla (también en tamaño «chico») y la casilla de 22 px nominales al centro, y es la primera en el orden de
> tabulación de la tarjeta. Donde hay imagen, se superpone a su esquina.
> Sustituye «arriba a la derecha» de B1. Solo cambia la posición (y el área
> táctil) en tarjetas: nombres accesibles, `aria-pressed`, comportamiento y
> las filas y tablas (C3, C9, E1) siguen igual.

### C. Vista Lista (compacta, sin imágenes) — diseño final

> Reemplaza al diseño anterior (casilla a la izquierda, chip «×N» y precio
> unitario en la fila). Lo describe `FilaListaPedido`
> (`src/components/inbox/fila-lista-pedido.tsx`); los textos salen de
> `src/lib/pedidos-fila-lista.ts`.

- C1. Los renglones forman **un solo contenedor** con borde y separadores de
  1 px entre filas, **sin miniaturas** (ni `<img>` ni petición de foto).
- C2. **Fila 1**: el título (máx. 2 líneas, nombre completo en `title`), el
  **total** del renglón en negrita (`precio × cantidad`; sin precio, «Sin
  precio»; el precio unitario solo vive en el `title` del total) y, a la
  derecha, la **casilla**. Mantiene el punto ámbar «Precio por actualizar».
  **Fila 2**: a la izquierda «`SKU` | ícono de la categoría» (SKU en mono; de la
  familia solo el **ícono**, con tooltip —ratón o foco— y texto accesible con
  el NOMBRE de la categoría; si el artículo no tiene categoría no se muestran
  ni el ícono ni el separador) y a la derecha la **cantidad como texto**
  («10 sacos») con el **lápiz** pegado.
- C3. **Columna derecha** pegada al padding derecho de 10 px (el mismo margen que
  el título a la izquierda): la casilla (fila 1, alineada con el total) y el
  lápiz (fila 2) comparten el mismo centro vertical. Dos áreas de 44×44 no caben en una fila
  de ≈ 58 px, así que cada una mide 44 px de ancho y ≈ 29 de alto y **no se
  solapan**. El título arranca con margen normal (sin hueco por la casilla).
- C4. Texto de cantidad: `N <unidad>` con «s» si N ≠ 1; desde 10 000 se abrevia
  («10 mil sacos», «1.2 M sacos») y el número exacto va en `title`. Nunca «×» ni
  precio unitario en la fila. Con el editor abierto el texto se oculta.
- C5. **Lápiz**: botón redondo con tooltip «Cambiar cantidad», `aria-expanded`,
  `aria-controls` y nombre «Cambiar cantidad de `<artículo>`: N `<unidad>`(s)».
  Al abrir el editor pasa a «✓». **Solo el lápiz** abre y cierra el editor;
  pulsar la fila fuera de sus controles **alterna la selección** (E2).
- C6. **Editor** (fila nueva bajo la fila 2, alto mínimo 48 px): a la izquierda
  «`USD x` c/u · Máx. N» en **una sola línea** (sin precio, solo «Máx. N»; si no
  cabe se corta el precio con «…», nunca «Máx. N» ni el stepper). «Máx. N» va
  en gris y, al tope, solo pasa a ámbar y negrita **sin cambiar ancho ni
  alto**. A la derecha, el `Stepper compacto` con su **ancho natural**
  (≈ 122 px, prop `llenar` apagada), pegado a la derecha. Al abrir, el foco pasa al
  campo con la cantidad seleccionada.
- C7. **Acordeón**: solo hay un editor abierto a la vez (abrir otro cierra el
  anterior). Cambiar de vista cierra el editor abierto.
- C8. **Marca de «cambio sin guardar»** (solo detalle de un borrador): si la
  cantidad de la fila difiere de la guardada en el servidor, aparece un punto
  de color primario fuera de flujo en el margen izquierdo (`title` «Cambio sin
  guardar») y el texto de cantidad pasa a color primario. Un artículo
  agregado y aún sin guardar cuenta como cambio (guardado = 0). En «Nuevo
  pedido» no hay dato guardado y no se muestra.
- C9. Ya **no existen** el chip «×N» ni el precio unitario en la fila del cajón.
  La Lista del diálogo «Buscar en catálogo» (`FilaCatalogo`) conserva su chip
  «×N», pero también lleva la casilla a la **derecha**, para que las dos
  Listas sean coherentes.
- C10. El chip de una fila no editable no existe (ver G).

### D. Cantidad (ambas vistas)

- D1. Misma regla de hoy: mínimo 1 desde el stepper (quitar es acción aparte),
  máximo = stock disponible del artículo (`topeDeStock`, y mínimo 1 si el
  stock es 0 en un renglón ya existente, como el detalle hoy), botones
  deshabilitados en los topes.
- D2. El campo numérico selecciona su contenido al enfocar; solo admite dígitos
  (máx. 4); **Enter** confirma y acota a [1, tope] y deja el foco en el campo;
  **Esc** restaura el valor previo y quita el foco; **↑/↓** suben/bajan 1; el
  valor inválido o vacío vuelve al anterior. Tras «−»/«+» el foco queda en el
  mismo botón (si no quedó deshabilitado; si lo quedó, en el campo).
- D3. Cada cambio aplica la misma ruta que hoy: en «Nuevo pedido» es estado
  local; en el detalle de un borrador, el `PATCH` actual del renglón con sus
  mismos errores (ver H).

> **Enmienda — edición local del borrador.** En un pedido en **borrador** del
> detalle, las ediciones (cantidades, quitar/deshacer, «Listo» del catálogo,
> tipo de entrega, dirección y nota) viven en estado local del cajón y **no
> viajan al servidor** hasta «Guardar cambios» (un solo `PATCH` con todo lo
> editado), «Confirmar pedido» o «Guardar y preparar» (que guardan primero y,
> solo si salió bien, ejecutan la acción). Esto reemplaza lo dicho en D3, F2,
> I2 e I4 sobre el `PATCH` por cambio y la reversión al valor persistido:
> si el servidor rechaza el guardado, se muestra el error y **se conservan los
> cambios locales**. Junto a «Guardar cambios» aparece «Cambios sin guardar».
> «Volver a la lista» con cambios pregunta «¿Salir sin guardar?» (Guardar
> ahora / Salir / Volver). Las ediciones se copian a `localStorage`
> (`ferrychat:pedido-borrador:{id}`, debounce 400 ms, vence a los 7 días,
> se borra al guardar, al descartar y al cerrar sesión); al reabrir el pedido
> una franja ofrece «Recuperar» o «Descartar» y avisa «El pedido cambió desde
> entonces» si `updatedAt` difiere (y recalcula los avisos de stock/precio).
> Lógica pura en `src/lib/borrador-pedido-local.ts`, probada en
> `tests/unit/borrador-pedido-local.test.ts`.

### E. Selección y «Quitar»

- E1. La casilla es un botón `aria-pressed` con nombre «Seleccionar
  `<artículo>`» / «Quitar selección de `<artículo>`». Es **cuadrada con
  esquinas redondeadas en todas las vistas** (`clasesCasilla`,
  `src/components/ui/casilla.tsx`): 18 px y radio 5 px en filas; 22 px, radio
  6 px y sin sombra en tarjetas; borde de 1.5 px; marcada = fondo primario
  con ✓ (`text-primary-foreground`). El radio va siempre en px: `rounded-md` vale
  14 px en este proyecto y la volvía un círculo. Las tablas de `/orders` y
  `/inventory` usan la misma casilla (`CasillaSeleccion`). Su **área táctil**
  es ≥ 44 px de ancho (pseudo-elemento); en la Lista del cajón la casilla va a
  la **derecha** (C3).
- E2. Tocar la tarjeta/fila **fuera de sus controles** (casilla, stepper, chip,
  editor, lápiz) también alterna la selección. Seleccionar no mueve el scroll ni el
  foco salvo el de la propia casilla pulsada.
- E3. Un renglón seleccionado se distingue por **fondo suave** (acento al 55 %
  sobre el fondo) y la casilla marcada con ✓. **Sin franja ni barra lateral de
  acento** y sin cambio de borde que mueva el diseño.
- E4. Con ≥ 1 seleccionado aparece, **fija sobre el pie** (fuera del scroll, en
  ambos cajones), la barra «**N** seleccionado(s)» + botón «Quitar». Con 0
  seleccionados no existe en el DOM.
- E5. «Quitar» elimina **todos** los seleccionados de una vez (en el detalle,
  si el pedido quedara sin renglones se rechaza como hoy: el servidor exige al
  menos uno; ver H3) y limpia la selección.
- E6. Se mantiene el botón de quitar individual **solo si ya existe hoy** en la
  vista donde se use; no es obligatorio en Lista (la casilla + «Quitar» lo
  cubren).

### F. Deshacer

- F1. Tras «Quitar» aparece el aviso con `role="status"`: «Quitado: `<nombre>`»
  (uno) o «Quitados: N artículos», con «Deshacer». Reutiliza `AvisoDeshacer`
  (mismo tiempo y comportamiento que hoy).
- F2. «Deshacer» devuelve los renglones **en su posición original** con su
  cantidad previa, y **no** restaura la selección. Si en el detalle ya se
  persistió el quitado, Deshacer lo vuelve a agregar por la misma ruta que
  usa hoy.
- F3. Hacer otro cambio de renglones o salir descarta el aviso sin restaurar.

### G. Mantener estado al alternar vista

- G1. Al alternar Cómoda ↔ Lista **se conservan**: cantidades, selección, la
  posición de scroll aproximada (no salta al inicio), los avisos y el aviso de
  Deshacer. Solo se cierra el editor de cantidad abierto (C4). El foco queda en
  el botón de vista pulsado.
- G2. El orden de los renglones es el mismo en ambas vistas.

### H. Avisos de cambios de catálogo/stock

Los avisos salen de la lógica actual (`avisosDeCambio`, `AvisoCambio` en
`src/lib/pedidos-catalogo.ts`); solo cambia **dónde y cómo** se muestran.

- H1. Con ≥ 1 aviso, el encabezado «Artículos» muestra un chip «⚠ N»
  (`aria-expanded`, nombre «N cambio(s) sin aplicar. Revisar»). Al activarlo se
  despliega bajo el encabezado un detalle con una línea por cambio (texto de
  hoy: precio «de A a B»; stock «Quedan N de X») y el botón
  «Actualizar (N)».
- H2. Con ≥ 1 aviso el **pie** del cajón muestra, encima del total, una franja
  ámbar `role="status"`: «N precio(s)/cambio(s) sin aplicar» + «Actualizar». (Cuenta
  todos los avisos; el texto usa «precio(s)» solo si todos son de precio.)
- H3. **Resultado consistente**: «Actualizar» (chip, detalle o pie) aplica
  **todos** los avisos pendientes por la ruta de hoy (`actualizar`/
  `actualizarAviso`: reemplaza lo mostrado por lo de hoy y ajusta cantidades al
  stock), recalcula el total y hace desaparecer **a la vez** chip, detalle,
  franja y puntos ámbar. Si la acción falla (red/422), ninguno de los cuatro
  desaparece y se muestra el error de hoy.
- H4. Los avisos se recalculan como hoy (al abrir el catálogo / al cargar);
  quitar un renglón descarta sus avisos. Los avisos individuales sueltos
  (`AvisosCatalogo`) **dejan de mostrarse arriba** en estos dos cajones; el
  componente sigue existiendo para su otro uso si lo hay (no borrar si lo usa
  otra pantalla).

### I. Errores de guardado y límites

- I1. Todos los mensajes de error actuales se **conservan** (mismo texto y
  mismo `role`): carga de catálogo, «No se pudo crear el borrador…»,
  `sandbox_violation`, `insufficient_stock` (con `textoStockInsuficiente`),
  `invalid_state`, «No se pudo cambiar el pedido…», error de dirección/nota
  junto a sus campos.
- I2. Un fallo al cambiar cantidad/quitar en el detalle **revierte** la UI al
  valor persistido (no deja un número que el servidor rechazó), mantiene
  selección y vista, y muestra el error con `role="alert"` o el `role="status"`
  que hoy use ese camino.
- I3. Límites: el stepper nunca supera el stock ni baja de 1; un renglón con
  stock 0 muestra «Máx. 1»/estado agotado como hoy y no permite subir. Quitar
  el último renglón de un pedido existente sigue deshabilitado/rechazado con la
  misma explicación de hoy; en «Nuevo pedido» sí se permite (queda vacío).
- I4. Mientras `ocupado`/`guardando` los controles de renglones están
  deshabilitados (casilla, lápiz, stepper, «Quitar», «Deshacer»), y «Crear
  borrador»/«Guardar» siguen deshabilitados como hoy.

### J. Pedidos no editables (solo lectura)

- J1. Cuando `permisos.articulos` es falso (confirmado, preparando, entregado,
  cancelado, o rol sin permiso) los renglones se pintan **de solo lectura**:
  sin casillas, sin lápiz de cantidad, sin stepper, sin «Agregar», sin barra de
  selección ni Deshacer, y sin avisos de catálogo. Se muestra el candado con el
  texto actual (`textoSoloLectura`).
- J2. El detalle de solo lectura **no lleva** el toggle Cómoda/Lista ni el
  encabezado «Artículos» fijo: es una presentación distinta y no se altera.
- J3. Se conserva la tabla de solo lectura de hoy (miniatura, SKU, cantidad e
  importe), sin rediseño. *Resuelve la contradicción previa entre J2 y J3 a
  favor de conservar la tabla.*

### K. Teclado y accesibilidad

- K1. Orden de tabulación por fila en Lista: casilla → (ícono de familia, si
  hay categoría) → lápiz → siguiente fila; en Cómoda, casilla → stepper. El
  editor abierto de Lista entra en el orden justo después de su lápiz.
- K2. Todos los controles tienen foco visible (anillo `ring` de los tokens) y
  nombre accesible con el nombre del artículo.
- K2b. **Sin anillo al clic.** Con ratón o toque no aparece anillo ni borde
  azul en el campo de cantidad (ni su píldora), en el contenedor del cajón ni
  en el encabezado con foco programático (`tabIndex=-1`, `outline-none`); tras
  Esc en el campo tampoco queda ninguno. Con **teclado** (Tab, flechas) el
  campo sí muestra un único anillo en la píldora (no uno doble). Origen del
  defecto: un `<input>` siempre cumple `:focus-visible`, así que el anillo
  propio del campo y el borde `focus-within` de su píldora se dibujaban al
  hacer clic; ahora el anillo depende de si la última entrada fue teclado.
- K3. Espacio/Enter activan casilla, lápiz, toggle, «Quitar», «Deshacer»,
  «Actualizar». Esc en el campo numérico restaura (D2); Esc no cierra el cajón
  por estar en un campo de cantidad.
- K4. Anuncios: el contador de selección, el aviso de Deshacer y la franja de
  avisos usan `role="status"` (un solo anuncio por cambio, sin repetir al
  re-renderizar). Sin animaciones obligatorias.
- K5. Contraste ≥ 4,5:1 del texto en ambos temas (cubierto por
  `tests/unit/contraste-temas.test.ts` si se agregan tokens; si no se agregan,
  basta usar los existentes).

### I2. «Gestionar inventario»

- I2a. «Gestionar inventario» ya **no** aparece suelto bajo la lista de
  renglones en «Nuevo pedido» ni en el detalle. Vive en el menú ⋮ del panel del
  contacto (Bandeja, con `PEDIDOS` activo), como enlace `menuitem` a
  `/inventory`, después de «Ver todos los pedidos». En la pantalla `/orders`
  (sin menú ⋮) no se ofrece: Inventario ya está en la navegación. El enlace
  «Ir a Inventario» del estado de catálogo vacío se conserva (es la acción
  principal de ese vacío).

### L. Tema y móvil

- L1. Solo se usan **tokens** de `globals.css` (`bg-background`, `bg-subtle`,
  `text-text-2`, `border-border`, `warning-*`, `danger-*`, `accent`/`brand`
  según existan); sin hex sueltos ni `text-white`. Los colores de la maqueta
  (`--accent-tint`, `--warning-tint`, …) se mapean al token equivalente más
  cercano; si no hay equivalente exacto gana el token, no el hex.
- L2. Claro y oscuro se ven correctos: fila seleccionada, chip de avisos,
  franja del pie, barra de selección y aviso de Deshacer legibles en ambos
  (`data-theme="dark"`).
- L3. Sin desborde horizontal a **360 px** de ancho de cajón ni a 420/460
  (viewport móvil 375 px incluido): nombre con elipsis (Lista) o 2 líneas
  (Cómoda), importes sin partirse (`whitespace-nowrap`).
- L4. En móvil, la barra de selección y la franja del pie respetan
  `safe-area-inset-bottom` y no tapan la última fila (el cuerpo con scroll deja
  espacio suficiente: la última fila es alcanzable).

## Decisiones

- **D1 — Un componente de renglones para los dos cajones.** Se extrae a un
  componente compartido en `src/components/inbox/` (nombre sugerido
  `renglones-pedido.tsx`) con el estado de selección, vista y editor, y la
  lógica pura que convenga (`src/lib/pedidos-renglones.ts`, probable con tests
  unitarios: alternar selección, quitar con índices y deshacer, clave de la
  preferencia). Los dos paneles solo le pasan renglones, catálogo, permisos y
  callbacks. Así «mismo coder, mismos cajones» no duplica.
- **D2 — El stepper compacto es una variante de `ui/stepper.tsx`** (píldora de
  32 px unificada con botón de 44 px de área táctil); la firma actual no
  cambia y los demás usos quedan igual.
- **D3 — La preferencia de vista es del navegador**, no del servidor ni de la
  organización: sin migración ni contrato.
- **D4 — Cómoda es el valor por defecto** (es lo que ya conocen).
- **D5 — La selección no persiste** entre aperturas del cajón ni al recargar.
- **D6 — Los avisos se agrupan, no se reducen**: cada cambio sigue visible en el
  detalle; el chip y la franja solo lo resumen.

## Puntos de integración (para quien implemente)

| Pieza | Archivo | Cambio |
|---|---|---|
| Renglones (nuevo, compartido) | `src/components/inbox/renglones-pedido.tsx`, `fila-lista-pedido.tsx` | Vistas, casilla, lápiz y texto de cantidad, barra, encabezado fijo, avisos |
| Lógica pura | `src/lib/pedidos-renglones.ts` | Preferencia de vista, quitar/deshacer por índices |
| Stepper | `src/components/ui/stepper.tsx` | Variante compacta, sin romper la firma |
| «Nuevo pedido» | `src/components/inbox/panel-pedidos-nuevo.tsx` | Sustituye `ListaRenglones` + `AvisosCatalogo` + resumen del encabezado |
| Menú ⋮ | `src/components/inbox/contact-panel.tsx` | Acción «Gestionar inventario» (`href=/inventory`) |
| Detalle | `src/components/inbox/panel-pedidos-detalle.tsx` | Sustituye la lista de tarjetas y `AvisosCatalogo`; barra de selección y franja de avisos sobre su pie |
| Avisos | `src/components/inbox/catalogo-articulos.tsx` | `AvisosCatalogo` queda; si nadie más lo usa, se retira |
| Bandeja | `src/components/inbox/bandeja-pedido.tsx` | **No cambia** (`ListaRenglones`/`RenglonBandeja` son de la bandeja plegable) |

## Qué NO se hace (y por qué)

- **No hay API, BD, migración ni reglas de negocio nuevas** (stock, estados,
  permisos, precios, totales): es presentación e interacción.
- **No se toca la maqueta** ni el otro prototipo
  (la maqueta «cajon-pedido-propuesta», HTML no versionado): son referencia sin seguimiento.
- **No se rediseña** la tabla de solo lectura del detalle, el catálogo («Buscar en catálogo»), el panel de la lista
  de pedidos, la bandeja plegable ni la pestaña de Inventario.
- **No hay selección entre pedidos ni acciones masivas** distintas de «Quitar».
- **No se persiste la selección ni la vista en el servidor.**
- **No hay animaciones obligatorias** ni gestos de deslizar.

## Constitution Check

| Principio | Resultado |
|---|---|
| I. Seguridad de datos | ✓ Sin datos nuevos ni secretos; solo cliente. |
| II. Soberanía | ✓ Sin dependencias nuevas (íconos de `lucide-react` ya presentes). |
| III. Multi-tenancy | ✓ N/A: las mismas llamadas con el mismo alcance de organización. |
| IV. Idempotencia | ✓ Sin integraciones nuevas; deshacer reutiliza las rutas actuales. |
| V. Calidad verificable | Gates: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`. |
| VI. Specs antes de código | ✓ Carril ligero: este spec (problema, criterios, no-hacer). |
| VII. Trazabilidad | ✓ Supuestos en D1–D6; `NEEDS CLARIFICATION`: ninguno abierto. |
| VIII. Foco vertical | ✓ Mejora la atención de pedidos de una conversación de WhatsApp. |
| IX. Verificación en vivo | Ver «Plan de self-test vivo». |
| UI con tokens / español / white-label | ✓ L1; sin «FerryChat» cableado. |

Si durante la implementación aparece la necesidad de tocar BD, un contrato o
una regla de stock/estado, **se sube de carril** (Principio VI) antes de seguir.

## Plan de self-test vivo (Principio IX)

Quien implementa conduce la UI real con Playwright (patrón de
`scripts/e2e-pedidos.mjs` y `tests/e2e/us-pedidos.md`; app con
`PEDIDOS=on`, mocks y `pnpm seed --cliente ferreteria --reset`), camino feliz e
infeliz, e itera hasta verde. Un segundo coder puede escribir el E2E aparte a
partir de los criterios A–L; la ejecución viva incluye, como mínimo:

1. **Nuevo pedido, Cómoda**: agregar 3 artículos desde el catálogo; stepper
   +/−, tope «Máx. N», Enter/Esc/↑/↓ (D2).
2. **Alternar a Lista**: cantidades y selección idénticas (G1), sin
   `<img>`/peticiones de foto (C1), fila ≈ 46 px a 360/420/460.
3. **Lápiz de cantidad**: abre un solo editor, foco al campo, Esc/segundo toque cierra y
   devuelve el foco (C3–C4).
4. **Selección**: casilla y toque en fila; fondo suave **sin** franja lateral
   (E3: sin `border-left` de acento); barra «N seleccionados · Quitar» fija
   sobre el pie, ausente con 0.
5. **Quitar + Deshacer**: uno y varios; posición original; selección vacía
   (E5, F1–F2).
6. **Avisos**: cambiar el precio y el stock de un artículo del borrador desde
   Inventario; reabrir catálogo → chip ⚠, detalle, franja del pie y punto
   ámbar; «Actualizar» limpia los cuatro a la vez y cuadra el total (H1–H3).
   Camino infeliz: forzar el fallo → no desaparece nada, error visible.
7. **Detalle de borrador**: cambiar cantidad persiste y sobrevive a recargar;
   un 409/422 revierte y muestra el error (I1–I2); quitar el último renglón
   rechazado con la explicación.
8. **Solo lectura**: pedido confirmado, preparando, entregado y cancelado →
   sin controles de edición, sin toggle de vista, candado y la tabla de
   siempre (J1–J3).
9. **Teclado**: recorrido solo con teclado de casilla → chip → stepper →
   «Quitar» (K1–K3), anillo de foco visible.
10. **Tema y móvil**: capturas claro/oscuro y viewport 375 px; sin desborde
    horizontal (`scrollWidth ≤ clientWidth`), última fila alcanzable con la
    barra y la franja presentes (L2–L4).
11. **Preferencia**: la vista elegida persiste al recargar y se comparte entre
    «Nuevo pedido» y el detalle; `localStorage` roto no rompe (A3).

Unitarias esperables en `tests/unit/`: lógica pura de `pedidos-renglones.ts`
(preferencia con valor roto, quitar/deshacer por índices, selección) y el
guardarraíl de tokens si se añaden clases. Los gates del CI deben quedar en
verde y las pruebas existentes de pedidos
(`pnpm test:pedidos:postgres --suite=all`, `pnpm e2e pedidos`) no deben
romperse.

## Fuera de esta fase / pendiente

- Vistas Cómoda/Lista para el detalle de solo lectura (hoy conserva la tabla, J3).
