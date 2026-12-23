# Rama: feat/14-impuestos · Fase 3 (3.1), contrato fiscal y motor puro

- **Estado, fecha, responsable, SHA base y rama destino:** implementada sin commit, 2026-12-23, agente `coder`; base `350dd72`, destino `feat/issue-14-tanda-1`. Sin stage, merge ni push.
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
