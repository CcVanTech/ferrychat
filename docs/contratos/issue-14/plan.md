---
status: paused
phase: 1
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

**Orden del nuevo frente (1.5–1.8 cumplidos):** 1.5 y 1.6 → 1.7 → 1.8 → 3.5a–d → 3.6. **Estado:** Fase 1 cerrada localmente; plan general pausado a la espera de aprobación para iniciar la Fase 2. Ver [anexo de aceptación y decisiones abiertas](operacion-v1.md). No esperar a la paginación para cerrar la revisión visual de T3.

## Fase 2 · Controles y operación [PENDING · no iniciada, a la espera de aprobación]

| Paso / rama | Depende de | Entrega y prueba de salida |
|---|---|---|
| 2.1 `permisos` | 1.2 | C10: perfiles, excepciones y auditoría. Probar acciones denegadas por API aunque se manipule la UI. |
| 2.2 `agente` | 2.1 | C04: habilitación local y visibilidad; probar migración con y sin cerebro y el apagado con despachos pendientes. |
| 2.3 `privacidad` | 2.1 | C11: inventario de datos, cifrado selectivo, exportación y eliminación. Verificar agregados y ausencia de identificadores residuales. |
| 2.4 `devoluciones` | 2.1 y cierre T3 | C05: devolución manual parcial y total; probar reintentos y concurrencia. |
| 2.5 `cobro-entrega` | 2.4 | C08–09: modalidades, avisos internos y etiquetas; probar abono posterior a una vista previa. |

## Fase 3 · Precios, resultados y operación de listas [PENDING]

| Paso / rama | Depende de | Entrega y prueba de salida |
|---|---|---|
| 3.1 `impuestos` | 1.2, 2.1 | C07: tarifas programadas por artículo y fotografía financiera. Verificar cambio de fecha, redondeo e histórico. |
| 3.2 `costos` | 3.1 | C06b: costo opcional y margen restringido. Sin costo no se inventa rentabilidad. |
| 3.3 `promociones` | 3.2, revisión 1.4 | C06: ampliar 094 con alcance, exclusiones, compatibilidad y topes. Publicar la política junto al selector. |
| 3.4 `resultados` | 2.3–2.5, 3.3 | C15: filtros de pago y saldo, indicadores, canjes y margen. Conciliar ejemplos contra líneas y movimientos. |
| 3.5a `paginacion-pedidos` | 1.7 | O2: consulta y totales en servidor, pie compartido y pruebas con más de 500 pedidos. Independiente de 3.1–3.4. |
| 3.5b `paginacion-envios` | 3.5a | Conservar grupos por día, selección y barra de lote existentes. |
| 3.5c `paginacion-movimientos` | 3.5b | Comprobar filtros combinados, fechas y orden estable. |
| 3.5d `paginacion-inventario` | 3.5c | Comprobar tabla, tarjetas, filtros y cambios de tamaño. |
| 3.6 `lote-pedidos` | 3.5d, 2.1, 2.3 y cierre T3 | O1: selección entre páginas, etiquetas y exportación restringida. Sin cambios masivos de estado. |

## Fase 4 · Campañas [PENDING]

- [ ] 4.1 `feat/14-audiencias` tras 2.3: C14, múltiples segmentos manuales y exclusión de bajas.
- [ ] 4.2 `feat/14-campanas` tras 4.1 y 2.2: C01–02 y C12–13, vista previa e historial simulado. Prueba obligatoria: cero tráfico a Meta.
- [ ] 4.3 Revisar resultados con negocio antes de proponer otra fase. Envío real, Backoffice y [geografía](../../evaluacion/geografia-futura.md) quedan fuera.

## Cómo cerrar cada rama

1. Antes de programar, crear `docs/contratos/issue-14/ramas/<nombre-sin-prefijo>.md` desde la [plantilla](plantilla-rama.md). Registrar SHA base y diferencias respecto de v1. No reescribir un contrato aprobado: enlazar la nueva versión y su motivo.
2. Para migraciones o contratos publicados, completar `spec.md → plan.md → tasks.md → implementación` en `specs/`; enlazar ahí el contrato, sin copiarlo. Para comportamiento nuevo sin esos cambios, spec ligera. Proponer ADR para decisiones difíciles de revertir. Serializar las migraciones sobre la última base integrada.
3. Ejecutar `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, pruebas de Postgres aislado para cambios persistentes y E2E con mocks, permisos y banderas encendidas/apagadas. Probar instalación limpia y actualización. Registrar resultados y limitaciones reales.
4. Revisar diferencias, evidencias, riesgos y reversión antes de integrar. Anotar PR y SHA final al fusionar. No marcar entregado por existir una rama.
