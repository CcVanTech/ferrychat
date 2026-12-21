# 092 — Envíos y etiquetas

**Carril:** ligero, documentación posterior a la implementación · T3 de la tanda 1 del #14.
Usa `customer_order.ship_date`, `shipment_state` y `business_setting.company` / `.printing` del esquema 086 **sin migraciones nuevas**.

## Estructura

- **No hay pantalla nueva ni entrada nueva en el menú lateral.** Envíos es la segunda pestaña de la página Pedidos («Pedidos» | «Envíos», con flechas ← → / Inicio / Fin). La pestaña Pedidos conserva intacto lo que ya hacía (filtros, vista conmutable, filtro de fecha, «Con saldo», cajón con Pedido/Entrega/Cobro, «Nuevo pedido»). `?vista=envios` abre Envíos.
- Ajustes › Negocio suma **Empresa** e **Impresión** (junto a Pagos), solo para dueño o administrador y solo con `PEDIDOS=on`.
- La vista previa y la impresión viven en `/imprimir/etiquetas?ids=…` (fuera del shell de la app: sin menú ni chat). Imprime el navegador (`window.print`), con `@page` fijando el tamaño.

## Supuestos tomados

- **Qué se despacha:** pedidos **a domicilio** en **Confirmado** o **Preparando**. Borrador, Cancelado, Entregado y todo pedido de retiro quedan fuera (no aparecen en Envíos, el servidor rechaza cambiarlos con `409 envio_no_elegible` y no tienen etiqueta).
- **Día de despacho** = `ship_date` si está fijado; si no, `delivery_date` (la fecha pactada con el cliente); si ninguno, el grupo «Sin fecha». Los grupos van en orden de fecha y «Sin fecha» al final. Borrar el `ship_date` (`shipDate: null`) devuelve el pedido a su fecha de entrega.
- **Estado de envío** («Pendiente» / «En camino») es independiente del estado del pedido: cambiarlo **nunca** toca `status`. Pasar un pedido a Entregado o Cancelado lo saca de Envíos y el valor guardado se conserva.
- **Permiso:** cualquier miembro de la organización puede ver Envíos, cambiar el día, el estado de envío e imprimir etiquetas. Solo dueño/administrador configura Empresa e Impresión (`canConfigure`).
- **Etiqueta** para pedidos a domicilio Confirmado o Preparando. «Imprimir etiqueta» aparece en el menú ⋮ de la cabecera del detalle y al pie de la pestaña Entrega, y usa lo **guardado** en el pedido.
- **Remitente** = Ajustes › Empresa (nombre comercial, dirección, teléfono). Sin nombre comercial se usa el nombre de la marca.
- Formato y densidad por defecto salen de Ajustes › Impresión: `labelFormat: "hoja"` + `labelSize: "a4"` es **A4**; el resto (valor por defecto `etiqueta` + `10x15`) es **térmica 10×15 cm**. `a6` ya no se ofrece y se trata como térmica.
- **Desviación del esquema 086 (aditiva, sin migración):** `business_setting.printing` es jsonb; se añadió `labelsPerSheet` (4, 6, 8, 10, 12 o 16; por defecto 8) a `impresionSchema` para guardar las «etiquetas por hoja por defecto» que pide el alcance. Una fila antigua sin esa llave se lee con el valor por defecto.

## Comportamiento

- **Envíos:** por fila, folio `PED-…`, estado del pedido, cliente, la **copia** de la dirección del pedido (nunca la dirección viva del cliente), día de despacho editable (selector de fecha nativo; si viene de la fecha de entrega lo dice), estado de envío con su botón y el chip de pago/saldo de siempre, **solo informativo** (sin texto de cobro). Casilla por fila y «Seleccionar todos»; con una selección aparecen «Marcar En camino», «Volver a Pendiente», día en bloque con «Aplicar día» e «Imprimir etiquetas (N)». La barra queda fuera del área desplazable de la lista y no cubre el foco al tabular. Un clic en el folio abre el cajón de detalle.
- **Cambio en bloque atómico:** `PATCH /api/orders/shipments` con `orderIds` (1 a 100, sin repetidos) y al menos `shipDate` (`AAAA-MM-DD` o `null`) o `shipmentState`. Bloquea los pedidos en orden estable; si alguno no existe en la organización → `404 not_found` y `details.orderIds`; si alguno no es elegible → `409 envio_no_elegible`. Si falla uno, no cambia ninguno. Es idempotente.
- **Etiqueta:** destinatario, teléfono **si existe** (un contacto puede no tener), dirección copiada del pedido, folio, fecha de entrega si hay y remitente. **No lleva** la nota general del pedido, importes, saldo, estado de pago ni controles del CRM.
- **PROV-03:** la etiqueta no imprime la leyenda «cobrar al entregar» ni ninguna instrucción de cobro (pregunta 8 del #14 sin respuesta). El tipo `DatosDeEtiqueta` no tiene campos de dinero y una prueba comprueba que el contenido no contiene «cobrar», «saldo», «total» ni importes.
- **Datos incompletos:** sin dirección o sin destinatario, o si el pedido no es elegible, no se genera la etiqueta: se explica cómo corregirlo («Falta la dirección de entrega. Abre el pedido, entra en Entrega…»). En una selección mezclada se excluyen solo esos pedidos, se listan con su motivo y el resto sale; si ninguno sirve, «Imprimir» queda deshabilitado.
- **Que no salga cortada:** la vista vuelve a medir a escala de papel al cambiar datos, formato o densidad. Si el texto no cabe en su celda, avisa con los folios. Mientras no haya una medición válida de todas las etiquetas, se bloquea el botón y la impresión nativa muestra solo un aviso genérico sin datos de pedidos.
- **Hojas:** A4 con 4 (2×2), 6 (2×3), 8 (2×4), 10 (2×5), 12 (3×4) o 16 (4×4) etiquetas, margen 6 mm; `planearHojas(total, porHoja)` devuelve las hojas y el hueco restante («10 etiquetas en 2 hojas · quedan 2 espacios libres»). Térmica 10×15 cm: una por página. El papel es siempre blanco y negro aunque la pantalla esté en oscuro.
- **Eventos en el hilo: no se añaden.** `order_change_event.kind` es un enum cerrado de `drizzle`; un tipo nuevo exigiría una migración. Queda como sugerencia para T0.1.

## API interna, con `PEDIDOS=on`

| Operación | Resultado |
|---|---|
| `GET /api/orders/shipments` | Domicilio en Confirmado/Preparando de la organización, ordenados por `coalesce(ship_date, delivery_date)` (sin fecha al final) y antigüedad; cada fila lleva `cobro`. |
| `PATCH /api/orders/shipments` | Ver «Cambio en bloque atómico». `200 { orders: [{ id, shipDate, shipmentState, status }] }`. |
| `GET /api/orders/labels?ids=a,b` | Hasta 200 ids. Devuelve `etiquetas` (cada una `ok: true` con sus datos o `ok: false` con `problemas`), `noEncontrados`, `remitente` e `impresion`. Sin importes ni notas del pedido. |
| `GET` / `PUT /api/settings/company` | `{ tradeName, address, senderPhone }`. Sin RUC ni cédula (preguntas 3 y 11). Solo dueño o administrador. |
| `GET` / `PUT /api/settings/printing` | `{ labelFormat, labelSize, labelsPerSheet }`. Solo dueño o administrador. |

Con una fila ausente, vacía o dañada, Empresa e Impresión devuelven los valores por defecto (`safeParse`), nunca un 500. Cada guardado toca solo su columna de `business_setting`.

## Fuera de alcance

Leyenda de cobro y reglas de «cobrar antes/al entregar» (pregunta 8), contadores «Por enviar»/«Entregados hoy» (pregunta 15), transportistas, guías, impresoras, QR o códigos de barras, RUC/cédula y exportar.

## Pruebas

`tests/unit/envios.test.ts` y `tests/unit/etiquetas.test.ts` (agrupación, rejilla, hojas, datos obligatorios, sin cobro ni importes, defaults); `pnpm test:pedidos:postgres --suite=envios` (estado independiente, todo o nada, aislamiento); `pnpm e2e envios` con el guion [`tests/e2e/us-envios.md`](../../tests/e2e/us-envios.md).
