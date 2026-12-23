---
status: in-progress
phase: 2
updated: 2026-12-23
---

# Issue #14 · Plan por ramas

## Goal

Cerrar la primera tanda sin romper instalaciones existentes y entregar por separado controles comerciales, precios, cobros y campañas verificables.

## Context & Decisions

| Decisión | Motivo | Fuente |
|---|---|---|
| Partir de `feat/issue-14-tanda-1`, referencia `c0fafbb` más cambios locales | No confundir lo integrado en la rama con lo publicado | [Inventario inicial](../../evaluacion/epica-14/epica.md) · `ref:ses_d6013e08cffeG1mhXyaDg6IIHo` |
| Extender, no duplicar, promociones y cobro | Ya hay canjes, familias, abonos y seguimiento interno | [094](../../../specs/094-codigos-de-descuento/spec.md) · [095](../../../specs/095-recordatorio-interno-cobro/spec.md) |
| Documentar por rama y conservar el ciclo técnico | Mantener historial de las reglas y compatibilidad de datos | [Decisiones P1–P15](decisiones.md) · [Constitución, VI](../../../.specify/memory/constitution.md) |

**Lectura:** [contrato funcional v1](contrato-v1.md) → [decisiones](decisiones.md) → rama y evidencias. Las ramas siguientes son propuestas, no ramas creadas ni funciones entregadas. Cada nombre de la tabla lleva el prefijo `feat/14-`.

Evidencia y límites del avance: [cierre local de Fase 1](../../evaluacion/issue-14-fase-1.md).

## Fase 1 · Línea base [CERRADA LOCAL]

- [x] 1.1 Separar acuerdos, propuestas y pendientes, con criterios de aceptación.
- [x] 1.2 Fijar el SHA de integración y revisar cambios locales, #15–21, migraciones y pruebas existentes. Base `6ac14f3`; ver [detalle y límites](../../evaluacion/issue-14-fase-1.md).
- [x] **1.3 Localizar la revisión original de T3 o repetirla contra #18. Probar fuga de notas e importes, foco, selección por lotes, impresión y permisos. Documentar qué no se pudo probar físicamente.** Comprobación automatizada completa sobre copia combinada no integrada (`6ac14f3` + 1.6 y 1.7): suites PostgreSQL `envios` 10/10 y `seguimiento` 4/4, E2E `envios` y `seguimiento-cobro` en verde, PDF por emulación de impresión. Límites: sin impresión física; permisos de member y otra organización vía suites con sesión simulada. Evidencia local ignorada: `docs/evidencia/issue-14-fase-1-ejecucion-2026-12-23/informe.md`. Repetida sobre la integración `2731e23`: suites `envios` 10/10 y `seguimiento` 4/4, E2E `envios`, `seguimiento-cobro` y `pedidos` en verde; sin impresión física.
- [ ] 1.4 Identificar el repositorio y revisión de Stockaldia si se facilitan. Comparar alcance, vigencia, cálculo y pruebas antes de reutilizar nada. No bloquear el resto de la tanda por esta referencia. Aplazada sin ubicación; no bloqueante, no realizada.
- [x] 1.5 `test/14-matriz-tarjetas`: inventariar capturas y preparar hoja de contacto local. No depende de Stockaldia. Inventario y hoja local `docs/evidencia/hoja-contacto-issue-14-o5-2026-12-23.html` listos; matriz real de 48 PNG de O5 y 72 de temas alternos. **Aceptación visual provisional del usuario**; el informe no registra revisión humana independiente.
- [x] 1.6 `test/14-fechas-envios`: reproducir el desfase de medianoche y unificar el calendario del arnés con el de la organización. Independiente de 1.5. Integrada con `e8aa565` (merge de `90a2a0b`). Verificada en `2731e23`: E2E `envios` y `seguimiento-cobro` en verde con app viva y mocks.
- [x] 1.7 `fix/14-foco-tarjetas`: medir alcance y contraste, probar anillo local y repetir la matriz antes de plantear cambios globales. Integrada con `2731e23` (vía `8734405`, que incluye `41700c8`). Matriz previa en copia combinada: 48 PNG de O5 y 72 de temas alternos con foco y selección; contraste mínimo medido 12.98:1 en temas predefinidos capturados; sin declarar conformidad WCAG.
- [x] **1.8 Estandarizar las tarjetas con checkbox arriba a la izquierda, compartido y de 44 px, y verificarlo.** Integrada con `2731e23` (merge de `8734405`). Sin paso activo.

**Orden del nuevo frente (1.5–1.8 cumplidos):** 1.5 y 1.6 → 1.7 → 1.8 → 3.5a–d → 3.6. **Estado:** Fase 1 cerrada localmente; tras aprobación se integró un bloque parcial de Fase 2/3 en la tanda 1 (commits `ee54d95`, `63ef39e`, `f32d488`, `660f8cb`, `3014524`). Ver [anexo de aceptación y decisiones abiertas](operacion-v1.md). No esperar a la paginación para cerrar la revisión visual de T3.

## Coordinación en paralelo [IN PROGRESS · integración local parcial]

| Frente | Spec | Alcance en esta tanda | Estado / límite |
|---|---|---|---|
| A `permisos` | [098](../../../specs/098-permisos-por-perfiles/tasks.md) | Motor puro, puerto, diagnóstico, esquema y migraciones `0045`/`0046`, contratos, ADR 0005 y pruebas; tanda 3A: migración 2.1.4, gestión owner-only, rutas `/api/settings/team/permisos/**`, panel de equipo y cargador 2.1.5 preparatorio con vista previa marcada «prevista» y aviso persistente | Integrado parcial en `660f8cb` y 3A local; **ninguna ruta de negocio aplica permisos ni cambia accesos activos** (no restringe ventas, cobros ni inventario). Pendientes: 2.1.5 real en rutas/filtrado, 2.1.6, 2.1.7, 2.1.8/2.1.9 en UI/E2E y 2.1.10; D-4/D-5/D-10 y cambios activos de sesión/identidad ([ficha](ramas/permisos.md#integración-en-la-tanda-1-2026-12-23)) |
| B `impuestos` | [099](../../../specs/099-impuestos-por-articulo/spec.md) | Motor fiscal puro por artículo/línea, contrato y pruebas; adaptador puro `venta-fiscal` de 3.1 | Integrado como copia en `f32d488` y adaptador local sin consumidores; no conecta a ventas ni cambia la fiscalidad aplicada; ADR de fotografía y F-01–F-07 pendientes ([ficha](ramas/impuestos.md)) |
| F `paginación Pedidos/Envíos` | [102](../../../specs/102-paginacion-pedidos-y-envios/spec.md) | 3.5a–b: filtros, orden y totales en servidor, `ref` con corte, pie compartido y compatibilidad de cursor/legado | Implementado en local (sin commit); PostgreSQL 16 aislado: `pedidos-paginacion` 2/2 con 551 pedidos, `paginacion-envios` 1/1 con 531 envíos, `envios` 10/10; **smoke UI/E2E pendiente** ([ficha](ramas/paginacion-pedidos-envios.md)) |
| C `selección derecha` | Selección en esquina derecha | Selección en Inventario, Envíos, catálogo/cajón y reutilización en Campañas | Integrado en `63ef39e` desde instantánea aislada de `refactor/14-seleccion-esquina` ([ficha](ramas/seleccion-esquina.md)) |
| D `campañas simuladas` | [100](../../../specs/100-campanas-simuladas/spec.md) | Prototipo público `/demo/campanas` y `/campaigns` autenticada en `AppShell`; menú Campañas condicionado a mocks | Integrado en `ee54d95`; candado antes del login corregido en `3014524`; solo simulación, cero envíos ([ficha](ramas/campanas.md)) |
| E `navegación` | [101](../../../specs/101-navegacion-por-areas/spec.md) | Menú por áreas, IA por interruptor real del agente, Campañas solo con simulación, Administración con Ajustes al final y camino desde Ajustes | Integrado en `ee54d95`; pruebas de combinaciones y verificación viva en `/tmp/ferrychat-issue14-evidence` |

**Límites y pendientes de la tanda:** la Fase 2.2 no está iniciada; los cambios activos de identidad/permisos se dejan fuera hasta resolver D-4, D-5 y D-10; impuestos no se conecta a ventas ni cambia la fiscalidad aplicada; Campañas es simulación sin envío real; paginación 3.5a–b está en local con smoke UI/E2E pendiente. La verificación final se hizo en copia aislada sin `.env` real con Postgres 16 Docker desechable (ver [verificación tanda 3](../../evaluacion/issue-14-tanda-3.md) y fichas). No hay PR ni push.

## Fase 2 · Controles y operación [IN PROGRESS · solo 2.1 parcial]

| Paso / rama | Depende de | Entrega y prueba de salida |
|---|---|---|
| 2.1 `permisos` | 1.2 | Motor, puerto, diagnóstico, esquema y migraciones integrados; 2.1.4–2.1.10 pendientes. Las rutas activas y el cierre HTTP de organización quedan fuera hasta decidir D-4/D-5/D-10. |
| 2.2 `agente` | 2.1 | C04: habilitación local y visibilidad; probar migración con y sin cerebro y el apagado con despachos pendientes. |
| 2.3 `privacidad` | 2.1 | C11: inventario de datos, cifrado selectivo, exportación y eliminación. Verificar agregados y ausencia de identificadores residuales. |
| 2.4 `devoluciones` | 2.1 y cierre T3 | C05: devolución manual parcial y total; probar reintentos y concurrencia. |
| 2.5 `cobro-entrega` | 2.4 | C08–09: modalidades, avisos internos y etiquetas; probar abono posterior a una vista previa. |

**Bloque de integración local (2026-12-23):** rama `feat/issue-14-tanda-1`; commits `ee54d95`, `63ef39e`, `f32d488`, `660f8cb` y `3014524`; documentación en el commit siguiente. Sin stage/commit ajeno; `codedb.snapshot` y `docs/evaluacion/cambios-html/` permanecen sin rastrear.

## Fase 3 · Precios, resultados y operación de listas [PARCIAL: motor 3.1 integrado]

| Paso / rama | Depende de | Entrega y prueba de salida |
|---|---|---|
| 3.1 `impuestos` | 1.2, 2.1 | Motor fiscal puro, contrato y pruebas integrados en `f32d488`; adaptador puro `venta-fiscal` añadido en local (sin consumidores). Sin conexión a ventas, UI ni cambio de fiscalidad aplicada. La conexión a pedidos queda pendiente tras permisos (2.1, C10). |
| 3.2 `costos` | 3.1 | C06b: costo opcional y margen restringido. Sin costo no se inventa rentabilidad. |
| 3.3 `promociones` | 3.2, revisión 1.4 | C06: ampliar 094 con alcance, exclusiones, compatibilidad y topes. Publicar la política junto al selector. |
| 3.4 `resultados` | 2.3–2.5, 3.3 | C15: filtros de pago y saldo, indicadores, canjes y margen. Conciliar ejemplos contra líneas y movimientos. |
| 3.5a `paginacion-pedidos` | 1.7 | O2: consulta y totales en servidor, pie compartido y pruebas con más de 500 pedidos. Implementada en local sobre `0390a0e` (spec 102, 551 pedidos en Postgres aislado); smoke UI/E2E pendiente. Independiente de 3.1–3.4. |
| 3.5b `paginacion-envios` | 3.5a | Conservar grupos por día, selección y barra de lote existentes. Implementada en local con Pedidos (531 envíos en Postgres aislado); smoke UI/E2E pendiente. |
| 3.5c `paginacion-movimientos` | 3.5b | Comprobar filtros combinados, fechas y orden estable. |
| 3.5d `paginacion-inventario` | 3.5c | Comprobar tabla, tarjetas, filtros y cambios de tamaño. |
| 3.6 `lote-pedidos` | 3.5d, 2.1, 2.3 y cierre T3 | O1: selección entre páginas, etiquetas y exportación restringida. Sin cambios masivos de estado. |

## Fase 4 · Campañas [PARCIAL: simulación integrada]

- [ ] 4.1 `feat/14-audiencias` tras 2.3: C14, múltiples segmentos manuales y exclusión de bajas. Prototipo simulado de audiencias integrado en `ee54d95` y `63ef39e`.
- [ ] 4.2 `feat/14-campanas` tras 4.1 y 2.2: C01–02 y C12–13, vista previa e historial simulado. Prototipo simulado integrado en `/demo/campanas` y `/campaigns` (spec 100), sin envío real ni tráfico a Meta.
- [ ] 4.3 Revisar resultados con negocio antes de proponer otra fase. Envío real, Backoffice y [geografía](../../evaluacion/geografia-futura.md) quedan fuera.

## Tanda 4 · Integración local [PARCIAL]

- **108 `paginacion-inventario-movimientos`:** [spec](../../../specs/108-paginacion-inventario-movimientos/spec.md) (3.5c–d): paginación real de Inventario y Movimientos en servidor, filtros, orden, totales y referencia estable reutilizada de [102](../../../specs/102-paginacion-pedidos-y-envios/spec.md); sin migración. Pruebas Postgres aislado en local; smoke UI/E2E pendiente.
- **109 `devoluciones`:** [spec](../../../specs/109-devoluciones-manuales/spec.md), [contrato](../devoluciones/contrato-v1.md) y [ficha de rama](ramas/devoluciones.md) (2.4/C05). Motor puro, tablas/DTO/API/UI, auditoría/eventos y guarda de `anularAbono`; migración aditiva [`0048_next_gabe_jones`](../../../drizzle/0048_next_gabe_jones.sql). C05 tiene pendiente el **E2E de C05 con app viva/mocks**; los **permisos efectivos** siguen en 2.1/098 (C05 usa owner/admin con `canConfigure`).
- **110 `modulo-agente-ia`:** [spec](../../../specs/110-modulo-agente-ia/spec.md) (2.2/C04/P4): habilitación comercial local, activación y Bandeja manual; migración aditiva [`0047_agente_ia_modulo`](../../../drizzle/0047_agente_ia_modulo.sql) con backfill de instalaciones activas; [ADR 0006](../../adr/0006-habilitacion-local-agente-ia.md) **propuesto**, pendiente de aceptar. Verificación independiente pendiente.
- **Límites de la tanda 4:** la demo 3100 tiene aplicada **0047** y **no** 0048; **0048 (devoluciones) solo se aplicó y verificó en PostgreSQL 16 efímero de pruebas**, nunca en la BD real ni en la demo. Mientras falte 0048, C05 detecta la tabla ausente y se mantiene oculta/404 sin romper la demo; aplicar 0048 exige autorización. Pendientes: E2E de C05, permisos efectivos en rutas y resto de 2.1/098, verificación independiente de 110. `codedb.snapshot` y `docs/evaluacion/cambios-html/` permanecen sin rastrear; sin push ni PR.

## Cómo cerrar cada rama

1. Antes de programar, crear `docs/contratos/issue-14/ramas/<nombre-sin-prefijo>.md` desde la [plantilla](plantilla-rama.md). Registrar SHA base y diferencias respecto de v1. No reescribir un contrato aprobado: enlazar la nueva versión y su motivo.
2. Para migraciones o contratos publicados, completar `spec.md → plan.md → tasks.md → implementación` en `specs/`; enlazar ahí el contrato, sin copiarlo. Para comportamiento nuevo sin esos cambios, spec ligera. Proponer ADR para decisiones difíciles de revertir. Serializar las migraciones sobre la última base integrada.
3. Ejecutar `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, pruebas de Postgres aislado para cambios persistentes y E2E con mocks, permisos y banderas encendidas/apagadas. Probar instalación limpia y actualización. Registrar resultados y limitaciones reales.
4. Revisar diferencias, evidencias, riesgos y reversión antes de integrar. Anotar PR y SHA final al fusionar. No marcar entregado por existir una rama.
