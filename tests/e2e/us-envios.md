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
- Tarjeta: folio y nombre juntos a la izquierda; Saldo con cifras tabulares arriba a la derecha, a ≤ 8 px de la casilla (3–8 px medidos); la casilla (18 px) en la esquina superior derecha, alineada con el borde derecho del chip Envío (≤ 1 px), con área táctil de 44 px medida por `elementFromPoint` (sin columna vacía a la izquierda). Estados «Pedido / Cobro / Envío» en una fila a todo el ancho (`justify-between`), con fallback de envoltura a 320 px. Hueco nombre → rótulos ≈ 8 px y hueco chips de estado → dirección ≈ 12 px (±2), a 1440 y 390. Folio y nombre son texto plano (`strong` y nombre con truncate): no son botón y no tienen fondo ni borde al pasar el cursor. El pie lleva «Despacho» a la izquierda y «Ver detalle ›» a la derecha (hitbox ≥ 44 px, `aria-label` «Ver detalle de PED-…, nombre»); abre el pedido igual que antes y, al cerrar, el foco vuelve a él. La fila «Ver dirección completa y referencia» / «Agregar dirección» (hitbox ≥ 44 px) solo aparece cuando aplica (dirección recortada o ausente); sin ella no se reserva hueco. En escritorio (1440) las tarjetas de una misma fila tienen la misma altura, también con dirección corta, larga y ausente. En 390/360/320 no hay scroll horizontal.
- Clic en el cuerpo de la tarjeta (cualquier parte que no sea un control) alterna la selección, igual que la casilla; el clic en la casilla cuenta una sola vez; «Ver detalle» abre el pedido sin cambiar la selección; con texto seleccionado (arrastre para copiar) el clic no alterna. La tarjeta no es un botón.
- Teclado: la casilla y «Ver detalle» muestran anillo de foco solo con teclado (`focus-visible`); la tarjeta no tiene `tabindex`.
- Hover: la tarjeta suma sombra (`hover:shadow-sm`, el mismo efecto que las tarjetas de Pedidos); sin hover no hay sombra. Una tarjeta elegida conserva su borde primario bajo el cursor.
- Barra: «Imprimir» y «Más acciones» siempre en el mismo sitio, deshabilitados de forma nativa con 0 seleccionados, sin saltos de geometría al pasar 0 → 1 → 0; el contador es un badge `aria-hidden` con espacio reservado y el botón lleva `aria-label` contextual. Con 0 seleccionados, fondo, borde y texto de los dos botones y del contador son grises neutros (cromaticidad ≤ 4 en claro, ≤ 10 en oscuro, que hereda el tinte de la base del tema); con 1 o más, Imprimir vuelve al primario y Más acciones a contorno. «Más acciones» (plegado por defecto) contiene «Marcar En camino», «Volver a Pendiente», «Día de despacho» y «Aplicar día». Al deseleccionar el último se cierra y el foco queda en una casilla.
- «Marcar En camino» / «Volver a Pendiente» desde «Más acciones»: el estado del pedido sigue «confirmado».
- Cambiar el día de despacho en bloque mueve el pedido de grupo; no cambia los demás ni el estado; con día propio el pie ya no dice «toma la fecha de entrega».
- En bloque: elegir dos, «Marcar En camino» y «Volver a Pendiente»; el contador y los avisos dicen «2 pedidos».
- A 390 × 844, 360 × 800 y 320 × 800, con «Más acciones» abierto, la barra no invade la lista; Tab y Mayús+Tab recorren las casillas y «Ver detalle» de cada tarjeta (y «Ver dirección» cuando aplica) sin que la barra cubra el foco.
- Entregado sale de Envíos y la API rechaza cambiarlo (`409`).

## E3 — Etiqueta individual
- En el detalle (pestaña Entrega) «Imprimir etiqueta» abre la vista previa con destinatario, teléfono, dirección, folio y fecha de entrega; «Volver» lleva por defecto a Pedidos. La etiqueta tiene jerarquía de impresión: folio arriba a la derecha, remitente discreto y destinatario dominante. Una nota interna con una instrucción de cobro y un importe queda en el pedido, pero no en el JSON de etiqueta, la vista previa ni el PDF.
- Con `emulateMedia({ media: "print" })` no se ven la barra, el menú ni el chat; `page.pdf()` da una página.
- Retiro y borrador no ofrecen etiqueta.

## E4 — Varias etiquetas
- Selección en Envíos → «Imprimir» (nombre accesible «Imprimir etiquetas: 3 pedidos seleccionados») lleva a la vista previa con `volver=envios`; «Volver a Envíos» regresa a `/orders?vista=envios` conservando la selección mediante sessionStorage y la limpia al consumirla. Abrir la vista directa sin selección guardada avisa de que no se conservará; un `volver` desconocido cae a Pedidos.
- Por defecto térmica: una página por etiqueta. A4 con 8 por hoja: una hoja y «quedan 5 espacios libres»; con 4, 2 hojas; la rejilla tiene 2 columnas.
- Una dirección de 600 caracteres que no cabe en A4 de 8 ni de 16 avisa y bloquea el botón. Mientras se mide o si desborda, la salida nativa contiene solo el aviso genérico, sin hojas ni datos del pedido. Las etiquetas válidas en A4 de 8 y 16 y la dirección larga en térmica conservan folio y fecha.

## E5 — Datos incompletos
- Pedido sin dirección: «No se puede generar ninguna etiqueta» con cómo corregirlo y «Imprimir» deshabilitado. Mezclado con uno válido: «no se incluyen» y sale solo el válido. Retiro: «Solo se imprimen etiquetas de pedidos a domicilio».

## E6 — Ajustes
- Empresa (sin RUC ni cédula) e Impresión aparecen junto a Pagos; guardan y se reflejan en la etiqueta (remitente) y en el formato por defecto de la vista previa.

## E7 — Regresión de la lista de Pedidos
- Búsqueda por cliente, varios pedidos por cliente, filtro por estado, «Con saldo», vista del listado conmutable, cajón con Pedido/Entrega/Cobro, «Registrar abono» y «Nuevo pedido» siguen funcionando.
