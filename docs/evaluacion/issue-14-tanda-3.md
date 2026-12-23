# Issue #14 · Verificación conjunta de la tanda 3

**Fecha:** 2026-12-23. **Base:** `feat/issue-14-tanda-1`, HEAD `0390a0e` más cambios locales y archivos nuevos de permisos (3A), paginación Pedidos/Envíos (102), adaptador fiscal (`venta-fiscal`), contratos/docs y pruebas. **Copia aislada:** solo fuentes rastreadas actualizadas + nuevos relevantes; excluidos `codedb.snapshot`, `docs/evaluacion/cambios-html/`, `.env*` (salvo `.env.example` rastreado en la segunda pasada), evidencias y ajenos. Sin BD normal, `.env` del usuario, puerto 3100, instalaciones globales ni red externa.

## Resultado

| Comprobación | Alcance real | Resultado |
|---|---|---|
| `pnpm typecheck` | copia aislada | ✓ |
| `pnpm lint` | copia aislada | ✓ |
| `pnpm test -- --minWorkers=1 --maxWorkers=2` | suite completa: 268 archivos | 263 archivos ✓, 3 omitidos, 2920 pruebas ✓ y 23 omitidas; 2 suites no cargaron porque la copia inicial excluyó `.env.example` (no por código). Al copiar `.env.example`: `doctor` + `init-env` 39/39 ✓ |
| `pnpm build` | copia aislada | ✓ |
| Permisos en PostgreSQL 16 efímero | `node scripts/test-permisos-postgres.mjs` | 17/17 ✓ (migración 7, gestión 6, efectivos 4); contenedor eliminado por el propio script |
| Pedidos/Envíos en PostgreSQL 16 efímero con migraciones | `tests/postgres/envios.test.ts` (10), `pedidos-paginacion.test.ts` (2, 551 pedidos), `paginacion-envios.test.ts` (1, 531 envíos) | 13/13 ✓ |
| Smoke de pantallas integradas equipo/prevista owner y Pedidos/Envíos | — | **Pendiente**: no ejecutado por el límite de tiempo de esta verificación; no reclamar como probado |

## Límites y docs

- No se ejecutaron E2E ni navegador contra la app viva; la paginación y los permisos se verificaron con unitarias y PostgreSQL sintético.
- Los contratos y specs revisados (permisos, impuestos, paginación 102, plan) declaran que **ninguna ruta de negocio aplica permisos**, que asignar perfiles no cambia accesos ni restringe ventas/cobros/inventario, y que el motor/adaptador fiscal **no está conectado a ventas ni cambia la fiscalidad aplicada**; el aviso del panel de equipo lo hace explícito.
- Fallos reproducibles de código: ninguno en lo ejecutado. Los únicos fallos fueron de entorno de la copia (`.env.example` ausente en la primera corrida y variables de prueba insuficientes en el primer intento de suites Postgres), corregidos y repetidos.
- Sin cambios de código, stage, commit ni push; solo se añade esta evidencia y se actualizan `docs/contratos/issue-14/plan.md` y `specs/README.md`. Temporales y contenedor efímero propios eliminados.

## Integración local (2026-12-23)

- HEAD al integrar: `4e498b8` (`feat(inbox): reflejar la conversación y el pedido abiertos en la dirección`), que incluye `ee8b9e6` (`fix(listado): evitar nombres partidos y el orden cortado en pantallas estrechas`); ambos se preservan sin merge. `git diff 0390a0e..HEAD` toca bandeja/url-bandeja, casilla, `globals.css` y arneses E2E; no se solapa con los archivos nuevos de la tanda 3 (salvo docs de plan/README, actualizados aquí). Compatibilidad comprobada con `pnpm typecheck` ✓ y focalizadas: `url-bandeja`, `casilla-seleccion`, `paginacion-pedidos-envios`, `lista-paginada`, `permisos-auditoria`, `permisos-migracion`, `permisos-efectivos-aviso`, `permisos-gestion-http`, `venta-fiscal` → 9 archivos, **90/90** ✓. `git diff --check` ✓.
- No se repitió la suite completa ni el build; no se ejecutó smoke visual aislado por presupuesto de tiempo (sigue pendiente, igual que los E2E). Se confirman cuatro commits locales en `feat/issue-14-tanda-1` agrupando permisos, paginación Pedidos/Envíos, adaptador fiscal y documentación de la tanda; sin activar permisos en rutas ni conectar impuestos a ventas, sin stage de `codedb.snapshot`, `docs/evaluacion/cambios-html/` ni push.
