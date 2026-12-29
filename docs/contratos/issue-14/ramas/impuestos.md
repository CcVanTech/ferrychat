# Rama: feat/14-impuestos · Fase 3 (3.1), contrato fiscal y motor puro

- **Estado, fecha, responsable, SHA base y rama destino:** integrada en `feat/issue-14-tanda-1` en el commit `f32d488`, 2026-12-23, agente `coder`; copia exacta de `../14-impuestos` (lectura), base `350dd72`. Sin PR ni push; sin conectar a ventas.
- **Issue, contrato y versión, IDs de criterios, spec y ADR:** #14; C03/C07 del [contrato funcional v1](../contrato-v1.md); [contrato fiscal v1](../../impuestos/contrato-v1.md); [spec 099](../../../../specs/099-impuestos-por-articulo/spec.md). ADR de fotografía financiera pendiente.
- **Antes → después; motivo y alternativa descartada:** una tasa fija por artículo → motor con periodos por día civil, exento distinto de 0 y fotografía versionada. Se descartó duplicar la aritmética o el reparto de 094 y modificar ya `ivaDe`/`precioConIva`.
- **Alcance excluido y decisiones pendientes:** sin conexión a producción, schema, migraciones, rutas ni UI. Dependencia 3.1 sobre 1.2 y 2.1 del plan: solo afecta a la integración, no al motor. F-01 a F-07 del contrato; clave fiscal compartida o por artículo.
- **Datos y migración:** ninguna. No se infiere exento desde `taxRateBps: null` ni se rellenan históricos. Reversión: borrar los archivos de la rama.
- **Entradas, salidas, errores, permisos, eventos y consumidores afectados:** ver contrato fiscal; ningún consumidor, permiso ni evento cambia.

| Criterio | Dado / cuando / entonces | Prueba y evidencia | Resultado y fecha |
|---|---|---|---|
| C07 ejemplo | 100/50, 10 %, 15 %/0 % → 148,50; con 18 % → 151,20 y la fotografía previa pide revisión | `tests/unit/impuestos.test.ts` | ✓ 2026-12-23 |
| Vigencia | Medianoche local, fin excluido, huecos, solapes, zona inválida | ídem | ✓ 2026-12-23 |
| Tratamientos | Exento ≠ 0; sin clasificar se rechaza | ídem | ✓ 2026-12-23 |
| Redondeo | Mitad arriba por línea, suma exacta, límite seguro | ídem | ✓ 2026-12-23 |
| Histórico | Estable ante mutaciones y serialización; detecta alteración | ídem | ✓ 2026-12-23 (en memoria; sin persistencia) |
| Robustez (QA) | Datos corruptos → `false`; periodo, tratamiento o instante ausentes → error tipado; cambio de clave o foto que no cuadra → revisión | ídem | ✓ 2026-12-23 |

## Cierre

Comandos: `pnpm install --frozen-lockfile --prefer-offline`; `pnpm typecheck` ✓; `pnpm exec eslint src/lib/impuestos.ts tests/unit/impuestos.test.ts` ✓; `vitest run` de `impuestos`, `promociones`, `fechas` y `guardarrail-fechas`: 87/87 ✓ (60 de impuestos). No se ejecutaron la suite completa, `pnpm build` ni E2E. Sin uso de BD ni credenciales. Pendiente al integrar: añadir 099 a `specs/README.md` y enlazar esta ficha desde el plan de #14.

## Integración en la tanda 1 (2026-12-23)

- Copia exacta de los 7 archivos de `../14-impuestos` (lectura) en `feat/issue-14-tanda-1`, commit `f32d488` (`feat(impuestos): portar el motor fiscal por artículo y su contrato`), previa verificación de hashes e identidad byte a byte de los archivos copiados.
- Sin conexión a ventas, pedidos, inventario, API ni UI; no cambia la política tributaria ni añade migraciones. `specs/README.md` índice actualizado en el commit de documentación posterior.
- Verificación real en copia aislada sin `.env` (commit de la tanda): suite completa 258 archivos, 2890 pruebas pasan y 6 omitidas (incluye `impuestos.test.ts`: 60); focalizadas de impuestos/promociones/fechas/guardarraíl: 87/87; `typecheck`, `lint` y `build` en verde.
- Límites: sin E2E de impuestos porque el motor no está conectado a ninguna superficie; ADR de fotografía financiera y decisiones F-01–F-07 siguen pendientes.

## Adaptación a ventas 3.1 (2026-12-23)

- **Estado, base y alcance:** adaptador puro nuevo `src/lib/venta-fiscal.ts` con pruebas `tests/unit/venta-fiscal.test.ts`, sobre `feat/issue-14-tanda-1` base `0390a0e`; sin tocar pedidos, listados, tipos comunes, BD, esquema, índices, rutas, UI ni otros archivos. Sin consumidores en producción ni conexión a ventas.
- **Qué hace:** adapta `LineaVentaFiscal` (campos de las líneas de pedido y clave fiscal explícita) y descuentos ya repartidos (snapshot `lineDiscountMinor` o `cotizarPromo` de 094) a `LineaFiscal` y llama a `calcularFiscal`. Previsualiza con `previsualizarVentaFiscal`, coteja contra importes registrados con `cotejarVentaFiscal` y detecta borradores desactualizados con `revisarBorradorVentaFiscal` reutilizando `fotografiaCuadra`/`requiereRevision`. No duplica el motor ni el reparto de promociones.
- **Reglas explícitas:** `taxRateBps: null` no se infiere como `exento` ni como 0; la clasificación y los periodos son explícitos y no hay moneda, zona, fecha ni tarifa por defecto. No aplica los supuestos pendientes F-01–F-07. El descuento ausente en snapshot anterior a 094 se lee 0 como en el modelo existente.
- **Pruebas:** `tests/unit/venta-fiscal.test.ts` cubre el ejemplo C07 (148,50 → 151,20), descuentos porcentuales y fijos prorrateados de 094, rechazo de mezclas y descuentos ajenos, tratamientos, entradas explícitas, cotejo de totales/líneas/moneda/foto corrupta, borrador desactualizado y conservación histórica.

| Criterio de la adaptación | Dado / cuando / entonces | Prueba y evidencia | Resultado y fecha |
|---|---|---|---|
| Ejemplo y descuentos | Líneas 100/50 con 10 % repartido por `cotizarPromo` → 148,50; al 18 % → 151,20 | `tests/unit/venta-fiscal.test.ts` | ✓ 2026-12-23 |
| Explícito vs. fiscal | `taxRateBps: null` con clave gravada calcula impuesto; sin clave o precio `null` se rechaza; sin contexto no hay defaults | ídem | ✓ 2026-12-23 |
| Cotejo e inconsistencias | Snapshot confirmado coincide; totales, moneda, líneas alteradas/faltantes/sobrantes, duplicadas o foto corrupta se detectan | ídem | ✓ 2026-12-23 |
| Borrador e histórico | Cambio de tarifa pide revisión; sin foto previa queda `sin_fotografia`; foto histórica serializada cuadra y conserva importes | ídem | ✓ 2026-12-23 |

Comandos: `pnpm exec tsc --noEmit --pretty false` ✓; `pnpm exec eslint src/lib/venta-fiscal.ts tests/unit/venta-fiscal.test.ts` ✓; `pnpm exec vitest run tests/unit/venta-fiscal.test.ts tests/unit/impuestos.test.ts tests/unit/promociones.test.ts --minWorkers=1 --maxWorkers=2` → 91/91 ✓ (3 archivos; 16 de venta-fiscal). Sin `pnpm build`, suite completa, E2E, servicios ni `.env` real. Límites: el adaptador aún no tiene consumidor; conectar pedidos/UI y persistir la fotografía siguen pendientes, igual que el ADR de fotografía financiera y F-01–F-07.

## Tanda 5 · 3.1 (base `b180669`, rama `feat/14-t5-impuestos`)

- **Inventario → artículo → Impuestos**: dueño/admin guarda zona tributaria del negocio y vigencias de ese artículo; cualquier miembro puede leer. Zona IANA explícita; fin excluido; tarifa 0 y exento distintos; nunca se deduce exención de un dato anterior. API interna bajo `PEDIDOS`: [`GET/PUT /api/inventory/:id/impuestos`](../../../../specs/099-impuestos-por-articulo/contracts/venta.md).
- **Pedido → Estimación tributaria**: usa los descuentos que ya reparte 094, compara la fotografía de 099 con las tasas e importes comerciales y exige revisión antes de confirmar. Si no coincide, no confirma ni deja movimientos/canjes. Pedidos sin vigencias explícitas mantienen la conducta anterior; los históricos no se rellenan.
- **Persistencia**: [`0049_impuestos_por_articulo.sql`](../../../../drizzle/0049_impuestos_por_articulo.sql) generada por Drizzle. [Modelo](../../../../specs/099-impuestos-por-articulo/data-model.md) y [ADR 0007 propuesto](../../../adr/0007-fotografia-financiera.md). Cada ciclo conserva su fotografía en el evento de confirmación. Desactivar `PEDIDOS` o volver a un lector anterior conserva datos; no se revierten con SQL destructivo.
- **Integración futura**: `src/server/orders/{devoluciones,pagos}.ts` y `/imprimir/etiquetas` siguen sujetos al contrato comercial existente. Para un documento que necesite desglose histórico por ciclo, el punto de lectura es `fiscal.historial`; no debe volver a consultar tarifas. La API de edición usa `canConfigure` sin modificar la autorización compartida; el reemplazo por perfiles queda para su propia tanda. F-01–F-07, autoridad del cálculo fiscal y facturación siguen pendientes.
- **Verificación 2026-12-23**: `pnpm typecheck`, 159 pruebas focalizadas, ESLint focalizado y [E2E de impuestos](../../../../tests/e2e/us-impuestos.md) con Playwright y Postgres 16 efímero en puertos dedicados. Verificados: 148,50 confirmado y preservado tras 151,20, cancelación/reapertura por ciclo, incoherencias sin cambiar stock ni canje, conflicto en ediciones simultáneas y 404 entre organizaciones. Migración `0048 → 0049` y reaplicación con filas sintéticas preservaron importes y nulos. No se ejecutó build global por alcance.
