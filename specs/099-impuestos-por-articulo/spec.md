# 099 — Impuestos por artículo

- **Rama**: `feat/14-impuestos` · **Base**: `350dd72` · **Fecha**: 2026-12-23
- **Estado**: motor puro integrado; tanda 5 autorizada para configuración y cotejo comercial sin activar reglas fiscales pendientes.
- **Carril constitucional**: ciclo completo, porque el conjunto requiere modelo de datos.
- **Contrato**: [`docs/contratos/impuestos/contrato-v1.md`](../../docs/contratos/impuestos/contrato-v1.md). Origen: #14, C03/C07.

## Problema

Hoy cada artículo tiene una sola tasa (`taxRateBps`): no se puede programar un cambio, `null` no distingue exento de «sin clasificar», y la fotografía del pedido no dice qué tratamiento se aplicó.

## Historias

1. **Programar** (P1): como administrador, programo una tarifa desde un día civil, sin solapes y sin tocar ventas pasadas.
2. **Calcular** (P1): como operador, veo por línea base, descuento, impuesto y total que suman exactamente el documento.
3. **Conservar** (P1): como responsable, reimprimo o devuelvo una venta con sus importes originales, y un borrador desactualizado me pide revisión.

## Requisitos

- **RF-01** Periodos `[desde, hasta)` por día civil de la organización, sin solapes por clave fiscal.
- **RF-02** Exento y tarifa 0 distintos; sin clasificación o sin tarifa vigente se rechaza.
- **RF-03** Descuento por línea antes del impuesto.
- **RF-04** Unidades menores enteras, redondeo documentado, totales iguales a la suma de líneas.
- **RF-05** Fotografía versionada, independiente de cambios posteriores; no se rellenan históricos desconocidos.
- **RF-06** Sin país, moneda, tarifa ni zona fijos.

## Criterios de éxito (primera entrega)

- **CE-01** 148,50 con 15 %/0 % y 151,20 al regir 18 %.
- **CE-02** Frontera de medianoche en dos zonas, solapes, huecos, redondeo y límites cubiertos en `tests/unit/impuestos.test.ts`.
- **CE-03** Ningún código de producción importa el motor.

## Tanda 5 — aceptación

- El dueño o administrador configura la zona tributaria del negocio y vigencias por artículo en Inventario. Los miembros pueden leer, pero no escribir; `PEDIDOS` apagado devuelve 404. Solapes, fechas inválidas, tarifas incoherentes y ediciones desactualizadas se rechazan sin guardar.
- Todos los artículos sin periodos conservan el camino 080/094, incluido `null` sin IVA. Si alguno usa periodos, se exige configuración explícita vigente en cada línea. Se ve el resultado estimado, incluido el descuento repartido antes del IVA.
- Un pedido con configuración explícita solo se confirma tras revisar una vista vigente, y solo si coincide en tasas e importes con 080/094. Si no, permanece borrador, sin descontar stock ni consumir canje. La estimación nunca cambia el monto de venta.
- Cada confirmación concordante guarda una fotografía propia. La lectura de confirmaciones pasadas no toca el catálogo fiscal actual. Históricos previos siguen sin fotografía.

## Fuera de alcance

Aplicar F-01–F-07 como política tributaria, facturar, FX, devoluciones parciales, cambios de cobro, contraentrega, perfiles y autorización compartida.

## Pendiente

Propuestas F-01 a F-07 del contrato (contador). Producto: clave compartida o una por artículo; quién programa; corrección de un periodo ya usado.
