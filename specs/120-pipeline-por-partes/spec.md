# 120 — Pipeline por partes, orden, filtros y en vivo

Ligero. Sin migración. `GET /api/pipeline/board` estrena modo por partes
aditivo con `partes=1`; sin ninguno de los parámetros nuevos responde
exactamente igual que antes (`{ currency, stages, leads }`) para la API v1, el
MCP y los guiones anteriores. Mismos permisos (`ventas.operar`) y todo bajo
`scoped()`.

## Servidor

Parámetros nuevos validados con Zod (`src/lib/pipeline-tablero.ts`):
`partes=1`, `orden=importantes|recientes|antiguos|monto` (default `importantes`),
`q`, `prioridades=alta,media,baja`, `sinPrioridad=1`, `origenes=whatsapp,…`,
`sinOrigen=1`, `limite` (1–50, default 20), `soloResumen=1`, `etapa` y `cursor`.
Valores inválidos → 422 `parametros_invalidos`; cursor inválido o de otra
etapa/orden → 422 `cursor_invalido`; etapa inexistente → 404
`etapa_no_encontrada`.

- Primera carga (`partes=1`): `{ currency, orden, stages, resumenes, paginas,
  totales }`. Cada etapa trae 20 tratos, su `cursor` y `hayMas`.
- Siguiente página: `partes=1&orden=…&etapa=…&cursor=…` devuelve
  `{ currency, orden, etapa, leads, cursor, hayMas }`.
- `soloResumen=1`: `{ currency, orden, stages, resumenes, totales }` sin
  páginas, para reconciliar tras mover/editar/eventos.
- `resumenes[etapa]`: `{ cantidad, filtrados, totalCents, sinMonto, otraMoneda }`
  calculado en UNA consulta SQL agrupada por etapa sobre TODA la etapa (no solo
  lo cargado), con las reglas de `sumable` y `totalesDeEtapa`: `totalCents` en
  centavos y solo de la moneda del negocio; `sinMonto` cuenta `amount_cents
  NULL`; `otraMoneda` cuenta importes de otra moneda. `totales` es la suma de
  etapas: `{ total, filtrados }`.
- Búsqueda en SQL antes de paginar: nombre sin acentos con `translate/lower`
  (como Contactos) OR teléfono por dígitos desde 3. Filtros por prioridad y
  origen (incluidos sus «sin») en SQL con la misma semántica que
  `cumpleFiltros` (Y entre dimensiones, O dentro). Se aplican a la página y al
  resumen filtrado.
- Órdenes con desempate por `id` ascendente y cursor opaco `(clave, id)` que
  conserva los microsegundos como texto (`to_char(..., '…US"Z"')`):
  `importantes` (prioridad alta/media/baja/sin; luego actividad más reciente;
  nulos al final), `recientes` (actividad más reciente, nulos al final),
  `antiguos` (creación del trato ascendente) y `monto` (mayor primero en la
  moneda del negocio; otras monedas y sin monto al final).
- La conversación de la tarjeta sale de una subconsulta escalar (la primera no
  de prueba del contacto), no de un `left join`: un contacto con varias
  conversaciones no duplica su trato. El esquema ya limita a una conversación
  real por contacto; las de prueba se ignoran.
- Sin una consulta por trato: etapas + marca, un resumen agrupado y una
  consulta por página de etapa.

Medición con 2.000 tratos (SQL, 15 corridas tibias, base aislada): modo antiguo
586.902 bytes y 15,99 ms de mediana; primera carga por partes 31.605 bytes y
16,43 ms (20 tratos por etapa); página siguiente 6.203 bytes y 16,1 ms.
`EXPLAIN (ANALYZE, BUFFERS)` de una página ordenada usa
`lead_org_stage_idx` y un top-N heapsort (3,6 ms con 2.000 tratos). No se crea
índice nuevo en esta entrega; si una etapa crece mucho, candidatos:
`(organization_id, stage_id, last_activity_at DESC NULLS LAST, id)` y
`(organization_id, stage_id, created_at, id)` (más el filtro por prioridad si
domina).

## Eventos en vivo (aditivos, después del commit)

- `pipeline.updated`, `data: { leadId, stageId, contactId, motivo }` con
  `motivo: "creado" | "movido" | "editado" | "retirado"`. Solo ids (sin nombre
  ni importes); `stageId` puede ser `null` al retirar. Se publica al crear el
  trato (`createLeadForContact`), al moverlo (`moveLeadToStage`), al editar
  monto/prioridad/actividad y cuando Privacidad retira un trato sin conversación
  (`motivo: "retirado"`). `/api/events` lo filtra con `ventas.operar`
  (permiso del Pipeline).
- `conversation.deleted` (026) se escucha además en el tablero (permiso
  `conversaciones.ver`): `contactDeleted: true` quita los tratos de ese
  `contactId`, cierra el cajón si estaba abierto en uno, avisa y reconcilia
  cantidad/total de su etapa con el servidor; `contactDeleted: false` deja el
  trato y solo le quita el enlace a esa conversación.

El cliente agrupa ráfagas (300 ms), conserva el `scrollTop` de cada columna,
deduplica por id, no refresca a mitad de un arrastre, al reconectar reconcilia
y, si la columna no está arriba, muestra «1 trato nuevo ↑» clicable. Tras mover
de forma optimista, el trato queda arriba de la columna destino con «Movido
ahora» hasta recargar o cambiar orden/filtros; el resumen se ajusta al momento
y se reconcilia; si el PATCH falla vuelve a su sitio y avisa. `position` viaja
con la cantidad real de la etapa (`resumenes[etapa].cantidad`), no con las
cargadas.

## Pantalla

Fila 1: buscador a todo el ancho. Fila 2: «Filtros» y «Ordenar: …» a la
izquierda, contador «N de M» a la derecha. «Ordenar» es un menú
(`role="menu"`, flechas/Inicio/Fin/Escape) con «Más importantes», «Más
recientes», «Más antiguos» y «Mayor monto», cada uno con una línea que lo
explica; se aplica a todas las columnas y se recuerda por navegador
(`ferrychat.pipeline.orden`). Búsqueda y filtros viven en la URL y conservan
`?vista=promociones`.

Columnas que se reparten el ancho (`min-w-[240px]`, `flex-1`), cada una con su
propio scroll, carga de 20 en 20, «Cargar 20 más», «Reintentar» por columna y
«Fin de la columna». Tarjetas de alto fijo (84 px), compactas y sin recortes;
funciona con 3, 5 o 9 etapas. Arrastre con `MouseSensor` (6 px) y `TouchSensor`
con retardo (220 ms, tolerancia 8 px) para no bloquear el desplazamiento táctil.
Perder un trato pide motivo por cualquier camino y cancelar no lo mueve. El
detalle usa `CajonDetalle` (divisor 400–760, recordado) con el contenido de
`lead-drawer.tsx`; al abrir o ensanchar, la columna del trato queda a la vista
(`lg:pr-[calc(var(--cajon-ancho)+24px)]` + scroll horizontal). El trato abierto
sobrevive a que salga de la página cargada (se guarda su copia). Los diálogos de
motivo y monto usan `z-[80]`, por encima del cajón (`z-[60]`). Tooltip y
`aria-label` en botones de solo icono; claro, oscuro y movimiento reducido.
Esqueleto solo en la primera carga, con la forma nueva (barra y columnas).

## Pruebas

- `tests/unit/pipeline-tablero.test.ts`: parámetros Zod, cursores, URL con
  `vista`, orden recordado, orden exacto con empates/nulos/monedas, totales,
  resumen optimista y dedup.
- `tests/postgres/pipeline-partes.test.ts` (suite `pipeline-partes` de
  `test:pedidos:postgres`): 1.200 tratos reales, cuatro órdenes recorridos por
  cursor sin perder ni repetir, orden exacto, resumen igual a la suma, filtros,
  dos organizaciones, dos monedas, cursor con microsegundos y modo antiguo
  idéntico (forma y contenido).
- `scripts/e2e-pipeline-partes.mjs`: carga por columnas, cuatro órdenes y
  recordado, búsqueda, filtros, URL y `vista=promociones`, arrastre con ratón y
  dedo, Perdido cancelar/confirmar, fallo del servidor al mover, trato nuevo en
  vivo, `conversation.deleted` (solo hilo y contacto entero publicado por el
  testigo de desarrollo), `pipeline.updated` retirado, cajón a 400/480/760,
  altos iguales y `verificarRecortes` (ayudante común
  `scripts/aux-recortes.mjs` extraído de `e2e-contactos-paginas`). El testigo
  `POST /api/dev/pipeline/evento` solo existe con `WA_MOCK_ENABLED=true`.
