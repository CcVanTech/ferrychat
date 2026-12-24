# 0008 — Persistencia aditiva de la política de promociones por ganador

**Fecha:** 2026-12-24 · **Estado:** Propuesto · **Decisores:** responsable de producto y arquitectura.

## Contexto

094 tiene como máximo un canje activo por pedido y por ciclo (`promo_redemption`) y un cupón manual. C06/117 permite ganar una promoción distinta por línea, automáticas explícitas, exclusiones/categorías, mínimo y límite por cliente. Cambiar los únicos de 094 o reescribir su histórico rompería instalaciones y la trazabilidad de canjes existentes.

## Decisión

Se conserva `promo_redemption` intacta y se añade `promo_award` (una fila por promoción ganadora, pedido y ciclo) como historial aditivo, con únicos parciales por promoción que impiden dobles canjes. La configuración nueva vive en columnas aditivas de `promo_code` y tablas hijas de categorías/exclusiones. Los cupos por cliente se calculan por unión de canjes activos (legado + nuevos) unidos a `customer_order.contact_id`, sin copiar identidad personal en el canje. El flujo transaccional bloquea pedido → familias → promociones → fiscal → artículos y libera una sola vez al cancelar o volver a borrador.

## Alternativas consideradas

- Quitar los únicos de `promo_redemption` para múltiples ganadores: reescribe el contrato histórico de 094 y arriesga canjes duplicados durante la transición.
- Copiar contacto/nombre en el canje: duplica datos personales y complica minimización/borrado.
- Dos tablas de configuración paralelas: duplica alcance y validación; las tablas hijas actuales se reutilizan para inclusiones.

## Consecuencias

La migración `0054` es aditiva y no rellena ofertas ni recalcula descuentos históricos. Los contadores y `hasHistory` deben sumar ambos historiales; la UI debe mostrar varios ganadores y aprobar bajo costo antes de habilitar esos flujos. Riesgos: más consultas por promoción, doble fuente histórica durante la transición y necesidad de bloqueos deterministas para cupos por cliente; revertir código conserva los datos.
