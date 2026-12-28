# 111 · Modalidades de cobro y entrega (C08–C09)

**Carril: implementado en local sobre 0049, sin activar PROV-03 ni contratos nuevos.** Fuente: [contrato v1](../../docs/contratos/issue-14/contrato-v1.md#c05-c08-y-c09--cobro), [P8/P9](../../docs/contratos/issue-14/decisiones.md), paso 2.5 del [plan](../../docs/contratos/issue-14/plan.md).

## Problema y aceptación

- **C08-1:** el negocio elige Anticipado, Crédito o Contraentrega para pedidos nuevos; un pedido puede elegir otro valor. «Pagado» es un estado derivado de abonos, no una modalidad. Cambiar el valor por defecto no cambia pedidos ya creados. Los pedidos anteriores no quedan bloqueados por la actualización.
- **C08-2:** en un domicilio elegible y todavía por enviar, pasar a «En camino» con saldo positivo falla si el cobro es anticipado. Crédito y contraentrega permiten el despacho; programar el día no equivale a despachar. Retiro y estado del pedido conservan sus reglas existentes. No tocar stock, precios, impuestos ni abonos.
> **Enmienda (128):** C08-3 queda sustituido; la impresión con cobro se define en [128](../128-iva-y-cobro-en-etiquetas/spec.md).

- **C08-3:** con PROV-03 vigente no se habilita impresión financiera, aunque la modalidad sea contraentrega. La etiqueta logística autorizada conserva solo los datos aprobados en 092. Ninguna etiqueta devuelve notas internas ni PII adicional. Ningún `opt-in` en query ni en el navegador habilita importes.
- **C08-4:** antes de emitir una **futura** etiqueta con cobro, el servidor vuelve a calcular el saldo a partir de abonos activos. Ejemplo: total 100, vista previa a 100, abono posterior de 40 → invalidar la vista previa; pedir una nueva para 60 sin imprimir el valor anterior. Anular un abono también puede invalidarla. Un saldo pagado no admite instrucción de cobro.
- **C09-1:** reutilizar la fecha civil de seguimiento 095. Mostrar «Cobro por revisar» dentro del CRM al responsable vigente y habilitado de un pedido a crédito con saldo cuando venza. Sin responsable válido, no emitir a otra persona. Si se paga, cancela o reprograma, el pendiente desaparece; sin envío automático al cliente.

## Implementación local (23/12/2026)

- **Datos:** migración aditiva `drizzle/0050_busy_alex_wilder.sql` sobre `0049`: `business_setting.default_collection_mode` y `customer_order.collection_mode` (texto `NULL` o `anticipado|credito|contraentrega`, con CHECK) y `customer_order.collection_responsible_member_id` (`NULL`, FK a `member.id` con `ON DELETE SET NULL`, índice por organización y responsable). Sin backfill: pedidos y negocios previos quedan en `NULL`.
- **Negocio:** `GET/PUT /api/settings/payments/collection-mode` exige `canConfigure` en servidor, Zod estricto `{ modalidadPredeterminada }` y `PEDIDOS`; el selector vive en Ajustes › Pagos y solo afecta a pedidos nuevos.
- **Pedido:** `POST /api/orders` acepta `modalidad` opcional (si falta copia la predeterminada del negocio); `PATCH /api/orders/[id]` sustituye la copia solo antes del despacho (`shipmentState !== "en_camino"` y estado editable) y registra `order_change_event.kind = "modalidad"` sin notas ni importes. El selector vive en la pestaña Cobro. `NULL` en el pedido es legado sin restricciones nuevas.
- **Despacho:** `cambiarEnvios` bloquea las filas con su `FOR UPDATE` estable, lee los abonos activos con `totalAbonado` después del bloqueo y, si algún anticipado del lote tiene saldo al pasar a «En camino», aborta todo con 409 `pago_anticipado_pendiente`. Crédito, contraentrega y legado no se bloquean; retiro y programar día conservan sus reglas.
- **Aviso interno de crédito:** `PATCH /api/orders/[id]/collection-responsible` asigna o quita un miembro existente de la misma organización (sin inferencias); `GET /api/orders/collection-alerts` devuelve, solo a la persona de la sesión que sea ese responsable, los pedidos a crédito con saldo, seguimiento 095 vencido en la zona del negocio y estado con cobro. Se muestra en Pedidos sin importes, sin cola, sin SSE y sin WhatsApp. Si no hay responsable válido no se emite a nadie.

## Decisiones conservadoras abiertas

- Un negocio nuevo queda **sin modalidad configurada** (`NULL`); no se impone una modalidad inicial ni se rellenan pedidos existentes. La API no expone volver a `NULL` tras configurar.
- El responsable es explícito por pedido; no se infiere del autor del abono ni del contacto. Cualquier miembro de la organización con sesión puede asignarlo (permisos efectivos de 098 pendientes). No se audita todavía el cambio de responsable.
- Cualquier modalidad es válida para retiro o domicilio; no se inventó una restricción no aprobada entre contraentrega y tipo de entrega.
- El chip genérico de seguimiento 095 sigue su comportamiento previo para cualquier pedido; el pendiente nuevo de crédito es el listado derivado restringido al responsable.
- `cambiarEnvios` y el resto de rutas de cobro conservan sus permisos actuales (cualquier miembro de la organización), sin tocar `src/lib/permisos` ni `src/server/permisos`.

## Fuera de alcance / pendiente

No se aprobó formato con dinero ni se emite contraentrega con saldo (PROV-03 vigente; `/api/orders/labels` sigue logístico y sin importes). No se ejecutó E2E vivo con navegador/mocks ni se probó impresión física; no hay buzón de avisos, SSE nuevo, correo ni mensaje al cliente. No se modifica 0049, la lógica fiscal, inventario ni perfiles/098.
