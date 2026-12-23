# E2E — Envíos y etiquetas (092)

Arnés: [`scripts/e2e-envios.mjs`](../../scripts/e2e-envios.mjs). Spec: [092 — Envíos y etiquetas](../../specs/092-envios-y-etiquetas/spec.md).

Precondición: app viva (`pnpm dev`, no `next start`: los mocks se desactivan en producción) con `PEDIDOS=on`, `WA_MOCK_ENABLED=true`, `META_GRAPH_BASE_URL` apuntando al wa-mock de la propia app y `DATABASE_URL` en el entorno (el arnés deja un pedido sin dirección con un `UPDATE`). Playwright con Chromium.
Con `pdftotext` (Poppler) disponible también se verifica el texto extraído del PDF, además del DOM de impresión y el paginado.

```bash
pnpm e2e envios                      # BASE_URL / APP_BASE_URL, E2E_EMAIL, E2E_PASSWORD
CAPTURAS_T3=<carpeta> pnpm e2e envios # además guarda PDF de las etiquetas
node --env-file=.env scripts/capturas-envios.mjs   # capturas claro/oscuro 1440/390 (usa CAPTURAS_T3)
```

Crea datos con un sufijo por corrida; ejecútalo solo sobre una instancia desechable. La primera vez, la ingesta del mock en `pnpm dev` puede tardar ~10 s por contacto (compilación): el arnés espera hasta 30 s.

## E1 — Pestañas y menú
- Pedidos tiene las pestañas «Pedidos» y «Envíos»; →/← las recorren con el foco. El menú lateral no trae «Envíos».

## E2 — Envíos
- Aparecen los pedidos a domicilio Confirmado/Preparando, agrupados («Mañana», «Sin fecha» al final). Un retiro y un borrador no aparecen. Ninguna fila dice «cobrar».
- Tarjeta (B3, maqueta «envios-pedidos-ajustes-antes-despues.html», «Después»): fila superior con nombre (trunca), Saldo con cifras tabulares (≥ 12 px hasta la casilla) y casilla de 18 px con área táctil de 44 px; chips «Pedido / Cobro / Envío» con icono y texto que envuelven sin cortarse; dirección de 2 líneas (sin dirección, «Falta la dirección» en ámbar con el mismo espacio) y, a su derecha, solo el botón «⋯» de 44 × 44 (C2): tooltip «Acciones», `aria-label` «Acciones de PED-…, nombre», `aria-haspopup=menu`, `aria-expanded`. Ya no hay columna de 124 px. Ningún `title` nativo en la tarjeta. **Todas las tarjetas miden lo mismo** (rejilla `repeat(auto-fill, minmax(min(100%,320px),1fr))` por día): anchos medidos 344/420/465/355/358/328 px a 1920/1440/1100/768/390/360 de ventana, misma altura por fila y sin desborde horizontal.
- Clic en el cuerpo de la tarjeta (cualquier parte que no sea un control) alterna la selección, igual que la casilla; el clic en la casilla cuenta una sola vez; solo «Acciones ›» tiene su acción y abrir su menú no cambia la selección. La tarjeta no es un botón.
- Menú «⋯» (`role=menu`, en un portal; se abre hacia arriba en la última tarjeta y no se corta): «Ver detalle», «Marcar En camino» (o «Volver a Pendiente»), «Llamar» (`tel:`) y «WhatsApp» (`wa.me`); sin teléfono, «Sin teléfono». Abierto con ratón: el foco entra al primer ítem sin `:focus-visible` ni anillo; el foco sigue al puntero y solo hay un ítem resaltado. Abierto con teclado (Enter o ↓): anillo fino en el ítem enfocado; ↑↓ con vuelta, Inicio y Fin; con teclado y luego el puntero sobre otro ítem, sigue habiendo un solo resaltado. Escape cierra y devuelve el foco al «⋯»; un clic fuera cierra. «Ver detalle» abre el pedido y el foco vuelve al «⋯» al cerrarlo. «Marcar En camino» cambia solo el envío (el pedido sigue «confirmado») y no toca la selección.
- Hover: la tarjeta suma sombra (`hover:shadow-sm`, el mismo efecto que las tarjetas de Pedidos); sin hover no hay sombra. Una tarjeta elegida conserva su borde primario bajo el cursor.
- Cabecera: sin el subtítulo «Pedidos a domicilio por día de despacho.»; la barra de herramientas abre la pestaña.
- Selección estilo correo. La casilla de CADA tarjeta se ve siempre (con 0 seleccionadas; área táctil de 44 px) y ya no existe la fila fija «Seleccionar todos». Con ≥ 1 seleccionada aparece la **barra de lote** (`role="toolbar"`, «Acciones de la selección»; con 0 es un grupo vacío que RESERVA su altura —≥ 56 px, `visibility` y no `display`— para que las tarjetas no se muevan: la primera tarjeta mide el mismo `top` antes y después, ±0,5 px, a 1440 y a 390). La barra lleva: casilla maestra («Seleccionar o quitar todos los visibles»; `indeterminate` si hay parte, marcada si están todos; pulsarla con parcial selecciona todos los visibles, marcada quita), recuento «N seleccionados» (`role=status`, `aria-live=polite`; «1 seleccionado»; texto único), «Seleccionar todos» (o «Seleccionar los M» con filtros; se oculta con todo marcado; en móvil se acorta a «Todos»), «Imprimir (N)» (píldora primaria de 44 px con contador) y «Más acciones» (contorno, 44 px), 12 px entre sí, y «Cancelar». Escape cancela la selección con el foco en la lista o en la barra (con «Más acciones» abierto, el primer Escape solo lo cierra). Transición de 200 ms (ninguna con `prefers-reduced-motion`). Al quedarse sin selección se cierra «Más acciones», la barra se vacía y el foco, si estaba en ella, pasa a la primera casilla de la lista (en la tabla, la maestra del encabezado). La barra está fuera del desplazamiento de la lista: no tapa contenido. Es el componente `BarraDeLote` (src/components/lista), pensado para reutilizarlo en Pedidos e Inventario.
- Buscador: «Buscar por folio, cliente o dirección», «N de M» y «Con saldo» (chip con `aria-pressed`), filtrando en el cliente sobre lo cargado (sin endpoints nuevos); «Limpiar filtros» solo con filtros activos; lo que el filtro oculta sale de la selección. Regla de 1100 px de contenido (container query): en una fila el buscador crece sin tope (flex 1 1 0, mín. 240 px; medido 1602 px de buscador en 1760 de barra, hueco de 10 px); por debajo, buscador a todo el ancho y «Con saldo» + «N de M» en una segunda línea. No hay filtros de estado ni de día.
- Conmutador de vista (mismo componente `ConmutadorVista` que Pedidos, Inventario y Movimientos): píldora de 38 px solo con iconos, grupo `role=radiogroup` con dos `role=radio` (`aria-checked`), `aria-label` y tooltip por botón, área táctil de 44 px; la activa lleva círculo con el tinte de marca e icono de marca, la inactiva icono gris oscuro. ←/→ mueven y activan; Tab entra una vez. La vista se recuerda (`ferrychat.envios.vista`). La Tabla trae `th scope=col` (casilla maestra de 44 px con «Seleccionar todos» y estado parcial, Pedido, Cliente, Saldo, Estados, Dirección, Día de despacho, Acciones), una fila por envío, selección compartida con las tarjetas (la misma barra de lote encima, sin otra «Seleccionar todos» fuera de ella; a < 760 px la maestra del encabezado no se ve ni recibe foco y queda la de la barra), clic en el cuerpo de la fila = elegir y el mismo menú «⋯»; por debajo de 760 px de contenido cada fila es una tarjeta compacta sin desborde.
- «Marcar En camino» / «Volver a Pendiente» desde «Más acciones»: el estado del pedido sigue «confirmado».
- Cambiar el día de despacho en bloque mueve el pedido de grupo; no cambia los demás ni el estado. La tarjeta ya no repite el pie «Despacho»: el día lo da el encabezado del grupo.
- En bloque: elegir dos, «Marcar En camino» y «Volver a Pendiente»; el contador y los avisos dicen «2 pedidos».
- A 390 × 844, 360 × 800 y 320 × 800, con «Más acciones» abierto, la barra no invade la lista; Tab y Mayús+Tab recorren las casillas y el «Acciones ›» de cada tarjeta sin que la barra cubra el foco; los chips no se cortan y «Acciones ›» no se parte.
- Entregado sale de Envíos y la API rechaza cambiarlo (`409`).

## E3 — Etiqueta individual
- En el detalle (pestaña Entrega) «Imprimir etiqueta» abre la vista previa con destinatario, teléfono, dirección, folio y fecha de entrega; «Volver» lleva por defecto a Pedidos. La etiqueta tiene jerarquía de impresión: folio arriba a la derecha, remitente discreto y destinatario dominante. Una nota interna con una instrucción de cobro y un importe queda en el pedido, pero no en el JSON de etiqueta, la vista previa ni el PDF.
- Con `emulateMedia({ media: "print" })` no se ven la barra, el menú ni el chat; `page.pdf()` da una página.
- Retiro y borrador no ofrecen etiqueta.

## E4 — Varias etiquetas
- Selección en Envíos → «Imprimir» (nombre accesible «Imprimir etiquetas: 3 pedidos seleccionados») lleva a la vista previa con `volver=envios`; «Volver a Envíos» regresa a `/orders?vista=envios` conservando la selección mediante sessionStorage y la limpia al consumirla. Abrir la vista directa sin selección guardada avisa de que no se conservará; un `volver` desconocido cae a Pedidos.
- Cajón de un pedido en Pedidos → pestaña Entrega (o menú ⋮) → «Imprimir etiqueta» lleva a `/imprimir/etiquetas?ids=…&volver=pedido&pedido=ID&tab=TAB`; «Volver al pedido» regresa a `/orders?pedido=ID&tab=TAB` y reabre el cajón en esa pestaña con el mismo folio. Un `tab` inválido abre «Pedido»; un id inválido o un valor tipo `//evil.com` / `javascript:` cae a «Volver a Pedidos» (`/orders`). Desde la Bandeja se conserva el enlace anterior (sin retorno al cajón).
- Por defecto térmica: una página por etiqueta. A4 con 8 por hoja: una hoja y «quedan 5 espacios libres»; con 4, 2 hojas; la rejilla tiene 2 columnas.
- Una dirección de 600 caracteres que no cabe en A4 de 8 ni de 16 avisa y bloquea el botón. Mientras se mide o si desborda, la salida nativa contiene solo el aviso genérico, sin hojas ni datos del pedido. Las etiquetas válidas en A4 de 8 y 16 y la dirección larga en térmica conservan folio y fecha.

## E5 — Datos incompletos
- Pedido sin dirección: «No se puede generar ninguna etiqueta» con cómo corregirlo y «Imprimir» deshabilitado. Mezclado con uno válido: «no se incluyen» y sale solo el válido. Retiro: «Solo se imprimen etiquetas de pedidos a domicilio».

## E6 — Ajustes
- Empresa (sin RUC ni cédula) e Impresión aparecen junto a Pagos; guardan y se reflejan en la etiqueta (remitente) y en el formato por defecto de la vista previa.

## E7 — Regresión de la lista de Pedidos
- Búsqueda por cliente, varios pedidos por cliente, filtro por estado, «Con saldo», vista del listado conmutable, cajón con Pedido/Entrega/Cobro, «Registrar abono» y «Nuevo pedido» siguen funcionando.
