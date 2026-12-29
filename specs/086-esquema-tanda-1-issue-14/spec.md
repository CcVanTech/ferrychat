# 086 — Esquema de la tanda 1 del issue #14 (T0)

**Tipo:** ligero · **Estado:** implementado · **Migración:** `drizzle/0040_wide_sir_ram.sql` (solo `CREATE`/`ADD`; nada existente cambia ni se elimina)

Toda la tanda comparte UNA migración para que las tareas posteriores (T1…) corran en paralelo sin generar más. Esta tarea no trae UI ni rutas HTTP: solo esquema, ids, validadores mínimos y pruebas. Las ideas se adaptan del PR #11 de referencia; no se copian sus migraciones.

## Columnas y tablas

| Tabla.columna | Qué es | Quién la usa | Por qué es nullable / default |
|---|---|---|---|
| `contact_address` (nueva, id `cad_`) | Direcciones de entrega del contacto; `organization_id` NOT NULL; FK `contact_id` con cascade | Contactos y cajón de pedido (T1/T2) | — |
| `contact_address.street` | Calle (única obligatoria) | formulario de dirección | NOT NULL |
| `contact_address.label/city/sector/reference` | Etiqueta, ciudad, sector, referencia | idem | NULL: se completa si el cliente lo da |
| `contact_address.is_primary` | Dirección principal; índice único parcial `WHERE is_primary` por contacto | selector de dirección | default `false` |
| `contact.origin` | Origen del cliente (`instagram`, `facebook`, `tiktok`, `whatsapp`, `otro`), CHECK | ficha del contacto | NULL: contactos existentes sin dato |
| `customer_order.delivery_date` | Fecha de entrega pactada | cajón de pedido | NULL: pedidos existentes y retiro |
| `customer_order.delivery_address_id` | Dirección guardada elegida (FK `set null`); `delivery_address` (texto) sigue siendo lo que se imprime | cajón de pedido | NULL: dirección escrita a mano |
| `customer_order.ship_date` | Fecha de envío; índice (`organization_id`, `ship_date`) | agenda de envíos | NULL: sin programar |
| `customer_order.shipment_state` | `pendiente` / `en_camino`, CHECK; aparte de `status` (que no cambia) | agenda de envíos | NOT NULL default `pendiente` |
| `order_payment` (nueva, id `pay_`) | Abonos; `amount_minor` > 0 (CHECK); no se borran, se anulan | T2 (cobro) | — |
| `order_payment.method` | Clave libre de forma de pago, se valida contra Ajustes en el servicio (T2) | T2 | NOT NULL, sin CHECK a propósito |
| `order_payment.reference` | Comprobante/nº de transferencia | T2 | NULL |
| `order_payment.created_by_user_id` | Quién lo registró (FK `set null`, patrón de `actor_user_id`) | T2 | NULL por el `set null` |
| `order_payment.voided_at/voided_by_user_id/void_reason` | Anulación con quién y por qué | T2 | NULL: abono vigente |
| `order_payment.idempotency_key` | Reintentos seguros; único (`order_id`, `idempotency_key`) donde no sea NULL | T2 | NULL: el cliente puede no mandarla |
| *(sin columna)* estado de pago y saldo | Se derivan de los abonos no anulados con `resumenDeCobro` (`src/lib/cobro.ts`) | T2 | — |
| `business_setting` (nueva) | Una fila por organización (`organization_id` PK, cascade) | Ajustes (T2) | sin fila = valores por defecto |
| `business_setting.payments/company/printing` | jsonb; formas en `src/lib/negocio-ajustes.ts` (Zod); sin RUC ni días de recordatorio | T2 | NOT NULL default `{}` (el Zod rellena defaults al leer) |
| `inventory_item.description` | Descripción libre | catálogo | NULL |
| `inventory_item.restock_date` | Fecha prevista de reposición (`date`) | catálogo | NULL |

## Decisiones

- Aislamiento por organización por convención del proyecto (`organization_id` + `scoped()`); no hay FK compuestas.
- Borrar un contacto se lleva sus direcciones (cascade); `eliminar.ts` no cambia y sigue negándose si hay pedidos.
- Pruebas: `tests/unit/cobro.test.ts`, `tests/unit/negocio-ajustes.test.ts` y la suite `esquema` de `pnpm test:pedidos:postgres`.

## Sugerencia para T0.1

Ninguna por ahora.
