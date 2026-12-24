# 118 — Tareas del tramo de lectura segura y evaluación

## Hecho en este tramo

- [x] Definir predicado de legibilidad comercial: contacto válido mismo tenant o pedido cerrado con `contact_id NULL`; corrupción ajena/abierta excluida.
- [x] Proyección segura en servidor: sin `contactId`/`conversationId`/dirección/notas/`promoCode`/nombre/teléfono/referencias/motivos/canjes; importes, líneas, fechas, estados y movimientos conservados.
- [x] Adaptar listados, conteos, detalle, pagos/saldos y envíos con LEFT JOIN acotado y filtro; API de pedidos en página y cursor legado.
- [x] Revisar `notLabContact`/`visibleSinLab`: pedido real con `contact_id NULL` no desaparece; Laboratorio sigue excluido de ventas; contacto ajeno/ausente excluido de métricas.
- [x] Bloquear en servicio confirmar/transicionar/reabrir pedidos sin contacto.
- [x] Evaluador: borrador solo advierte; confirmado/preparando bloquean; cobro/devolución pendientes bloquean incluso cerrados.
- [x] Permiso puro `puedeSolicitarBorrado`: owner/admin; con política, owner o perfil Admin; sin personalizados ni excepciones.
- [x] Extender ensayo Postgres desechable de 0052 a 0054 (55 migraciones): promociones, canjes, autorizaciones, pedidos activos; SQL real del servicio antes/después; filtros/paginación; métricas; stock/IVA/totales; pagos/devoluciones; bloqueo de activos; idempotencia; no exposición de centinelas; Laboratorio/contacto ajeno; rollback.
- [x] Correr unitarias afectadas y `resultados-ventas.test.ts` en Postgres 16 efímero propio sin `.env`; typecheck y lint enfocado.
- [x] Actualizar spec, contrato de privacidad y evidencia; registrar rastros 117 y límites.

## Pendiente (no autorizado / fuera de este tramo)

- [ ] Aprobar ADR 0009 y D-1/D-3/D-4/D-7/D-9 (retención, supresión, permisos definitivos, estadísticas).
- [ ] Migración aditiva real (no generar 0055 aún) con `contact_id` opcional solo para cerrados, marcador/regla de procedencia de Laboratorio y constraints; revisar journal/snapshots.
- [ ] Rutas de servidor de borrado con permiso efectivo, auditoría obligatoria, confirmación escrita, revalidación transaccional y bloqueo de bajas sin continuidad y de reingesta/reimportación; UI de vista previa aprobada por Carlos antes de integrar.
- [ ] Ejecutor separado (no reutilizar 026 sin cambios) de desvinculación y redacción de copias/medios, conciliación, reintentos/concurrencia y rollback; evaluar respaldos y caducidad.
- [ ] Probar con centinelas en webhooks, reenvíos, archivos/bucket, exportaciones y SSE; verificar que una baja vigente no se revierte.
