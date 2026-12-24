# 0008 — Separar el pedido de la identidad del cliente

- **Fecha:** 2026-12-23
- **Estado:** Propuesto, no implementado
- **Decisores:** responsable del producto y responsables de datos/operación, pendientes para el diseño estructural

## Contexto

El objetivo aprobado en [116](../../specs/116-evaluacion-previa-borrado/spec.md) conserva pedidos tras eliminar información personal. `customer_order.contact_id` es obligatorio y `ON DELETE RESTRICT`. Además hay copias de dirección/notas y referencias cruzadas en chats, etiquetas y comprobantes; las consultas de pedidos usan joins al contacto.

## Decisión propuesta

Explorar primero desvincular pedidos cerrados permitiendo ausencia explícita de contacto y separar el mínimo historial comercial de las copias de identidad. Una transición aditiva y compatible debe mantener obligatorio el contacto para pedidos activos, adaptar lecturas, permisos y métricas, y separar las operaciones de depuración de texto de los importes y eventos que se conservan. No se fija aún una migración, retención, procedimiento de supresión ni política de acceso.

## Alternativas consideradas

- **Modelo histórico separado:** puede reducir accesos accidentales; aumenta duplicación, reconciliación y cambios de lectura. Evaluarlo si el pedido operativo no admite separación segura.
- **Contacto seudónimo o compartido:** deja correlación, oculta identificadores indirectos o fusiona personas en métricas; no se acepta como sustituto de la desvinculación.
- **Cascada que elimina pedidos:** incompatible con lo aprobado. Mantener 026 sin cambios es la opción segura hasta aprobar el diseño.

## Consecuencias

Ensayar antes de aprobar con Postgres y medios desechables: comparar conteos e importes por moneda y líneas/costos/IVA/descuentos/abonos/devoluciones antes y después; buscar rastros con centinelas, probar reintentos y concurrencia. Revisar impactos por joins, reingesta de webhooks, reenvíos, identificadores indirectos y restauración. Una migración reversible no vuelve reversible la eliminación de datos personales; detener antes de ejecutar si no se puede preservar la integridad o si falta autorización.
