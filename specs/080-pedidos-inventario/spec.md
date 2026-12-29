# Spec 080 — Inventario y pedidos manuales

## Estado

Primera entrega aprobada en ejecución. `PEDIDOS=on` activa el módulo (apagado
por defecto; sus rutas/pantallas responden 404). El piloto usa una ubicación,
cantidades enteras positivas y moneda local en unidades menores; fracciones
quedan fuera. No incluye despliegue ni integración con Nea.

## Problema

El equipo necesita convertir una conversación en un pedido rastreable sin
duplicar información ni perder control del inventario. La persona confirma
manualmente la venta: esa acción debe descontar existencias de forma atómica,
idempotente y sin permitir saldos negativos.

## Historias y criterios de aceptación

1. Como persona del negocio, administro artículos con SKU único por negocio,
   nombre, unidad, precio, IVA opcional, existencia y mínimo. Las entradas
   externas se validan y no aceptan cantidades/precios negativos ni SKU vacío.
2. Como persona del negocio, registro ajustes manuales de inventario; cada
   ajuste conserva actor, motivo, fecha y saldo anterior/nuevo en un historial.
3. Desde la Bandeja puedo crear un pedido borrador ligado a la conversación y
   contacto. Puedo agregar artículos, cantidades y una dirección de entrega
   que solo vive en el pedido; no se crea libreta de direcciones.
4. Bandeja, detalle del Pipeline y Pedidos muestran el mismo identificador
   estable de pedido. El pedido es la fuente de verdad, no una copia en el lead
   o la conversación.
5. La confirmación humana descuenta todo el stock y registra movimientos en
   una única transacción. Un doble clic/reintento no duplica movimientos. Dos
   confirmaciones concurrentes no pueden sobre-vender. Si falta stock, la
   operación completa falla y el pedido sigue sin confirmar.
6. El pedido confirmado avanza a preparación y después a entregado mediante
   acciones humanas válidas. Los cambios de estado quedan registrados.
7. Antes de entrega se puede cancelar; si ya se descontó stock, se repone en
   una sola transacción y con movimiento de reversa idempotente. La devolución
   después de entrega queda fuera de alcance.
8. Toda tabla de dominio tiene `organization_id`; toda consulta está acotada
   con `scoped()`. Un identificador de otro negocio no permite leer ni mutar
   registros.
9. Con `PEDIDOS` apagada, toda su superficie API/UI responde 404.

## Reglas y límites

- Flujo solo humano; no promociones, campañas, mensajes masivos, recordatorios,
  abonos ni automatización de agente.
- Cantidades enteras positivas. Precio/IVA/totales en unidades menores y tasa
  opcional explícita en puntos base; moneda local tomada de la marca del negocio.
- Al confirmar se congela en cada renglón el snapshot vigente del catálogo;
  modificar el SKU después no altera totales históricos.
- No se cambia `lead.stage_id` para representar el estado del pedido.
- API con Zod, errores tipados y rutas `route.ts` limitadas a handlers.
- Las restricciones únicas y transacciones de PostgreSQL son la defensa final
  para SKU e idempotencia; no confiar en validaciones de cliente.
- El ID visible del pedido es `ord_` + 8 base32 Crockford (12 caracteres) para
  dictarlo y teclearlo. Los IDs anteriores siguen válidos y no se migran; la
  búsqueda por ID tolera minúsculas y `o`/`0`, `i`/`1`, `l`/`1`.

## Verificación requerida

Pruebas de unidad/integración para stock insuficiente, reintento de confirmación,
confirmaciones concurrentes, ajuste y cancelación repetida, aislamiento por
organización y transiciones inválidas. E2E: crear desde Bandeja, confirmar,
preparar y entregar; y camino infeliz de stock insuficiente.

## Enmienda — importe confirmado

Confirmar acepta `totalVisto` (opcional, unidades menores). Si no coincide con
el total que se va a registrar, responde 409 `importe_requiere_revision` y no
toca existencia. Sin el dato (cliente antiguo) se comparan precio e IVA del
borrador con los vigentes. Con token de promoción o fiscal manda el token.
Reenviar las mismas líneas de un borrador relee precio e IVA.
