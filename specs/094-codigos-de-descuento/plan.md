# 094 — Plan de implementación (primera entrega de Promociones)

- **Base de código**: `4b8a452` (familias recursivas + T3) en worktree dedicado `promociones-094`, rama `feat/094-codigos-de-descuento-impl`.
- **Spec de partida**: [`spec.md`](spec.md), [`pruebas.md`](pruebas.md) y [`checklists/requirements.md`](checklists/requirements.md), recuperados sin modificar del worktree `codigos-de-descuento`.
- **Aprobación de alcance**: primera entrega de códigos de descuento de #14 (no combos #8), con el ciclo completo `specify → plan → tasks → implement`. Sin push, merge ni commit.

## Puerta constitucional

- **I y III — datos y tenant**: toda tabla nueva lleva `organization_id NOT NULL`; todas las consultas usan `scoped()`. Las selecciones de producto/familia tienen FK a la organización (compuesta para promoción y familia; el artículo se valida por servicio y FK de existencia). Las credenciales no se tocan.
- **II — soberanía**: sin dependencias nuevas ni servicios externos. Solo PostgreSQL 16 y la app.
- **IV — idempotencia**: confirmar/reintentar no duplica canjes (índice único parcial de canje activo por pedido, único por pedido y ciclo); repetir una transición no libera dos veces.
- **V — verificable**: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` y suites PostgreSQL aisladas (incluida concurrencia real del último cupo y del fallo de stock).
- **VI — docs antes de código**: spec auditada + este plan + `tasks.md`; migración aditiva generada con Drizzle `0042_lively_puff_adder.sql`.
- **VII — decisiones explícitas**: las políticas pendientes se resuelven abajo con defaults conservadores; no se inventan impuestos ni FX.
- **VIII — foco**: CRM de conversaciones/pedidos; sin métricas de marketing, combos ni publicación automática.
- **IX — verificación en vivo**: recorrido real con Playwright contra app local en puerto dedicado y PostgreSQL aislado (no puertos/bases compartidas); ver `tests/e2e/us-promociones.md`.

## Decisiones de política (resuelven A-01–A-07)

| ID | Decisión conservadora documentada |
| --- | --- |
| A-01 · Zona y vigencia | Cada código guarda una zona IANA explícita (`time_zone`, por defecto `UTC` al omitirla). `valid_from` y `valid_to` son fechas de calendario locales **inclusivas**; el inicio es el primer instante del día `valid_from` y el fin excluyente es el primer instante del día siguiente a `valid_to`, calculados con `Intl` y búsqueda binaria (soporta DST y medianoches inexistentes). Una fila con zona inválida cae a `UTC` documentado, nunca a la zona del proceso. La validación completa usa un único instante `ahora` por transacción. |
| A-02 · Código y límites | Normalización: quitar todo espacio y pasar a mayúsculas. Formato `^[A-Z0-9][A-Z0-9_-]{1,29}$` (2–30). Único por organización entre todos los códigos (incluidos pausados); con canjes históricos no se puede cambiar el código ni reutilizarlo (eliminar solo procede sin canjes). Porcentaje en puntos base enteros 1–10000 (0.01 %–100 %); fijo entero positivo en unidades menores con moneda del catálogo ISO de la app; `max_uses` entero ≥1 o `null` = sin límite; vigencias abiertas `null` = sin extremo de ese lado; descripción ≤200, red ≤40, zona ≤64. |
| A-03 · Redondeo y reparto | Un solo descuento total sobre la base elegible: porcentaje redondeado a unidad menor con mitades hacia arriba; fijo limitado a la base elegible. Reparto por línea: parte entera proporcional `floor(D * base_i / total_elegible)` y unidades restantes por **mayor residuo**; desempate estable por `inventoryItemId` ascendente (y `lineId` solo si repitiera), nunca por orden visual. Nunca excede la base de la línea; base cero recibe cero. IVA por línea sobre la base neta con mitades hacia arriba exactas (BigInt). El descuento se resta antes del IVA; total = subtotal − descuento + IVA. |
| A-04 · Descuento cero | Un fijo mayor que la base elegible la deja en cero (se limita); una vista sin descuento efectivo > 0 se rechaza (`sin_beneficio`), distinguiendo base cero de IVA 0 %. No se registra canje sin beneficio. Un borrador vacío rechaza aplicar con `sin_lineas`. |
| A-05 · Pausa, edición y baja | Pausar/reactivar con `PATCH active`. Editar valor, alcance, vigencia, red, descripción o cupo no cambia canjes históricos (snapshot por canje). El código de texto es inmutable si existe cualquier canje; `max_uses` no puede quedar por debajo de usos activos; con historial se pausa en vez de borrar (DELETE → 409 `con_historial`). Borrar un artículo o una familia elimina solo su fila de selección (cascade); la siguiente evaluación deja de cubrirlo. |
| A-06 · Trazabilidad | Se guarda lo mínimo operativo: en el código, red de publicación, creador/editor y fechas; por canje, código/valor/moneda/totales/desglose por línea, ciclo, quién/cuándo confirmó y quién/cuándo/motivo liberó. La red es solo informativa: no restringe elegibilidad ni toca el origen observado del contacto. Sin datos de clientes adicionales ni métricas. |
| A-07 · Un código y presentación | Un solo `promo_code` por pedido; nunca se combina ni se autoaplica. Si varias promos cubren un artículo, la columna Promo lista sus códigos en orden alfabético sin ranking de «mejor». Al reabrir/volver a borrador se conserva el texto del código como propuesta (no canje activo): la vista previa se recalcula y confirmar exige un token nuevo. No se añade otra bandera: todo cuelga de `PEDIDOS`. |

### Permisos y límites de la base

- Dueño/admin (`canConfigure`) crean, editan, pausan y eliminan; cualquier miembro autenticado puede consultar la lista. Las rutas comprueban rol además de la UI.
- Aplicar/quitar en borrador usa las reglas existentes de edición de pedidos: cualquier sesión autenticada con el pedido en `borrador` y `PEDIDOS=on`. La base no tiene un permiso granular de edición de pedidos más fino que el rol/estado; no se inventa uno nuevo (P-14 se acepta con el contrato existente). Confirmar mantiene la capacidad existente.
- Con `PEDIDOS` apagada, todas las superficies nuevas (`/api/promos*`, `/api/orders/:id/promo`, `promoCodes` en inventario, pestaña Promociones y la sección del pedido) devuelven 404/ocultan; la migración se aplica igual.

## Diseño

### Datos (`src/lib/db/schema.ts` → `drizzle/0042_lively_puff_adder.sql`)

- `promo_code`: código normalizado único por org (`code_key`), tipo/valor, moneda del fijo, alcance global, estado activo, vigencia local + zona, cupo, red, auditoría básica y checks de coherencia (`kind`, valor, rango de fechas).
- `promo_code_item` y `promo_code_family`: selección por producto/nodo; PK compuesta; FK compuesta organización+promo; FK de familia organización+familia; FK de artículo con cascade. Unión de reglas sin doble descuento.
- `promo_redemption`: canje histórico con snapshot `breakdown` jsonb, totales, estado `activo|liberado`, motivo/fecha/actor de liberación, ciclo y autor. Índice único parcial `(organization_id, order_id) WHERE status='activo'`; único `(organization_id, order_id, cycle)`; FK compuesta org+promo con `RESTRICT` (no se borra promo con historial).
- `customer_order`: `promo_code` (texto normalizado propuesto/aplicado) y `discount_minor`; `customer_order_line`: `line_discount_minor`. Checks de no negatividad y tope del descuento. Migración aditiva; filas previas quedan en `NULL/0`.

### Motor puro (`src/lib/promos.ts`, `src/lib/promos-fechas.ts`, `src/lib/pedidos.ts`)

- Código/porcentaje normalizados; `familiasCubiertas` itera hijos a cualquier profundidad (sin recursión de pila, resistente a ciclos); `cotizarPromo` valida estado/vigencia/cupo/moneda/líneas y calcula con BigInt; `repartirDescuento`, `ivaMitadArriba` y huella canónica de datos materiales.
- `promos-fechas`: `inicioDelDiaLocal`, `finExclusivoDelDiaLocal`, `estadoDeVentana` con zona explícita/UTC fallback.
- `pedidos.ts`: totales con `discountMinor` y `lineDiscountMinor` opcionales (compatibles con snapshots previos); en borrador el descuento local sigue en 0 y manda la vista previa del servidor.

### Servicios y transacciones

- `src/server/promos.ts`: CRUD administrativo sobre `scoped()`, validación de selecciones en la org, unicidad/errores tipados, bloqueo asesor de familias antes de tocar selecciones, `promosPorArticulo` para la columna informativa.
- `src/server/orders/promo.ts`: `previewDeBorrador`, `aplicarCodigoEnBorrador`, `registrarCanje`, `liberarCanjeActivo`, `redencionesDePedido`; token de vista previa = SHA-256 de la huella material (no incluye red/descripción ni el mero orden visual).
- `confirmOrder` (`src/server/orders/service.ts`): una transacción y orden de bloqueo fijo **pedido → árbol de familias (advisory) → fila de promo → artículos por id**. La fila de promo serializa el cupo: dos confirmaciones del último uso ven usos actualizados y solo una inserta canje; cualquier stock faltante o cambio material revierte stock, movimientos, totales y canje. El precio/IVA/familia actuales de los artículos bloqueados son los que cotiza el motor (misma vista que la vista previa). Sin `promoToken` vigente no confirma: devuelve `409 promo_requiere_revision` con la vista nueva o `409 promo_invalida` con el motivo; nunca confirma a ciegas ni descarta el código.
- `revertirPedido`: en cancelación o vuelta a borrador desde confirmado/preparando, libera el canje activo en la misma transacción, antes de reponer stock (mismo orden promo→artículos), conservando el snapshot y los abonos; transiciones rechazadas (p. ej. `abonos_activos`) no liberan. Cancelar un borrador sin canje no libera nada. Volver a borrador limpia descuentos/totales del borrador pero no el histórico.
- `detalleDePedido` lee en transacción `repeatable read` la vista previa del borrador y todas las redenciones (snapshot histórico intacto aunque cambie el catálogo o la promo).
- API interna: `GET/POST /api/promos`, `PATCH/DELETE /api/promos/[id]`, `PUT /api/orders/[id]/promo`, `POST /api/orders/[id]/confirm` (cuerpo opcional `{promoToken}`), `GET /api/inventory` añade `promoCodes`, `GET /api/orders/[id]` añade `promo.{preview,redemptions}` y campos de descuento. Zod estricto en todo input nuevo; errores tipados.

### UI

- `Pipeline → pestaña Promociones` (`src/components/pipeline/promociones.tsx`): lista, búsqueda, alta/edición, pausa, baja solo sin historial, selección de productos con búsqueda y árbol de familias completo (sin límite de niveles), alcance todo catálogo, vigencia/zona/cupo, red y copia de código. Los controles de administración solo existen para dueño/admin; el servidor los respalda con 403.
- Detalle de pedido (`PromoDelPedido`): aplicar/quitar en borrador, vista previa con subtotal previo al IVA, descuento, IVA y total, motivo explícito si no aplica, aviso de guardar cambios antes de recalcular y confirmación explícita con diálogo que muestra el resultado revisado; en estados posteriores muestra el snapshot del canje y su estado (activo/liberado). Al rechazar por revisión se queda en borrador y recarga la vista.
- Inventario: columna opcional **Promo** (visible por defecto, conmutable, preferencia v4 migrada desde versiones previas) con chips de códigos disponibles; nunca modifica precios ni aplica códigos.
- Solo tokens de tema existentes (`globals.css`/`tailwind.config.ts`), foco visible, `aria-label` y textos en español.

## Riesgos y límites

- La zona horaria por código es texto IANA validado con `Intl`: no hay catálogo de zonas en UI; el default explícito es `UTC`.
- La base no modela un permiso granular de edición de pedidos; se mantiene la regla existente (sesión + estado borrador).
- Borrar una familia/artículo con selecciones elimina la selección (cascade) sin reescribir el histórico de canjes.
- No hay UI de histórico de canjes por pedido más allá del último snapshot y su conteo; todas las filas se conservan en BD y en `GET /api/orders/[id].promo.redemptions`.
- No se añadió un arnés Playwright versionado ni una demo persistente; la verificación en vivo se hizo sobre app local y PostgreSQL descartables, con capturas fuera del repo.
