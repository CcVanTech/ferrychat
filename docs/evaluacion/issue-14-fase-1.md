# Issue #14 · Fase 1, cierre documental parcial (2026-12-23)

Estado documentado sobre `feat/issue-14-tanda-1`, base `6ac14f3` (`6ac14f3b7074026656be82d0f23327332b8bca41`). No cierra la fase ni autoriza la Fase 2: la única tarea en curso (`← CURRENT`) es 1.8 (estandarizar tarjetas; sin código ni rama todavía). La evidencia de ejecución del 2026-12-23 se registra en las secciones 1.3 a 1.7 (`docs/evidencia/issue-14-fase-1-ejecucion-2026-12-23/informe.md`, local e ignorada, ref:ses_d5ce44703ffet0llgHFg1Gk7yn). Ver [plan por ramas](../contratos/issue-14/plan.md) · [contrato v1](../contratos/issue-14/contrato-v1.md) · [operación v1](../contratos/issue-14/operacion-v1.md) · [informe de brechas](informe-brechas-tanda-1.md) (histórico del 2026-12-22).

Los resultados de cada referencia se reportan por separado; no se suman ni se extrapolan entre ramas o sesiones.

## Resumen de Fase 1

| Paso | Estado al 2026-12-23 | Evidencia / referencia |
|---|---|---|
| 1.1 Acuerdos, propuestas y pendientes | Completado | [plan](../contratos/issue-14/plan.md) |
| 1.2 Línea base: SHA, cambios locales, #15–21, migraciones y pruebas | Completado (1.2A, 1.2B, 1.2C) | Ver detalle abajo |
| 1.3 Revisión de T3 (#18) | **Comprobación automatizada completa** sobre copia combinada no integrada; sin impresión física | Ver detalle abajo |
| 1.4 Stockaldia | **Aplazada**: sin ubicación facilitada; no bloquea el resto | Ver detalle abajo |
| 1.5 Inventario de capturas y hoja de contacto | Inventario, hoja local y matriz real de 48 + 72 PNG; **aceptación visual provisional del usuario** | Ver detalle abajo |
| 1.6 `test/14-fechas-envios` | Ejecutada en copia combinada, **no integrada** | Ver detalle abajo |
| 1.7 `fix/14-foco-tarjetas` | Ejecutada en copia combinada, **no integrada** | Ver detalle abajo |
| 1.8 Tarjetas con checkbox 44 px | **Pendiente · ← CURRENT** (sin código ni rama) | Ver detalle abajo |

## Detalle por paso

### 1.2 · Línea base (completada)

- **1.2A — cambios locales y T3** (`ref:ses_d5e57cd06ffej2IRmcfXqgZqom`): las tres protecciones de la revisión de T3 están presentes en el código: la etiqueta no imprime nota, existe el manejo de desborde en impresión y está la barra móvil. Las pruebas de Postgres y los E2E existentes **no se ejecutaron** en esa revisión. #20 (T5 Pipeline) excluye el filtro «con saldo», en línea con la brecha ya anotada en el [informe histórico](informe-brechas-tanda-1.md).
- **1.2B — migraciones y pruebas persistentes** (`ref:ses_d5e57cd01ffeHHC1IDFMi0HrUu`): se revisaron 45 archivos SQL, `journal` y snapshots; las migraciones `0040`–`0044` son aditivas. Observaciones: actualización desde `0039` con datos faltante, `0043` conviene revisar el subtotal negativo, faltan E2E de promociones y el filtro de contactos archivados queda después del límite 200.
- **1.2C — verificación base** (`ref:ses_d5e57ccffffe4oZWFYBdAt1lYA`): `pnpm typecheck`, `pnpm lint`, `pnpm test` y `pnpm build` en verde; 2714 pruebas en 249 archivos. La CI completa (matriz de banderas y E2E) no se corrió.

### 1.3 · T3 (#18) — comprobación automatizada completa (2026-12-23)

**Estado previo (superado):** la revisión estática quedó cubierta en 1.2A (tres protecciones presentes). Faltaba la ejecución contra la app viva y la evidencia de fuga de notas e importes, foco, selección por lotes, impresión y permisos.

**Actualización (ref:ses_d5ce44703ffet0llgHFg1Gk7yn):** comprobación automatizada completa sobre una copia temporal de `6ac14f3` con superpuestos solo los cambios de 1.6 y 1.7. **Copia combinada, no integrada**; el checkout original no se tocó.

- Suites PostgreSQL sobre BD con 45 migraciones: `envios` 10/10 y `seguimiento` 4/4.
- Migración limpia y actualización desde `0039` con datos sintéticos (BD aparte); reejecución estable.
- E2E `envios` y `seguimiento-cobro` contra app viva con mocks, salida 0: notas privadas e importes fuera de la etiqueta, paginado en PDF, foco con Tab y Mayús+Tab a 390/360/320 px, barra de lote en su ranura y regresión de Pedidos.
- PDF extraídos con `pdftotext`: sin coincidencias de la nota privada.
- Sin cookie, las rutas de pedidos, ajustes de impresión y envíos responden 401.

**Límites:** sin impresión física (solo emulación de impresión); permisos de member, otra organización y bandera apagada vía suites con sesión simulada, no con un segundo rol en vivo; la suite `all`, las de promociones y la CI completa no se ejecutaron.

### 1.4 · Stockaldia

No se facilitó ubicación del repositorio ni revisión. No se reutilizó nada y la referencia **no bloquea** el resto de la tanda, conforme al plan.

### 1.5 · Matriz de tarjetas (`ref:ses_d5e4f97dfffeFcZ6aF3Lrub6h5`)

Inventario y hoja de contacto local en `docs/evidencia/hoja-contacto-issue-14-o5-2026-12-23.html` (no versionable: `docs/evidencia/` está ignorada por `.gitignore`). Cubre las 48 combinaciones de O5 más 12 extras anteriores al cambio de foco.

**Estado previo (superado):** la revisión visual real estaba pendiente y no se reutilizaban capturas previas al código medido.

**Actualización (2026-12-23):** matriz real de 48 PNG de O5 (3 pantallas × 2 anchos × 2 temas × 4 estados) y 72 PNG de temas alternos, capturadas con la app local (BD `cap_*`, sin modificar fuentes), con índice HTML y 120/120 enlaces relativos comprobados. **Aceptación visual provisional confirmada por el usuario**; el informe no registra revisión humana independiente. No hay capturas de tema propio ni de marca personalizada.

### 1.6 · `test/14-fechas-envios` (`ref:ses_d5e4aa82dffen080eD4kwAI9rt`)

Implementada solo en el worktree `../14-fechas-envios`, sin commit, stage, push ni integración. La ficha de rama (`../14-fechas-envios/docs/contratos/issue-14/ramas/fechas-envios.md`) se leyó como referencia y no se editó. E2E vivos pendientes; los hallazgos sobre otros arneses y notas de specs son observaciones de esa ficha, no alcance autorizado en esta tanda.

**Actualización (2026-12-23):** ejecutada en la copia combinada, **no integrada**: `e2e-envios` y `e2e-seguimiento-cobro` contra app viva con mocks, salida 0. Las comprobaciones del helper de fechas con `TZ=Asia/Tokyo` y `TZ=America/Los_Angeles` están en 1.3 y en el log de la evidencia. Su ficha de rama se actualiza solo en estado y evidencia, en su propio worktree.

### 1.7 · `fix/14-foco-tarjetas` (`ref:ses_d5e44f067ffefFRhBrI05cNXMv`)

Implementada solo en el worktree `../14-foco-tarjetas`, sin commit, stage, push ni integración. La ficha de rama (`../14-foco-tarjetas/docs/contratos/issue-14/ramas/foco-tarjetas.md`) se leyó como referencia y no se editó. Evidencia sintética local en ese worktree; la matriz de 48 combinaciones reales está pendiente y no se declara conformidad WCAG.

**Actualización (2026-12-23):** ejecutada en la copia combinada, **no integrada**: matriz real de 48 PNG de O5 y 72 de temas alternos con foco y selección, y foco alcanzado con Tab real (`:focus-visible`). Contraste de la tinta de foco frente al fondo: mínimo medido 12.98:1 en temas predefinidos capturados; no se midió tema propio ni marca personalizada y no se declara conformidad WCAG. La aceptación visual provisional está en 1.5.

### 1.8 · Tarjetas con checkbox 44 px (← CURRENT)

Estandarizar las tarjetas de lista con un checkbox de selección arriba a la izquierda, compartido y de 44 px, y verificarlo. Sin código ni rama creada todavía; no cierra la fase ni autoriza la Fase 2.

## Recomendaciones y límites (fuera del alcance autorizado)

- Las observaciones de 1.2B (upgrade desde `0039`, `0043` con subtotal negativo, E2E de promociones, filtro de archivados tras el límite 200), los hallazgos de otros arneses de 1.6 y la revisión visual pendiente de 1.5/1.7 no abren trabajo nuevo por sí solas: requieren aprobación de alcance.
- No se sumaron resultados de ramas ni se cuentan pruebas de worktrees como verificaciones integradas.
- Límites de la ejecución del 2026-12-23: sin impresión física; sin revisión humana registrada en el informe (la aceptación de 1.5 es provisional); sin tema propio ni marca personalizada; Stockaldia aplazada; suite `all`, promociones y CI completa no ejecutadas; la actualización se probó solo desde `0039` con datos sintéticos.
- Esta fase no cambió código. Los cambios de `docs/negocio/*` que ya existían en el checkout original se consolidan en el commit documental de esta fase, sin push.
