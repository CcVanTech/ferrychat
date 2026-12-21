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
- «Marcar En camino» / «Volver a Pendiente» por fila: el estado del pedido sigue «confirmado».
- Cambiar el día de despacho de un pedido lo mueve de grupo; no cambia los demás ni su estado.
- En bloque: elegir dos, «Marcar En camino» y «Volver a Pendiente»; el contador y los avisos dicen «2 pedidos».
- Con una fila seleccionada a 390 × 844, Tab y Mayús+Tab recorren casillas, folios, fechas y acciones sin que la barra cubra el foco.
- Entregado sale de Envíos y la API rechaza cambiarlo (`409`).

## E3 — Etiqueta individual
- En el detalle (pestaña Entrega) «Imprimir etiqueta» abre la vista previa con destinatario, teléfono, dirección, folio y fecha de entrega. Una nota interna con una instrucción de cobro y un importe queda en el pedido, pero no en el JSON de etiqueta, la vista previa ni el PDF.
- Con `emulateMedia({ media: "print" })` no se ven la barra, el menú ni el chat; `page.pdf()` da una página.
- Retiro y borrador no ofrecen etiqueta.

## E4 — Varias etiquetas
- Selección en Envíos → «Imprimir etiquetas (N)». Por defecto térmica: una página por etiqueta. A4 con 8 por hoja: una hoja y «quedan 5 espacios libres»; con 4, 2 hojas; la rejilla tiene 2 columnas.
- Una dirección de 600 caracteres que no cabe en A4 de 8 ni de 16 avisa y bloquea el botón. Mientras se mide o si desborda, la salida nativa contiene solo el aviso genérico, sin hojas ni datos del pedido. Las etiquetas válidas en A4 de 8 y 16 y la dirección larga en térmica conservan folio y fecha.

## E5 — Datos incompletos
- Pedido sin dirección: «No se puede generar ninguna etiqueta» con cómo corregirlo y «Imprimir» deshabilitado. Mezclado con uno válido: «no se incluyen» y sale solo el válido. Retiro: «Solo se imprimen etiquetas de pedidos a domicilio».

## E6 — Ajustes
- Empresa (sin RUC ni cédula) e Impresión aparecen junto a Pagos; guardan y se reflejan en la etiqueta (remitente) y en el formato por defecto de la vista previa.

## E7 — Regresión de la lista de Pedidos
- Búsqueda por cliente, varios pedidos por cliente, filtro por estado, «Con saldo», vista del listado conmutable, cajón con Pedido/Entrega/Cobro, «Registrar abono» y «Nuevo pedido» siguen funcionando.
