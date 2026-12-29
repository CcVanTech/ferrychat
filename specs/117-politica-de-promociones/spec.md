# 117 — Política pura de promociones (C06 / C06b)

**Estado:** motor puro, adaptador interno y primer tramo de persistencia `0054` + flujo transaccional de vista previa/confirmación en rama `feat/14-promos-politica`; UI de configuración múltiple/aprobación por costo pendiente. Ver [plan](plan.md), [tareas](tasks.md), [modelo](data-model.md) y [contrato interno](contracts/politica-promociones.md).
**Alcance del motor:** `src/lib/promos-politica.ts` y `tests/unit/promos-politica.test.ts`.
**Alcance del adaptador (sin cambiar 094, pedidos, rutas ni UI):** `src/server/orders/politica-promociones.ts` y `tests/unit/promociones-politica-adaptador.test.ts`. No modifica respuestas públicas, permisos, resultados ni demo.
**Base original:** `dc83b4f` (`feat/issue-14-tanda-1`). Reutiliza `src/lib/promos.ts` y `src/lib/promos-fechas.ts`.

## Reglas aprobadas (C06 / C06b)

1. **Mejor beneficio económico por artículo antes de IVA.** Se compara el descuento efectivo en unidades menores sobre la base de cada línea; no se acumulan promociones en la misma línea. Puede ganar una promoción distinta por línea.
2. **Desempate aprobado:** si una automática y un código empatan en beneficio, gana la automática y el código no se consume.
3. **Una opción manual por pedido.** El motor recibe cero o un `codigoManual`; nunca elige códigos por su cuenta.
4. **Exclusiones:** una exclusión prevalece dentro de esa promoción, aunque también coincida con su inclusión. No afecta a otras promociones.
5. **Códigos:** por defecto un uso por cliente, configurable (`perCustomerLimit`; `null` = sin límite). **Automáticas:** repetibles salvo que se declare límite (`maxUses` o `perCustomerLimit`). Los cupos se leen de la entrada; el motor no reserva ni consume.
6. **Bajo costo conocido:** si una línea **con descuento mayor que cero** queda por debajo de `costo unitario × cantidad`, se devuelve solo una señal interna (`senalCosto.requiereAutorizacion` y líneas afectadas), sin exponer importes de costo. Una línea sin descuento no dispara la señal aunque su precio normal esté bajo costo. `costo = 0` es conocido; `null`/ausente es desconocido y no dispara la señal.
7. **Vigencia:** inicio y fin obligatorios para promociones nuevas (`nueva: true`), evaluados en la zona del negocio, con el último día inclusive (`validTo` es el último día local incluido). Las promociones antiguas con fechas `null` siguen siendo abiertas de ese lado; su zona explícita se respeta si existe.
8. **Sin efectos ni canje atómico:** el motor es determinista, no usa BD ni consume cupos. La reserva/consumo atómico (P-05) queda para el servidor.

## Ampliación aprobada (24/12/2026) — sustituye la regla temporal A/B

Esta decisión reemplaza la regla temporal anterior («venta a precio normal bajo costo no se bloquea / solo líneas con descuento disparan la señal»). El motor y las confirmaciones se adaptarán en el tramo siguiente; en el tramo 1 solo se implementó el análisis previo en el diálogo de promoción (sin cambio de esquema ni migración).

- **Costo junto al precio en Inventario:** se mostrará el costo junto al precio para quien tenga `inventario.costos`, sin exponerlo a terceros.
- **Aviso en el diálogo de promoción:** al crear o editar una promoción se analizan los artículos elegibles con precio y costo actuales, antes de IVA y con la misma aritmética del motor 117 (familias con descendencia, categorías directas, exclusiones y centavos con mitades hacia arriba). Permite excluir o reincluir individualmente un artículo sin perder el formulario. Margen cero advierte; costo `null`/ausente no se estima ni se bloquea; costo `0` es conocido. Para monto fijo global, cantidades distintas de 1 o compra mínima se muestra como **estimación** con supuestos explícitos, nunca como pérdida segura ni garantía de margen. Excluir de esta oferta no arregla un precio normal que ya vende a pérdida.
- **Consulta de costos estricta:** el análisis del servidor exige `promociones.gestionar` **e** `inventario.costos` (con compatibilidad owner/admin cuando no hay política efectiva aplicada), está acotado por organización con `scoped()` y valida la entrada con Zod. Terceros sin ambos permisos reciben 403 neutro sin costos, márgenes ni inferencia por filtros. Usa el catálogo completo en consultas acotadas y paginables, nunca una consulta por artículo.
- **Permiso separado «Autorizar ventas por debajo del costo» (siguiente tramo):** distinto de editar precios. Propietario siempre; Admin y Supervisor solo con concesión explícita; Vendedor y Bodega no por defecto. Ningún no propietario obtiene el permiso nuevo implícitamente: ni Admin ni perfiles personalizados.
- **Venta normal bajo costo (siguiente tramo):** se autorizará en Inventario una vez con motivo, vinculada al precio y costo vigentes; se invalida si cambian precio o costo y no revive al revertir el cambio. Un descuento que aumente la pérdida exige nueva autorización. El filtro de Inventario «Se venden a pérdida» se construirá sobre esta política.
- **Pendiente de coordinación (sin tocar ahora):** persistencia propuesta, reglas de revalidación de todas las confirmaciones y permiso/Inventario; no se modifica `0054`, `schema.ts` ni `_journal.json` en este tramo. En el siguiente tramo se regenerará una sola `0054` aditiva (sin crear `0055`), incluyendo casos de concurrencia y revisión de API v1/bot.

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

## Puntos de integración (adaptador interno, sin producción conectada)

El tramo nuevo vive en `src/server/orders/politica-promociones.ts`, es puro y comprobable sin BD ni migración:

- **Líneas:** `lineaPedidoAPolitica` traduce `lineasDePedidoParaPromo` (precio, IVA, familia, cantidad) y añade categoría directa/costos opcionales si el llamador los suministra. `costMinor = 0` es conocido; ausente/`null` es desconocido. La salida del motor nunca devuelve el costo, solo `senalCosto`.
- **Cupón 094:** `cupon094APolitica` conserva el comportamiento legado: todo fijo existente es `fixedScope: "global"`, `nueva: false` con fechas `null` abiertas, `maxUses`/`uses` intactos y `perCustomerLimit: null` (sin límite por cliente, como 094). Las opciones permiten declarar después `nueva`, fechas obligatorias o límite por cliente cuando exista persistencia.
- **Automáticas explícitas:** `automaticasExplicitasAPolitica` acepta solo candidatos que ya declaran `organizationId` igual al del pedido; una candidata ajena lanza error antes de evaluar (no se ignora en silencio ni se mezcla entre organizaciones). No consulta BD ni autoaplica códigos.
- **Evaluación sin efectos:** `evaluarPoliticaDePedido` arma la entrada 117 con un único cupón manual opcional y las automáticas explícitas; no reserva ni consume cupos y no escribe canjes. El borrador sigue usando solo lectura.
- **Cotejo de compatibilidad:** `cotejarCotizacion094ConPolitica` ejecuta `cotizarPromo` y el motor 117 sobre las mismas líneas y devuelve si coinciden rechazo (con motivo traducido), descuentos por línea, bases, IVA, subtotal, descuento, total final y huella canónica 094. Cualquier divergencia se reporta como discrepancia explícita; `percentBps`/valores inválidos fuera de las restricciones de BD son el caso conocido donde 094 dice `sin_beneficio` y 117 `valor_invalido`.
- **Reutilización:** el adaptador usa `cubreLineaPromo`, `familiasCubiertas`, `ivaMitadArriba` y `cotizarPromo` de 094; el motor reutiliza `repartirDescuento`/redondeo de 094. La huella 094 es privada en `promos.ts`: el adaptador reproduce su JSON canónico y las pruebas lo contrastan contra `cotizarPromo` para detectar deriva.
- **Sin duplicar:** unión de inclusiones (artículo/familia/categoría/catálogo) y exclusiones dentro de cada promoción; una línea recibe como máximo el descuento de un ganador. En empate gana la automática y el cupón queda descartado sin `codigoAplicado`.

## Tareas de la etapa siguiente (no ejecutadas)

1. **Persistencia `0054` (reservada, no generar todavía):** cupos por cliente para manuales y automáticas, contadores/consumos idempotentes por pedido y ciclo, y origen explícito de automáticas si deja de ser candidato de entrada. Mantener columnas aditivas, `organization_id` delimitado y separación de históricos.
2. **Adaptador con datos reales:** consultar categoría/costo vigente solo con permiso y pasarlos al adaptador; mantener `lineasDePedidoParaPromo` como fuente de precio/IVA/familia actual y conservar el snapshot histórico de canjes.
3. **Vista previa y confirmación:** usar la política 117 en borrador y confirmación sin cambiar la forma pública de `/api/orders`; incluir token/huella, revalidar al confirmar y devolver `promo_requiere_revision` si cambia el resultado material. Mantener la ventana de 094 y no consumir cupo en borrador.
4. **Canje transaccional (P-05):** consumir solo los beneficios aplicados dentro de la misma transacción que confirma, con bloqueo de pedido → familias → filas de promoción/cupo → artículos y deshacer una sola vez al cancelar/volver a borrador. Un fallo de stock o de cupo no deja canje ni movimientos parciales.
5. **Autorización contra precio/costo vigentes (contrato pendiente):** si `senalCosto.requiereAutorizacion` es verdadero, el servidor debe comparar la venta neta contra el costo vigente con permiso de costos y exigir autorización de propietario o administrador registrando responsable y motivo, sin mostrar costos ni alertas internas a clientes, etiquetas, campañas, agentes sin permiso ni respuestas públicas. Hasta fijar ese contrato, no se conecta a pedidos ni se sustituye la oferta.
6. **Compatibilidad y retiro de 094:** mantener doble lectura/cotejo en pruebas antes de reemplazar `cotizarPromo`; documentar cualquier diferencia de representación (p. ej. elegibilidad de líneas con base cero en la huella y valores inválidos fuera de BD).

## Evidencia del tramo de activación y flujo transaccional (24/12/2026)

- **Aplicar en borrador:** `aplicarCodigoEnBorrador` evalúa con 117 cuando el cupón usa configuración nueva o hay automáticas: rechaza códigos pausados/vencidos/agotados/sin alcance/mínimo/moneda, permite guardar una propuesta que pierde por empate/mejor oferta sin consumir cupo y conserva el camino 094 para legados.
- **P-05 concurrente (verificado en PostgreSQL 16 aislado con dos conexiones):** con `per_customer_limit = 1`, dos pedidos del mismo cliente confirman a la vez; exactamente uno gana, el perdedor queda en borrador con `promo_requiere_revision`, no se duplica el `promo_award`, el stock solo baja una unidad y el reintento no altera nada. Otro cliente de la misma organización y otra organización con el mismo código no se afectan.
- **Liberación e histórico:** confirmar con `fixedScope: "linea"` y exclusión descuenta solo la línea permitida; el `promo_award` guarda importes/IVA/total; cambiar el precio después no altera pedido ni histórico; `pasarABorrador` y cancelar liberan exactamente una vez y conservan la fila histórica.
- **Permisos:** los handlers de promociones usan `permite` con el catálogo efectivo (`promociones.aplicar` para leer/aplicar en pedido, `promociones.gestionar` para administrar); `canConfigure` queda solo como compatibilidad sin política aplicada. Pruebas unitarias cubren permiso efectivo concedido a no-admin y denegado a admin sin permiso.
- **Costo y cobertura:** la lectura interna de costo cubre el camino 117 (automáticas y cupones con configuración nueva) y bloquea bajo costo con `promo_requiere_autorizacion` sin exponer el importe en DTO/huella/respuesta. **Caminos sin evaluación de pérdida detectados para el próximo tramo de autorización:** pedidos sin promociones, cupones legados 094 sin funciones nuevas, y la vista previa 094 no calculan señal de costo; tampoco existe aún UI/registro auditado de aprobación owner/admin sobre la cotización vigente. No se amplió la evaluación para no alterar el flujo 094 en este tramo.
- **Autorización bajo costo (24/12/2026):** pedidos con cualquier descuento (117 o cupón heredado 094) cuyo costo conocido deje una línea por debajo del costo exigen propietario/admin con motivo corto; el servidor recalcula en la transacción sobre el token HMAC de la cotización vigente (incluye costo sin exponerlo), registra `order_cost_authorization` + `authorization_audit` en la misma transacción y nunca devuelve costo/margen/línea al vendedor. **Decisión pendiente del usuario:** una venta a precio normal sin ningún descuento no se bloquea aunque el precio quede bajo costo; queda explícitamente fuera de este tramo.
- **Tramo 1 (24/12/2026):** análisis previo en el diálogo de promociones con endpoint `/api/promos/analisis` (paginado, scoped, Zod, doble permiso), exclusión/reinclusión individual y avisos estimados. **Siguiente tramo:** permiso «Autorizar ventas por debajo del costo», costo junto al precio y filtro «Se venden a pérdida» en Inventario, persistencia de autorización de venta normal y revalidación de todas las confirmaciones. No anunciar como activo.
- **Tramo 2 (24/12/2026):** permiso independiente `pedidos.autorizar_bajo_costo` (propietario siempre; Admin/Supervisor solo por excepción explícita; Vendedor/Bodega y personalizados no; sin herencia en compatibilidad sin política; sin acceso por API v1/MCP/bot). Persistencia aditiva en la única `0054` (`price_cost_authorization`, historial con revocación, sin PII en `authorization_audit`); API `POST /api/inventory/:id/price-authorization` con `PEDIDOS`, permisos efectivos, Zod, scoped y bloqueo por fila; revocación atómica por cambio real de precio/costo en PATCH y CSV (no revive al revertir); revalidación en confirmación normal, 094 y 117 por línea: precio normal bajo costo exige autorización vigente del artículo; descuento bajo costo exige autorización puntual de la cotización; margen cero solo avisa; costo desconocido no bloquea; costo 0 conocido. **Verificado en PG16 aislado (24/12/2026):** migración limpia y 0053→0054 con datos previos (`promo_code` y `inventory_item` intactos; 7 tablas nuevas de 117); suites `autorizacion-precio` (5), `politica-promociones` (11) y `promociones` (17) en verde; unitarias de permisos/análisis/promociones en verde. **Pendiente:** UI Inventario/filtro «Se venden a pérdida» y E2E.
- **Pendiente de UI/verificación:** E2E de autorización bajo costo y revisión de API v1/bot.
- **Tramo 3 (24/12/2026) — Inventario y referencia opaca:** `POST /api/inventory/:id/price-authorization` ya no recibe `priceMinor`/`costMinor`; acepta `{motivo, referencia}` con Zod estricto. La referencia es un HMAC de servidor (`tokenDeHuella` de 117) ligado a organización, artículo y precio/costo vigentes, se emite solo a quien puede autorizar y no permite inferir importes. Al autorizar se bloquea el artículo, se recalcula la referencia contra las condiciones actuales y una referencia vieja responde 409 `condiciones_cambiaron` sin crear autorización; cambiar precio/costo la revoca y no revive al revertir. Respuesta sin costos ni margen; auditoría sin PII. `GET /api/inventory` solo añade `priceAuthorization` a quien tiene `pedidos.autorizar_bajo_costo`; sin `inventario.costos` el estado es neutro (sin motivo ni importes) y para el resto no se expone. Filtro `perdida=true` (solo con `inventario.costos`, 403/404 según corresponda) se resuelve en SQL sobre el catálogo completo, pagina y cuenta en servidor; si no hay permiso no se ofrece en la UI. **Demo seed:** revisado `src/server/seed/demo.ts`; solo actualiza existencia/`updatedAt`, no precio ni costo, así que no dispara revocación y no se modificó. **0054/schema/journal no se tocaron** en este tramo. **UI:** costo de adquisición junto al precio al crear/editar con `inventario.costos` (sin borrar costo sin permiso), aviso inmediato de pérdida/margen cero/costo desconocido, autorización con motivo, corrección de precio alternativa, estado vigente e invalidación al cambiar condiciones; el diálogo/panel distingue que no aprueba descuentos adicionales. **Limitaciones:** E2E completo, revisión API v1/MCP/bot, concurrencia ampliada y capturas de revisión siguen pendientes; no se integró, no se hizo push ni commit de UI.

## Límites y pendientes

- No se implementa canje atómico, reserva de cupo, consumo de código (P-05), ni autorización por costo: el adaptador solo devuelve la señal interna y queda el contrato de servidor/permisos.
- No se toca 094 ni el histórico de pedidos, ni se conectan rutas, UI, migraciones ni respuestas públicas; el adaptador no está importado por producción.
- No hay migración `0054`; no se generó ni aplicó nada.
- Costos por moneda/impuestos recuperables y redondeo fiscal siguen abiertos según el registro de decisiones.
