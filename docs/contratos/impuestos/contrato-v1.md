# Contrato fiscal v1 · cálculo por línea

**Borrador, 2026-12-23.** Desarrolla C03/C07 del [contrato de #14](../issue-14/contrato-v1.md). Describe el motor puro `src/lib/impuestos.ts`. La tanda 5 lo usa para estimar y cotejar pedidos con configuración explícita, sin sustituir el cálculo comercial de 080/094. No es asesoría fiscal. [Spec 099](../../../specs/099-impuestos-por-articulo/spec.md) · [Ficha](../issue-14/ramas/impuestos.md).

## Modelo

- **Clave fiscal**: tratamiento que comparten uno o varios artículos (`claveFiscal`).
- **Periodo**: `{ id, claveFiscal, desde, hasta, tratamiento }`. Días civiles `AAAA-MM-DD`; `desde` incluido, `hasta` excluido o `null`.
- **Tratamiento**: `gravado` con `tarifaBps` entero 0–10 000, o `exento`. **Tarifa 0 no es exento.**
- El `id` de periodo es **único en todo el conjunto** entregado, también entre claves distintas.
- Dentro de una clave no hay solapes; los contiguos valen y los huecos se permiten, pero en ellos no se calcula. Claves distintas son independientes.

## Cálculo (`calcularFiscal`)

Entradas: líneas, periodos **de la organización** (el llamador los carga con `scoped()`), código de moneda, zona IANA de la organización e instante. La fecha fiscal es el día civil de ese único instante en esa zona. No hay zona, país ni tarifa por defecto.

**Moneda:** el motor solo valida el **formato** (tres mayúsculas); no comprueba que sea un código ISO 4217 existente ni que la app lo admita. El catálogo admitido es `CURRENCIES`/`isCurrency` de `src/lib/money.ts` y lo exige el llamador al crear ventas nuevas. Al leer históricos no se exige el catálogo, para que un cambio de este no invalide una fotografía.

Por línea, en unidades menores enteras:

1. `base = precio unitario sin impuesto × cantidad` (cantidad entera positiva).
2. `neta = base − descuento`, con `0 ≤ descuento ≤ base`. El descuento llega ya repartido (`promos.ts`, 094); el motor no decide promociones.
3. `impuesto = floor((neta × tarifaBps + 5 000) / 10 000)` con `BigInt` (`ivaMitadArriba`, la misma función de 094). Exento: 0.
4. `total = neta + impuesto`.

**Redondeo y reconciliación:** se redondea una vez por línea, mitad hacia arriba. Totales y desglose por tratamiento son **sumas de líneas**; nunca se recalcula el impuesto sobre una base agregada ni se reparten centavos de ajuste. Ejemplo: tres líneas de 0,03 al 15 % dan 0,00; sobre la suma darían 0,01.

## Errores (`ErrorFiscal.codigo`)

`zona_invalida`, `instante_invalido`, `moneda_invalida`, `periodo_invalido`, `periodos_solapados`, `linea_invalida`, `sin_clasificacion`, `sin_tarifa_vigente`, `fuera_de_rango` (más de `Number.MAX_SAFE_INTEGER`). Cualquiera rechaza el documento entero. También salen tipados un periodo, tratamiento o línea `null`, las listas ausentes y un instante que no sea un `Date` válido.

## Histórico

`FotografiaFiscal` (`version: 1`) guarda fecha, zona, moneda, y por línea clave, periodo, tratamiento, precio, cantidad, descuento e importes, más desglose y totales. Es JSON plano y se devuelve congelada.

- Reimprimir y devolver un documento completo usan la fotografía; no consultan tarifas ni precios actuales. `fotografiaCuadra` acepta un dato JSON desconocido y devuelve `false` si su forma o su aritmética fallan; no comprueba autenticidad.
- `requiereRevision` compara el borrador revisado con el cálculo actual (líneas, clave fiscal, cantidades, precios, descuentos, tratamiento, importes, moneda) y siempre pide revisión si alguna de las dos fotografías no cuadra. No cuentan el orden ni un periodo nuevo con el mismo tratamiento.
- Los históricos sin fotografía **no se rellenan**. `taxRateBps: null` actual significa «no se calcula IVA»; **no** se convierte automáticamente en exento.
- Cambiar las reglas de cálculo exige `version: 2` y seguir leyendo la 1.

## Ejemplo

100,00 al 15 % y 50,00 al 0 %, ambas con 10 % de descuento: netas 90,00 y 45,00; impuesto 13,50; **total 148,50**. Con 18 % vigente, un documento nuevo da **151,20**; el ya fotografiado sigue en 148,50.

## Propuestas pendientes de contador (no vigentes)

| ID | Propuesta implementada en el motor | Por confirmar |
|---|---|---|
| F-01 | Redondeo por línea | Si la norma o el facturador exigen redondear por tarifa o por documento. |
| F-02 | Mitad hacia arriba | Método exigido en cada país. |
| F-03 | Precios sin impuesto | Precios con impuesto incluido (las demos de ferretería lo mencionan) y su desglose. |
| F-04 | La fecha fiscal es la del instante de cálculo que entrega el llamador | Si rige la confirmación, la entrega, la factura o el pago. |
| F-05 | Un solo impuesto por línea, 0–100 % | ICE u otros impuestos en cascada o fijos, retenciones, envío. |
| F-06 | Sin devoluciones parciales | Cómo prorratear descuento e impuesto de una línea devuelta en parte sin perder centavos. |
| F-07 | `exento` sin subtipos | Si hay que distinguir «no objeto», exonerado u otros, y sus leyendas. |

Fuera de este contrato: unidades menores de monedas sin dos decimales (la app actual asume centavos).
