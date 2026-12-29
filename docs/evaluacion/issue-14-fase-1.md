# Issue #14 · Fase 1, cierre local (2026-12-23)

Cierre local de la Fase 1 sobre `feat/issue-14-tanda-1` en `2731e23`, con base de línea `6ac14f3` (`6ac14f3b7074026656be82d0f23327332b8bca41`). Quedan integradas 1.6, 1.7 y 1.8 (merges `e8aa565` y `2731e23`). El paso 1.4 (Stockaldia) queda aplazado, no bloqueante y sin marcar como hecho. No hay ningún paso activo (sin `← CURRENT`). El plan general queda pausado a la espera de aprobación; la Fase 2 está PENDING y no iniciada. La evidencia previa a la integración se registra en las secciones 1.3 a 1.8 y la verificación final de `2731e23` en «Integración y verificación final» (`docs/evidencia/issue-14-fase-1-ejecucion-2026-12-23/informe.md`, local e ignorada, ref:ses_d5ce44703ffet0llgHFg1Gk7yn). Ver [plan por ramas](../contratos/issue-14/plan.md) · [contrato v1](../contratos/issue-14/contrato-v1.md) · [operación v1](../contratos/issue-14/operacion-v1.md) · [informe de brechas](informe-brechas-tanda-1.md) (histórico del 2026-12-22).

Los resultados de cada referencia se reportan por separado; no se suman ni se extrapolan entre ramas o sesiones.

## Resumen de Fase 1

| Paso | Estado al 2026-12-23 | Evidencia / referencia |
|---|---|---|
| 1.1 Acuerdos, propuestas y pendientes | Completado | [plan](../contratos/issue-14/plan.md) |
| 1.2 Línea base: SHA, cambios locales, #15–21, migraciones y pruebas | Completado (1.2A, 1.2B, 1.2C) | Ver detalle abajo |
| 1.3 Revisión de T3 (#18) | **Comprobación automatizada completa**; repetida sobre la integración `2731e23` (suites y E2E). Sin impresión física | Ver detalle abajo y verificación final |
| 1.4 Stockaldia | **Aplazada**: sin ubicación facilitada; no bloquea el resto | Ver detalle abajo |
| 1.5 Inventario de capturas y hoja de contacto | Inventario, hoja local y matriz real de 48 + 72 PNG; **aceptación visual provisional del usuario** | Ver detalle abajo |
| 1.6 `test/14-fechas-envios` | **Integrada** con `e8aa565` (merge de `90a2a0b`); verificada en `2731e23` | Ver detalle abajo |
| 1.7 `fix/14-foco-tarjetas` | **Integrada** con `2731e23` (vía `8734405`, que incluye `41700c8`); matriz previa en copia combinada | Ver detalle abajo |
| 1.8 Tarjetas con checkbox 44 px | **Integrada** con `2731e23` (merge de `8734405`) | Ver detalle abajo |

## Detalle por paso

### 1.2 · Línea base (completada)

- **1.2A — cambios locales y T3** (`ref:ses_d5e57cd06ffej2IRmcfXqgZqom`): las tres protecciones de la revisión de T3 están presentes en el código: la etiqueta no imprime nota, existe el manejo de desborde en impresión y está la barra móvil. Las pruebas de Postgres y los E2E existentes **no se ejecutaron** en esa revisión. #20 (T5 Pipeline) excluye el filtro «con saldo», en línea con la brecha ya anotada en el [informe histórico](informe-brechas-tanda-1.md).
- **1.2B — migraciones y pruebas persistentes** (`ref:ses_d5e57cd01ffeHHC1IDFMi0HrUu`): se revisaron 45 archivos SQL, `journal` y snapshots; las migraciones `0040`–`0044` son aditivas. Observaciones: actualización desde `0039` con datos faltante, `0043` conviene revisar el subtotal negativo, faltan E2E de promociones y el filtro de contactos archivados queda después del límite 200.
- **1.2C — verificación base** (`ref:ses_d5e57ccffffe4oZWFYBdAt1lYA`): `pnpm typecheck`, `pnpm lint`, `pnpm test` y `pnpm build` en verde; 2714 pruebas en 249 archivos. La CI completa (matriz de banderas y E2E) no se corrió.

### 1.3 · T3 (#18) — comprobación automatizada completa (2026-12-23)

**Estado previo (superado):** la revisión estática quedó cubierta en 1.2A (tres protecciones presentes). Faltaba la ejecución contra la app viva y la evidencia de fuga de notas e importes, foco, selección por lotes, impresión y permisos.

**Antes de integrar (ref:ses_d5ce44703ffet0llgHFg1Gk7yn):** comprobación automatizada completa sobre una copia temporal de `6ac14f3` con superpuestos solo los cambios de 1.6 y 1.7. **Copia combinada, no integrada**; el checkout original no se tocó. Repetida sobre `2731e23` en la sección «Integración y verificación final».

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

**Estado inicial (superado por la integración):** implementada solo en el worktree `../14-fechas-envios`, sin commit, stage, push ni integración. La ficha de rama (`../14-fechas-envios/docs/contratos/issue-14/ramas/fechas-envios.md`) se leyó como referencia y no se editó. E2E vivos pendientes; los hallazgos sobre otros arneses y notas de specs son observaciones de esa ficha, no alcance autorizado en esta tanda.

**Integración (2026-12-23):** merge `e8aa565` de `90a2a0b` en `feat/issue-14-tanda-1`; la verificación final está en `2731e23`. **Antes de integrar:** ejecutada en la copia combinada: `e2e-envios` y `e2e-seguimiento-cobro` contra app viva con mocks, salida 0. Las comprobaciones del helper de fechas con `TZ=Asia/Tokyo` y `TZ=America/Los_Angeles` están en 1.3 y en el log de la evidencia. Su ficha de rama se actualiza solo en estado y evidencia, en su propio worktree.

### 1.7 · `fix/14-foco-tarjetas` (`ref:ses_d5e44f067ffefFRhBrI05cNXMv`)

Implementada solo en el worktree `../14-foco-tarjetas`, sin commit, stage, push ni integración. La ficha de rama (`../14-foco-tarjetas/docs/contratos/issue-14/ramas/foco-tarjetas.md`) se leyó como referencia y no se editó. Evidencia sintética local en ese worktree; la matriz de 48 combinaciones reales está pendiente y no se declara conformidad WCAG.

**Integración (2026-12-23):** merge `2731e23` de `8734405` (incluye `41700c8`), sin fusión separada del foco. **Antes de integrar:** ejecutada en la copia combinada: matriz real de 48 PNG de O5 y 72 de temas alternos con foco y selección, y foco alcanzado con Tab real (`:focus-visible`). Contraste de la tinta de foco frente al fondo: mínimo medido 12.98:1 en temas predefinidos capturados; no se midió tema propio ni marca personalizada y no se declara conformidad WCAG. La aceptación visual provisional está en 1.5.

### 1.8 · Tarjetas con checkbox 44 px (integrada)

Casilla de selección arriba a la izquierda, compartida y de 44 px en pantalla, para Envíos, Inventario, catálogo y cajón. Integrada con `2731e23` (merge de `8734405`, `refactor/14-tarjetas-reutilizables`). Verificación previa en copia combinada: unitarias 77/77 focalizadas y 24 combinaciones de casillas con 365 comprobaciones. La verificación final de `2731e23` cubre suites de Postgres, `e2e-envios` y `e2e-pedidos`, sin repetir la medición de casillas. No cierra la Fase 2 ni la autoriza.

## Integración y verificación final (`2731e23`)

Integración local en `feat/issue-14-tanda-1`, con `git merge --no-ff`, sin push:

| Merge | Rama integrada | Padres | Contenido |
|---|---|---|---|
| `e8aa565` · `test(fechas): integrar el calendario del negocio en la primera tanda` | `test/14-fechas-envios` (`90a2a0b`) | `8c3d302`, `90a2a0b` | 1.6: fechas civiles según la zona del negocio en los arneses de Envíos y seguimiento de cobro |
| `2731e23` · `refactor(listado): integrar las tarjetas reutilizables y el foco en la primera tanda` | `refactor/14-tarjetas-reutilizables` (`8734405`), que incluye `41700c8` (foco) | `e8aa565`, `8734405` | 1.7 y 1.8: foco visible en tarjetas y casilla compartida de 44 px |

**Matriz previa a la integración (copia combinada, no integrada):** matriz visual de 48 PNG de O5 y 72 de temas alternos (1.5 y 1.7); 24 combinaciones de casillas con 365 comprobaciones y unitarias 2720/2720 en su copia (1.8); suites `envios` 10/10 y `seguimiento` 4/4; E2E `e2e-envios` y `e2e-seguimiento-cobro`. Evidencia local ignorada: `docs/evidencia/issue-14-fase-1-ejecucion-2026-12-23/informe.md` y `docs/evidencia/issue-14-fase-1-8/informe.md`.

**Ejecución final (`2731e23`, copia limpia con `git archive`, sin `.env` real):** `pnpm typecheck`, `pnpm lint`, `pnpm test` (250 archivos, **2731/2731** pruebas), `pnpm rebrand:check` y `pnpm build` en verde. PostgreSQL 16 efímero y aislado: 45 migraciones y 59 tablas; suites `envios` 10/10 y `seguimiento` 4/4. App local contra mocks: `e2e-envios`, `e2e-seguimiento-cobro` y `e2e-pedidos` (171/171 checks) en verde. La evidencia es local e ignorada: `docs/evidencia/issue-14-integracion-2731e23/informe.md` (ref:ses_d5ca6b986ffecHmCDYq4772XXg).

**Qué no se repitió en la ejecución final:** las matrices visuales de 48 y 72 PNG y las 24 combinaciones de casillas. Su evidencia es la de la matriz previa.

**Límites:** sin impresión física (solo emulación de impresión); sin revisión humana independiente registrada (la aceptación visual de 1.5 es provisional); sin tema propio ni marca personalizada en las matrices; sin conformidad WCAG declarada; sin CI completa ni imagen Docker publicada; la suite `all`, las pruebas de promociones y los permisos de un segundo rol en vivo no se ejecutaron (permisos vía suites con sesión simulada); la actualización de migraciones se probó desde `0039` con datos sintéticos en la verificación previa. Stockaldia (1.4) sigue aplazada y no bloquea.

## Recomendaciones y límites (fuera del alcance autorizado)

- Las observaciones de 1.2B (upgrade desde `0039`, `0043` con subtotal negativo, E2E de promociones, filtro de archivados tras el límite 200), los hallazgos de otros arneses de 1.6 y la revisión visual pendiente de 1.5/1.7 no abren trabajo nuevo por sí solas: requieren aprobación de alcance.
- No se sumaron resultados de ramas ni se cuentan pruebas de worktrees como verificaciones integradas.
- Límites de la ejecución del 2026-12-23: sin impresión física; sin revisión humana registrada en el informe (la aceptación de 1.5 es provisional); sin tema propio ni marca personalizada; Stockaldia aplazada; suite `all`, promociones y CI completa no ejecutadas; la actualización se probó solo desde `0039` con datos sintéticos.
- Este cierre documental no cambia código. La integración sí trajo código, en `e8aa565` y `2731e23`. Los cambios de `docs/negocio/*` que ya existían en el checkout original se consolidaron antes, en los commits documentales previos (`8c3d302` y anteriores), sin push.
