# 099 — Plan (primera entrega)

**Spec**: [spec.md](spec.md) · **Base**: `350dd72`

## Diseño

- `src/lib/impuestos.ts`: módulo puro. Reutiliza `ivaMitadArriba` (`src/lib/promos.ts`) y `fechaCivilEnZona`/`esZonaValida`/`esFechaCivilValida` (`src/lib/fechas.ts`).
- El reparto de descuentos sigue en `promos.ts`; el motor recibe `discountMinor`.
- Comparar días como texto `AAAA-MM-DD`; una zona inválida se rechaza en vez de caer a la zona por defecto.
- Descartado: cambiar `ivaDe` (`src/lib/pedidos.ts`, `Math.round`) o `precioConIva` ahora; tocaría comportamiento desplegado.

## Puerta constitucional

- **I/III**: sin datos ni secretos. Al persistir: `organization_id NOT NULL` y `scoped()`.
- **II**: sin dependencias nuevas.
- **IV**: cálculo determinista.
- **V**: typecheck, lint y pruebas focalizadas. Build no ejecutado en esta entrega (módulo sin consumidores).
- **VI**: ciclo completo; `data-model.md` se escribe antes de cualquier migración.
- **VII**: supuestos F-01 a F-07 visibles.
- **VIII**: solo cálculo de pedidos; no es un facturador.
- **IX**: no aplica hasta conectar.

## Para la siguiente entrega (no autorizada)

1. ADR de fotografía financiera y precedencia de descuentos (propuesto en `docs/contratos/issue-14/decisiones.md`).
2. `data-model.md`: claves, periodos (restricción de no solape en BD) y fotografía por pedido; migración de `taxRateBps` sin inferir exento.
3. Integrar `confirmOrder` y la vista previa de 094 con el mismo cálculo.
