# 117 — Política pura de promociones (C06 / C06b)

**Estado:** propuesta técnica en rama `feat/14-promos-politica`, sin integrar.
**Alcance:** solo `src/lib/promos-politica.ts` y `tests/unit/promos-politica.test.ts`; no toca 094, pedidos, servidor, migraciones ni UI.
**Base:** `dc83b4f` (`feat/issue-14-tanda-1`). Reutiliza `src/lib/promos.ts` y `src/lib/promos-fechas.ts`.

## Reglas aprobadas (C06 / C06b)

1. **Mejor beneficio económico por artículo antes de IVA.** Se compara el descuento efectivo en unidades menores sobre la base de cada línea; no se acumulan promociones en la misma línea. Puede ganar una promoción distinta por línea.
2. **Desempate aprobado:** si una automática y un código empatan en beneficio, gana la automática y el código no se consume.
3. **Una opción manual por pedido.** El motor recibe cero o un `codigoManual`; nunca elige códigos por su cuenta.
4. **Exclusiones:** una exclusión prevalece dentro de esa promoción, aunque también coincida con su inclusión. No afecta a otras promociones.
5. **Códigos:** por defecto un uso por cliente, configurable (`perCustomerLimit`; `null` = sin límite). **Automáticas:** repetibles salvo que se declare límite (`maxUses` o `perCustomerLimit`). Los cupos se leen de la entrada; el motor no reserva ni consume.
6. **Bajo costo conocido:** si la venta neta de una línea queda por debajo de `costo unitario × cantidad`, se devuelve solo una señal interna (`senalCosto.requiereAutorizacion` y líneas afectadas), sin exponer importes de costo ni implementar autorización. `costo = 0` es conocido; `null`/ausente es desconocido y no dispara la señal.
7. **Vigencia:** inicio y fin obligatorios para promociones nuevas (`nueva: true`), evaluados en la zona del negocio, con el último día inclusive (`validTo` es el último día local incluido). Las promociones antiguas con fechas `null` siguen siendo abiertas de ese lado; su zona explícita se respeta si existe.
8. **Sin efectos ni canje atómico:** el motor es determinista, no usa BD ni consume cupos. La reserva/consumo atómico (P-05) queda para el servidor.

## Cálculo y alcance fijados

- **Unidades:** enteros en unidades menores; multiplicaciones y sumas con `BigInt` y comprobación de rango seguro. Entradas estructuralmente inválidas (línea, precio, cantidad, tasa, costo, moneda o instante) lanzan error; una configuración de promoción inválida se descarta con motivo.
- **Base de línea:** `unitPriceMinor × quantity`, antes de IVA y sin descuentos previos.
- **Alcance (inclusión):** unión de `todoCatalogo`, artículos (`itemIds`), familias (`familyIds`, nodo y **todos** sus descendientes actuales vía `familiasCubiertas`) y categorías (`categoryIds`, pertenencia directa de la línea). La unión no duplica descuentos: cada línea es elegible o no para una promoción.
- **Exclusiones:** misma forma que el alcance; familia excluida cubre el nodo y sus descendientes. Si la línea coincide con inclusión y exclusión, no es elegible para esa promoción.
- **Mínimo:** `minimoElegibleMinor` se compara con la suma de bases elegibles de la promoción antes de descontar; si no se alcanza, se descarta.
- **Vigencia:** `estadoDeVentana` con `ahora` único. Para `nueva`, `validFrom` y `validTo` deben existir, ser fechas válidas y `validFrom <= validTo`; se evalúa en `zonaNegocio`. Para antiguas, `validFrom`/`validTo` nulos son extremos abiertos y se usa `promo.timeZone` si es válida o `zonaNegocio`.
- **Cupos:** `uses >= maxUses` descarta por agotado; `customerUses >= límiteCliente` descarta por límite de cliente. Límite de cliente por defecto: `1` en códigos y sin límite en automáticas.
- **Moneda:** un fijo solo aplica si `currency` coincide exactamente con la moneda del pedido; no hay conversión.
- **Descuento:**
  - **Porcentaje:** objetivo total `mitadArriba(baseElegibleTotal × bps / 10000)` y reparto por mayor residuo (`repartirDescuento` de 094) entre líneas elegibles.
  - **Fijo global (`fixedScope: "global"`):** un solo monto para toda la promoción, limitado a la base elegible total, repartido por mayor residuo según 094. Nunca se reparte un importe fijo entero a cada línea.
  - **Fijo por línea (`fixedScope: "linea"`):** `min(valorFijo, baseDeLaLínea)` para cada línea elegible, sin multiplicar por cantidad.
  - Un fijo sin `fixedScope` definido devuelve `requiere_revision` (`fijo_sin_alcance`); un adaptador de datos 094 debe declararlo como `global`.
  - Descuento total cero o sin líneas elegibles con base positiva se descarta (`sin_beneficio` / `sin_alcance`).
- **Reparto estable:** se delega en `repartirDescuento`; empate por `inventoryItemId` y luego `lineId` ascendentes, nunca por orden visual. Las salidas se ordenan por `inventoryItemId` y `lineId`.
- **Comparación por línea:** mayor descuento; en empate automática gana a código; entre el mismo origen gana la cobertura más específica; luego `id` de promoción ascendente. Especificidad propuesta: artículo directo > familia seleccionada más cercana (menor distancia al nodo de la línea) > familia superior > categoría > catálogo.
- **Fijo global como alternativa completa:** se compara su ahorro total sobre sus líneas contra la suma de los mejores ganadores por línea en esas mismas líneas. Si gana, se aplica completo sobre todas sus líneas elegibles y desplaza a las ofertas por línea de esas líneas; si pierde, se descarta con motivo. Dos fijos globales válidos con líneas en común devuelven `requiere_revision` (`globales_solapados`): no hay regla aprobada para combinarlos.
- **Desempate de alternativas completas (propuesta técnica):** mayor ahorro; luego si una alternativa contiene automática y la otra solo código, gana la que contiene automática; luego especificidad más alta (menor rango); luego se prefiere la alternativa por línea; luego orden estable de IDs.
- **Resultado:** ganador por línea, ahorro total, código aplicado (solo si gana alguna línea), descartes con motivo y `senalCosto` interno. Si hay una combinación sin regla definida, `estado: "requiere_revision"` con motivos y sin ganadores parciales.

## Ejemplos fijados (unidades menores)

| Caso | Entrada | Resultado |
|---|---|---|
| C06 P-01 | Línea 10000; familia 30 %, subfamilia 15 %, producto 10 %, automáticas | Descuento 3000; neto 7000; gana familia; sin acumulación. |
| C06 P-02 | Línea 10000; misma oferta 20 % por familia y categoría | Descuento 2000; neto 8000; una sola oferta; gana familia por especificidad. |
| C06 P-03 | Línea 4000; automática 20 % (800), código fijo 1000 | Descuento 1000; neto 3000; gana el código si cumple vigencia, cupo y cliente. |
| C06 P-04 | Línea 10000; automática 25 % (2500), código 20 % (2000) | Descuento 2500; neto 7500; gana automática; código descartado `no_mejora` con `ahorroActualMinor: 2500`; `codigoAplicado: null`. |
| C06 P-06 | Líneas 10000 y 5000; una oferta 20 % y otra 10 % | Netos 8000 y 4500; ahorro 2500; ganadores distintos por línea. |
| P-07 094 | Fijo global 101 sobre bases 100, 1 y 1 | Reparto 99, 1, 1 (sin exceder bases, estable por ID). |
| P-07 094 | 50 % sobre bases 1 y 1 | Objetivo total 1 (no 2), asignado por desempate estable. |
| Costo | Precio 10000, costo 8000, descuento 3000 | Neto 7000 < costo 8000: `requiereAutorizacion: true`; no se devuelve el costo. Costo `null` no dispara. |

## Propuestas técnicas (no acordadas como producto)

- Nombres y forma del DTO de salida, códigos de motivo y mensajes; el adaptador y la UI los traducen.
- Criterio de especificidad y desempate estable por ID cuando no hay automática vs código.
- Tratamiento de categorías como pertenencia directa, sin jerarquía.
- Regla conservadora de `requiere_revision` para dos globales solapados, fijo sin alcance e IDs duplicados.
- El texto visible («El código no mejora la promoción actual…») se deriva de `motivo` y `ahorroActualMinor`; el motor no formatea moneda.

## Límites y pendientes

- No se implementa canje atómico, reserva de cupo, consumo de código (P-05) ni autorización por costo (queda en servidor/permisos).
- No se toca 094 ni el histórico de pedidos; falta un adaptador que mapee datos actuales (`promo_code`, `promo_redemption`, alcance) a esta entrada.
- No hay UI, migración ni pruebas E2E; estas pruebas unitarias no se ejecutaron en esta sesión por restricción de entorno.
- Costos por moneda/impuestos recuperables y redondeo fiscal siguen abiertos según el registro de decisiones.
