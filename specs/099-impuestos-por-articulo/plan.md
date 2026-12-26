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

## Tanda 5 (base `b180669`): ciclo completo

1. [ADR propuesto](../../docs/adr/0007-fotografia-financiera.md), [modelo](data-model.md) y [contrato interno](contracts/venta.md).
2. API y pestaña de Inventario sujetas a `PEDIDOS`; reutilizar `canConfigure`, sin cambiarlo. Un artículo es una clave fiscal para esta tanda; no hay edición compartida accidental.
3. Cotejar la vista y la confirmación con `venta-fiscal.ts`. La promoción reparte primero; el estimador no toma autoridad sobre los importes 080/094. Guardar solo fotografías concordantes, en el evento de confirmación y en la misma transacción.
4. Verificar casos felices, errores, aislamiento, compatibilidad y concurrencia con Postgres efímero, y el [guion E2E](../../tests/e2e/us-impuestos.md). Sin build global por alcance; no declarar «Hecho» con gates pendientes.

**Puerta previa y posdiseño:** I/III: todas las lecturas y escrituras pasan tenant, no se copia PII. II: no hay dependencias nuevas. IV: confirmación idempotente y atómica, sin nuevos eventos externos. V/IX: verificación focalizada y ejercicio de API/UI local; registrar lo no ejecutado. VI: ciclo completo. VII: propuestas del contador y arquitectura futura documentadas. VIII: solo pedido comercial, no facturador.
