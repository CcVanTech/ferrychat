# Tareas 109 — Devoluciones manuales (C05)

Cada fase termina con su criterio de salida cumplido. La coordinación general vive en el plan del #14; esta spec no lo modifica.

| Fase | Entrega | Criterio de salida | Estado |
|---|---|---|---|
| 1. Contrato y documentación | Contrato funcional aprobado, ficha de rama, `spec.md`, `plan.md`, `tasks.md`, `data-model.md`, `contracts/devoluciones.md` | Reglas aprobadas (solo cancelados, parciales/totales, anulación auditada sin borrar, método/referencia/fecha/actor, owner/admin, idempotencia) escritas antes de persistencia | Hecha en local (sin commit) |
| 2. Motor puro | `src/lib/devoluciones.ts`: estados derivados, tope/exceso, comparador de alta, evaluador de anulación, guarda de `anularAbono`, fecha, schemas Zod, parser de importes, permisos provisionales | `tests/unit/devoluciones.test.ts` verde con 1 worker; regresiones 50−20=30, reintento, 31 rechazado, anulación y recálculo; sin consumidores ni BD | Hecha (17 pruebas propias; 39 contando línea base) |
| 3. Persistencia | Coordinar con equipo A: tabla `order_refund`, checks, índices únicos parciales de idempotencia, `order_change_event.kind` aditivo, prefijo de id, migración generada y aplicable | Migración aditiva en instalación con datos previos; `order_payment`, inventario y `order_status_event` intactos; pruebas de esquema/migración | Pendiente (equipo A) |
| 4. Servicio de dominio | `src/server/orders/devoluciones.ts` (alta/anulación con transacción, bloqueo `FOR NO KEY UPDATE`, relecturas, evento y auditoría); guarda en `anularAbono` de `pagos.ts` | C05-01…C05-05, C05-08, C05-12 y C05-13 en Postgres aislado, incluidas carreras y repeticiones; ningún rechazo deja efectos | Pendiente |
| 5. API interna y DTOs | Rutas `POST /api/orders/:id/refunds` y `POST /api/orders/:id/refunds/:refundId/void`; `order.devolucion` y `refunds` en detalle/lista; eventos de hilo; códigos 401/403/404/409/422; `PEDIDOS` on/off | Contrato técnico §4 cumplido; 403 sin permiso, 404 recurso ajeno/bandera apagada; `openapi`/docs internos si aplica | Pendiente |
| 6. UI | Sección «Devoluciones» en Cobro, resumen en Pedidos, estados derivados y textos de cancelado con devolución; alta/anulación con motivo; accesibilidad y D-4 | Recorrido real con mocks (camino feliz y rechazos); sin cambios en impresión/totales/abonos | Pendiente |
| 7. Verificación y cierre | Unitarias nuevas de DTO/UI/eventos; Postgres aislado (concurrencia, idempotencia, invariantes, aislamiento); E2E con mocks; gates y evidencia; actualización de ficha/plan común | `pnpm typecheck && pnpm lint && pnpm test && pnpm build`; C05-01…C05-13 evidenciados; sin pendientes ocultos | Pendiente |

## Notas de ejecución

- Etapa 1 solo tocó: `docs/contratos/devoluciones/contrato-v1.md`, `docs/contratos/issue-14/ramas/devoluciones.md`, `specs/109-devoluciones-manuales/**`, `src/lib/devoluciones.ts`, `tests/unit/devoluciones.test.ts`.
- No se tocaron `src/lib/db/schema.ts`, `drizzle/`, rutas, UI, consumidores, índices ni el plan común. No hubo commit, stage ni push.
- Las garantías de concurrencia y unicidad de BD son de las fases 3–4; el motor puro no las sustituye.

## Cierre etapa 2 (local, 2026-12-23)

- Fases 3–6 implementadas en copia aislada temporal y devueltas al checkout con detección de `order_refund` ausente para no romper la demo 3100 (solo 0047): migración `0048_next_gabe_jones.sql`, `schema.ts`/`ids.ts`, servicio `src/server/orders/devoluciones.ts`, guarda en `pagos.ts`, DTO/lecturas en `detalle.ts` y `orders/route.ts`, rutas `refunds` y `refunds/:refundId/void`, eventos/auditoría, `devoluciones.tsx`/`cobro-pedido.tsx`/`panel-pedidos-detalle.tsx`/`orders-client.tsx`, y `tests/postgres/devoluciones.test.ts` (6 pruebas). Evidencia focalizada: 49/49 Postgres (devoluciones + cobro + seguimiento + paginación + panel) con 0048; 43/43 de regresión en BD con 0047 sin `order_refund`; actualización 0047→0048 conservando datos; 135/135 unitarias focalizadas; `tsc`/eslint limpios en lo tocado. Pendiente: aplicar 0048 a BD reales/3100 con autorización, arnés E2E ejecutable, D-4/D-7 y claves de permiso 098/2.1.
