# Plan y decisiones

- Sin migración: la constancia reutiliza `authorization_audit` con acciones y campos de catálogo cerrado.
- Lectura: `src/server/actividad/servicio.ts`, una consulta por fuente (límite + 1, nombres por JOIN) y mezcla en memoria. Nombres resueltos al leer.
- Escritura: `src/server/actividad/constancia.ts`; las funciones de guardado aceptan una constancia opcional y abren la transacción.
- Duplicados: los abonos salen de `order_payment` (no de `order_change_event`); las devoluciones hechas, de `order_change_event` (no de la auditoría).
- `PEDIDOS` apagado: no se leen sus fuentes ni las acciones de pedidos e inventario.
- La importación de contactos pasa a ser todo o nada (antes, por tandas).
- Contactos no tiene ruta de detalle: sus eventos no llevan enlace.

## Rendimiento (Postgres 16 en memoria, 560 000 eventos sintéticos, mediana)
| Consulta | Hoy | Con índices |
|---|---|---|
| primera página | 757 ms | 27 ms |
| siguiente | 824 ms | 24 ms |
| persona | 636 ms | 33 ms |
| inventario | 241 ms | 43 ms |
| 7 días | 130 ms | 31 ms |
| importantes | 87 ms | 141 ms |
| búsqueda | 893 ms | 1154 ms |

Migración propuesta (no creada), índices `(organization_id, fecha, id)`: `order_status_event(organization_id, occurred_at, id)`, `order_change_event(organization_id, occurred_at, id)`, `order_payment(organization_id, created_at, id)`, `order_payment(organization_id, voided_at, id) WHERE voided_at IS NOT NULL`, `inventory_movement(organization_id, created_at, id)`. La búsqueda por texto no mejora con ellos.

## Sin registrar todavía
Borrado de contacto (no existe: cierre 118), fotos de artículos, edición y borrado de plantillas (no existen) y su sincronización, reordenar o configurar webhooks desde Canales, revocaciones automáticas de apps (reuso de tokens o revocación pedida por la propia app), contactos, tratos, citas y notas fuera de lo que ya tiene bitácora.

El registro del webhook en Meta no es atómico (el efecto ocurre fuera). Una plantilla se crea en Meta antes que la fila local y su constancia.
