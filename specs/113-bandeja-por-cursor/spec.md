# 113 — La Bandeja no carga todo: paginación por cursor en el servidor

**Feature Branch**: `feat/14-bandeja-cursor` (desde `feat/issue-14-tanda-1`)

**Status**: Fase A implementada (servidor, lógica pura, pruebas y spec). Fase B
del **hilo** implementada en esta entrega; la lista de chats y el menú de la
Fase B quedan pendientes.

**Carril**: ligero. Aditivo: no cambia respuestas ni orden sin parámetros
nuevos; **sin migración en esta entrega**: el índice de conversación queda
pendiente y documentado en §4 para generarse después de integrar las
migraciones de impuestos y entrega; sin cambios en `/api/bot/*` ni en
componentes de la UI.

## Problema

`GET /api/conversations` y `GET /api/conversations/[id]/messages` no tenían
límite: devolvían toda la lista y todo el hilo. El menú (`app-nav`) pedía
`/api/conversations` entera solo para contar no leídos y «Esperando», y la
Bandeja aplicaba en el navegador los filtros, la búsqueda, los fijados y las
pestañas sobre esa lista completa.

## Alcance de esta fase (Fase A)

Solo servidor y lógica pura: parámetros, cursores, consultas, resumen, pruebas
y este spec. El índice queda pendiente (§4) y no condiciona el funcionamiento.
**No se edita `src/components/**`** (la fase B los adapta).

## Contrato

### 1. `GET /api/conversations/[id]/messages`

- **Sin parámetros nuevos**: idéntico a hoy: `{ messages }`, en el orden
  actual (`created_at`), `since` como hoy (una fecha inválida se ignora).
- **`limit`** (entero 1–100; por defecto 50) devuelve los **últimos** N en orden
  ascendente y añade:
  - `hayAnteriores: boolean`
  - `cursorAnterior: string | null` (solo si hay más viejos)
  - `hayPosteriores: boolean`
  - `cursorSiguiente: string | null` (solo si hay más nuevos)
- **`antes=<cursor>`**: la página previa (estrictamente más vieja que el
  cursor). **`despues=<cursor>`**: la siguiente (estrictamente más nueva).
  `limit` por defecto 50 si solo se manda cursor. `antes` y `despues` juntos →
  422 `parametros_incompatibles`.
- **`alrededor=<messageId>`**: ventana centrada en un mensaje, en orden
  ascendente, hasta `limit` (por defecto 50), con el mensaje incluido y ambos
  cursores para recorrer a los dos lados. El id debe ser de esa conversación
  **y** organización: si no, **404 `not_found`**. No se combina con `antes`,
  `despues` ni `since` (422 `parametros_incompatibles`).
- **Cursor**: opaco (base64url de JSON con `v: 1`, `c: "mensaje"`, `t`, `id`),
  validado con Zod. Clave de orden `(created_at, id)`. `t` es la fecha-hora UTC
  de Postgres con **microsegundos** (`to_char(..., '…US"Z"')`): se conserva como
  texto en el cursor y se compara casteado a `timestamp`, para no perder
  precisión con `Date` de JS ni saltar/repetir mensajes del mismo instante. El
  desempate es `id` (orden total determinista).
- **Errores**: 422 `parametros_invalidos` (limit fuera de rango, `alrededor`
  malformado), 422 `cursor_invalido` (cursor que no valida), 422
  `parametros_incompatibles`; 404 si la conversación no es de la organización o
  el mensaje de `alrededor` no es de la conversación.

### 2. `GET /api/conversations`

- **Sin parámetros nuevos** (o solo `since`/`filter=esperando`): idéntico a hoy:
  `{ conversations }`, mismo orden, `withPins` para la UI y sin `pinnedAt` en la
  API v1 (`capabilities`). `filter=esperando` legado conserva el orden por
  espera y `minutosEsperando`.
- **Modo página**: se activa con `limit`, `cursor`, `q`, `stage`, `channel`,
  `porVencer`, `deAnuncios` o `filter=no_leidas`. Responde:
  `{ conversations, hayMas, cursorSiguiente }` (`cursorSiguiente` null si no hay
  más). `limit` entero 1–100; por defecto 30.
- **Orden**: normal por `(coalesce(last_message_at, created_at), id)`
  descendente. Con `filter=esperando`: por `(espera.desde, id)` ascendente
  (de la que más lleva a la que menos). Cursor opaco Zod con fase:
  - `fijados`: `{v, c:"conversacion", fase:"fijados", p, id}` (clave
    `pinned_at, id` descendente).
  - `lista`: `{v, c:"conversacion", fase:"lista", o:"ultimo"|"espera", t, id}`.
  Un cursor de una vista no vale para otra (422 `cursor_invalido`).
- **Fijados**: los del usuario de la sesión (solo UI; la API v1 y el MCP no son
  personas) van **siempre primero**, por `pinned_at` descendente e `id`
  descendente, en cualquier filtro/pestaña; quedan excluidos de la lista de
  abajo, así que no se repiten entre páginas. Se pagina con fase `fijados` hasta
  agotarlos y luego empieza la lista con su cursor.
- **Filtros con la semántica que aplicaba el cliente**:
  - `q`: nombre normalizado sin acentos/mayúsculas (`translate(lower(…))`) o
    **dígitos** del teléfono con al menos 3 dígitos (como `matchesQuery`).
  - `stage`: nombre exacto de la etapa del lead.
  - `channel`: `whatsapp | instagram | messenger | tiktok`.
  - `porVencer=1|true`: ventana abierta con 2 h o menos restantes
    (`POR_VENCER_MS`, duración por canal de `capabilities.ts`).
  - `deAnuncios=1|true`: tiene fila en `ad_attribution` (no null).
  - `filter=no_leidas`: `unread_count > 0`. `filter=esperando`: misma regla que
    `src/server/inbox/esperando.ts` (`esperaDesdeSql` + ventana contestable de
    la persona abierta a `ahora`), con `minutosEsperando`.
  - `since`: `updated_at > since` (fecha inválida se ignora).
  - `stage`, `channel`, `porVencer`, `deAnuncios`, `q` y `filter` se combinan.
- **Errores**: 422 `parametros_invalidos`, `cursor_invalido` o
  `filtro_desconocido` (otro `filter`); 404 no aplica a la lista.
- **Concurrencia**: el cursor es *keyset*, no offset. Si una conversación sube
  durante el recorrido porque entró un mensaje nuevo, ninguna otra se desplaza
  ni se pierde (ninguna página se salta por corrimiento). La que subió queda
  por encima del cursor y puede no salir en las páginas siguientes: el cliente
  la reconcilia **deduplicando por `id` y recargando la primera página** tras
  los eventos en vivo (y al reconectar), fusionando lo nuevo arriba sin repetir
  ids. No se usan offsets.

### 3. `GET /api/conversations/resumen`

Para el menú y «Esperando», sin bajar la lista:

```json
{
  "noLeidos": 0,
  "chatsSinLeer": 0,
  "esperando": {
    "total": 0,
    "masAntiguoDesde": null,
    "clientes": [{ "id": "cv_…", "nombre": "Ana", "desde": "ISO", "hasta": "ISO" }]
  }
}
```

- Agregado en SQL (`sum(unread_count)`, `count(*) filter (where unread_count>0)`),
  `scoped()` por organización y excluyendo `is_test`.
- `esperando` usa exactamente `esperaDesdeSql` y `esperaConVentana` de
  `src/server/inbox/esperando.ts`; `clientes` va ordenado por `desde`
  ascendente (el que más lleva primero), con `hasta` = lo contestable con texto
  libre en el canal. `masAntiguoDesde` = `clientes[0].desde` o null.
- Ruta de UI con `withAuth` (no se añade a `/api/v1` en esta fase).

### 4. Índice pendiente (sin migración en esta entrega)

**No se incluye migración.** El código funciona igual (página con orden por
`coalesce` + top-N sort, aceptable con los volúmenes medidos) y las pruebas de
Postgres no la exigen.

**Por qué queda pendiente.** Drizzle solo aplica migraciones cuyo `when` es
mayor que el de la última aplicada (`drizzle-orm/pg-core/dialect.js:62`). La
migración de este índice se había generado con `when = 1798072476069`, posterior
a `0049_impuestos_por_articulo` (`when = 1798071439904`, rama
`feat/14-t5-impuestos`, aún sin integrar). Una base que aplicara la nuestra
primero se saltaría la de impuestos **sin avisar**. Por eso se retiró
`0050_bandeja_por_cursor.sql`, su entrada en `_journal.json`, su snapshot y la
definición del índice en `src/lib/db/schema.ts`.

**Cuándo generarla.** **DESPUÉS de integrar las migraciones de impuestos y de
entrega** en la rama principal, para que el `when` de nuestro índice sea mayor
que el de todas ellas. Entonces ejecutar `pnpm db:generate` con el índice de
nuevo en `schema.ts` y comprobar que el número de migración resultante no choca
con ninguna rama.

**SQL exacto que se generará** (aditivo; `schema.ts` debe volver a declararlo):

```sql
CREATE INDEX "conversation_org_orden_idx" ON "conversation" USING btree ("organization_id",coalesce("last_message_at", "created_at") DESC,"id" DESC) WHERE "conversation"."is_test" = false;
```

Declaración equivalente en `schema.ts` (dentro de los índices de `conversation`):

```ts
index("conversation_org_orden_idx").on(
  t.organizationId,
  sql`coalesce(${t.lastMessageAt}, ${t.createdAt}) DESC`,
  sql`${t.id} DESC`
).where(sql`${t.isTest} = false`),
```

**Medidas que lo justifican** (base nueva propia del contenedor
`ferrychat-14-esquina-pg`, 127.0.0.1:55914, sembrada con **5.000 conversaciones,
5.000 contactos, 5.000 leads, 2 etapas y 200.000 mensajes**, borrada al
terminar; el índice se probó en esa base antes de retirar la migración):

- **`conversation_org_orden_idx`**: índice parcial
  `(organization_id, coalesce(last_message_at, created_at) DESC, id DESC) WHERE is_test = false`.
  Antes, la página de 30 conversaciones era `Seq Scan` de 5.000 filas + top-N
  heapsort (~1,4 ms en frío/quieto; hasta ~34 ms con carga) y coste creciente
  con el número de conversaciones; con el índice es `Index Scan` que lee 31
  filas (~0,2–0,8 ms en el nodo; consulta con join ~0,98 ms y `Buffers` ~94).
  El índice viejo `(organization_id, last_message_at)` no sirve para `coalesce`
  ni para el desempate `id`. Tamaño: ~304 kB sobre 63 MB de base.
- **Sin índice nuevo de mensajes**: `message_org_conv_idx`
  `(organization_id, conversation_id, created_at)` ya resuelve las páginas y
  `alrededor`; añadir `id` eliminaría el `Incremental Sort` (0,29 → 0,08 ms por
  consulta) pero duplicaría un índice de **13 MB** sobre 200.000 mensajes y
  costaría en cada alta. La medida no lo justifica.

**Tamaño de la respuesta y tiempos con esos datos**:
- Lista completa de conversaciones: **2.477.247 bytes** (~2,4 MB) y ~164–394 ms
  en la app; página de 30: **14.845 bytes** (~15 kB) y ~3,5–7,9 ms (antes del
  índice ~14 ms), incluso tras el índice.
- `resumen`: **97 bytes** (~137–146 ms en el peor dato sembrado con 100
  traspasos; sin la lista completa).
- Mensajes: con 40 mensajes por conversación la página y el hilo completo miden
  lo mismo (16 kB); el límite protege los hilos largos (p. ej. 5.000 mensajes)
  y `alrededor` evita cargarlos enteros para saltar a un mensaje buscado.

### 5. Compatibilidad

- Los handlers de `src/server/http/` siguen compartiendo UI, API v1 y MCP.
  Sin parámetros nuevos no cambia ninguna forma ni orden, tampoco `since`.
- `src/server/api-v1/openapi.json` documenta los parámetros nuevos de
  `/conversations` y `/conversations/{id}/messages` (aditivo).
- `/api/bot/*` no se toca. `route.ts` solo exporta handlers; la lógica vive en
  `src/server/`.

## Criterios de aceptación (pruebas)

- `tests/unit/paginacion-bandeja.test.ts`: cursores Zod (microsegundos, fechas
  imposibles, tipo/fase/campos de más), límites, incompatibilidades, cursor que
  no corresponde a la vista, booleanos, `since` inválido ignorado.
- `tests/postgres/bandeja-cursor.test.ts` (patrón `tests/postgres/`, suite
  `bandeja` en `pnpm test:pedidos:postgres --suite=bandeja --db=<url>`):
  - 137 mensajes con empates y microsegundos (`…123456`/`…123457`): recorrido
    con `limit`+`antes` sin saltos ni repetidos; `alrededor` con ventana y ambos
    cursores hasta los extremos; `alrededor` de otra conversación u organización
    → 404; legado `{ messages }` idéntico y `since` sigue igual.
  - Conversaciones: orden y paginación sin repetidos; fijados arriba en orden
    incluso con `limit=1` (fase `fijados` → `lista`); API v1 sin fijados ni
    `pinnedAt`; búsqueda por nombre sin acentos y teléfono por dígitos (mínimo
    3); etapa, canal, no leídas, de anuncios, por vencer y `filter=esperando`
    paginado con su orden; `since`; una conversación que sube no hace perder a
    otra; `resumen` equivale exactamente al cálculo actual sobre la misma lista
    (no leídos, chats sin leer, clientes y `hasta`), sin `is_test` ni otra
    organización.
  - Rutas: 422 con códigos documentados y formas legadas intactas.

## Fase B — pantalla

### Hilo de mensajes (implementado en esta entrega)

Solo el hilo; la lista de chats y el menú no se tocan en esta entrega.

- **Lógica pura** en `src/lib/hilo-por-partes.ts`, probada en
  `tests/unit/hilo-por-partes.test.ts`: `hiloInicial`, `cargarAntes`,
  `cargarDespues`, `fusionarEnVivo`, `sincronizarConUltimaPagina`,
  `actualizarMensaje`, `fusionarEstado`/`fusionarMensaje`, `desdeCatchUp` y
  ancla de scroll (`scrollTrasAncla`, `scrollTrasPrepend`). **Respeta el orden
  del servidor** (`message.created_at`, que viaja aditivo como
  `serverCreatedAt` en el DTO): no reordena por la hora visible de WhatsApp;
  `antes` antepone, `despues` y los eventos en vivo añaden al final, dedup por
  `id`, estados monotónicos y sin mezclar páginas si el cursor pedido ya no es
  el del tramo. Si una página de «últimos» no solapa y aún hay historia
  anterior, reinicia a la última página. Notas y eventos se intercalan por
  `serverCreatedAt` (llegada), no por la hora de WhatsApp; el `since` del
  catch-up también sale de `serverCreatedAt`.
- **Apertura**: `GET /messages?limit=50` (últimos, al final). Al acercarse
  arriba pide `antes=<cursorAnterior>`; conserva el ancla del mensaje visible
  también cuando las imágenes cargan después. Arriba hay aviso pequeño de
  carga, «Inicio de la conversación» al llegar al principio, botón accesible
  «Cargar mensajes anteriores» y «Reintentar» si falla.
- **Tiempo real y reconexión**: los eventos nuevos se fusionan por `id` sin
  perder los tramos anteriores; los estados no retroceden y los optimistas se
  reconcilian igual. Al reconectar el hilo pide `since=<último - 1 ms>` y
  fusiona; si no hay solape y aún hay más, reinicia a la última página.
- **Saltos**: buscar un mensaje o tocar una cita fuera de lo cargado pide
  `alrededor=<messageId>` y centra/resalta el objetivo; desde esa ventana se
  baja con `despues=<cursorSiguiente>` hasta el presente y hay «Ir a lo
  último». Mientras se ve una ventana antigua, un mensaje nuevo muestra
  «Hay mensajes nuevos» sin mover la vista ni mezclarlo con un hueco. Los dos
  avisos flotan abajo a la derecha, sobre el compositor y sobre un relleno que
  impide tapar la última burbuja; a 390 px se apilan sin montarse.
- **Notas y eventos**: `intercalarNotas(..., { hayAnteriores: true })` omite lo
  anterior al primer mensaje cargado hasta que se llega al inicio; entonces se
  intercala por fecha antes del primer mensaje.
- **Cambio de chat**: cada carga abre una ventana y una respuesta de una
  ventana/chat anteriores se descarta. Se conservan borradores, leídos,
  reenviar, responder, reacciones y la URL.
- **E2E**: `scripts/e2e-hilo-por-partes.mjs` y `tests/e2e/us-hilo-por-partes.md`
  (chat de 180 mensajes con empates de instante, imágenes, nota y evento
  anteriores, cita al mensaje 10, capturas a 1440 y 390).

### Resto de consumidores (pendiente)

Cada consumidor de la lista completa y cómo se adapta:

| Consumidor | Hoy | Fase B |
|---|---|---|
| `src/components/inbox/inbox-client.tsx` (lista) | `fetch("/api/conversations")` sin límite y `setConversations` reemplaza todo | Primera página con `limit=30` y filtros activos (`q`, `stage`, `channel`, `porVencer`, `deAnuncios`, `filter`); «Cargar más»/scroll con `cursorSiguiente`; dedup por `id`; en `message.new`/`conversation.updated`/reconexión recargar la primera página y fusionar (no reemplazar lo cargado), o recargar la ventana visible |
| `conversation-list.tsx` (filtros y pestañas) | filtra, busca, ordena y cuenta en memoria sobre toda la lista; `fijadosPrimero` en cliente | Mandar los filtros al servidor (mismos nombres del contrato); conservar borradores/estado local; los contadores de pestañas salen de `resumen` (sin filtros) o de totales que se añadan al modo página si se exigen exactos con filtros; los fijados ya llegan arriba |
| `app-nav.tsx` (menú) | `fetch("/api/conversations")` completa para `unread`, `chats` y `publicarParaEsperando` | `GET /api/conversations/resumen` para `noLeidos`, `chatsSinLeer` y `esperando.clientes`; `publicarParaEsperando` acepta la forma reducida `{id,nombre,desde,hasta}` (o se adapta en `esperando/estado.ts`); refresco por eventos/`RESPALDO_MS` solo del resumen |
| `components/esperando/aviso-esperando.tsx` + `estado.ts` (cintillo y aviso 15 min) | esperas derivadas de la lista completa publicada por Bandeja/menú | `useEsperas`/aviso toman `resumen.esperando.clientes` (misma forma que `Espera`); la pestaña «Esperando» de la Bandeja pide `?filter=esperando&limit=…` paginado; se conserva la cookie `ferrychat-esperando` |
| `app-nav.tsx` avisos del sistema (`onMessageNew`) | busca el nombre del contacto en la lista completa | Resolver el nombre con la página cargada si la Bandeja está abierta o con una consulta acotada; si no está, aviso genérico; no volver a bajar la lista entera |
| `atajos-globales.tsx` (Ctrl+K) | `fetch("/api/conversations")` completa si no hay lista vigente | consulta acotada `GET /api/conversations?q=<texto>&limit=8` con debounce (o la página ya cargada); búsqueda por nombre/teléfono en servidor |
| `components/inbox/forward-dialog.tsx` (reenviar) | recibe `conversations` completas del padre y filtra destinos en cliente | Selector paginado/buscable: `limit=30` con `q` y `cursorSiguiente`; conserva filtros de `composer.media` y `windowOpen` |
| `components/inbox/use-fijar.ts` (fijar/desfijar) | actualiza `pinnedAt` local y recarga completa | Aplicar la respuesta al chat y recargar la primera página del modo paginado (o mover localmente) sin bajar toda la lista; el servidor ya fija el orden y no repite |
| URL `?conversation=` (y `?contact=`) en `inbox-client.tsx` | espera a que la conversación esté en la lista completa; relee la lista una vez si no está | Resolver por id contra el servidor (añadir `GET /api/conversations/{id}` o un filtro puntual) y no depender de la página cargada; `?contact=` con búsqueda/consulta acotada; si no existe, limpiar la URL como hoy |
| `inbox-client.tsx` hilo de mensajes | `GET /messages` completo; SSE añade y `refetch` total; salto busca el mensaje en el DOM | `limit=50` inicial (últimos, ascendentes); scroll hacia arriba con `antes=cursorAnterior`; `despues=cursorSiguiente` para huecos; `alrededor=<messageId>` para el buscador de mensajes y citas fuera de lo cargado; fusionar SSE/pendientes deduplicando por `id` y recargar solo si el evento cae fuera de la ventana |
| Catch-up con `since` (reconexión SSE: lista e hilo) | `refetch` completo de lista y mensajes | Lista: `GET /api/conversations?since=<ISO>&limit=…` recorriendo `cursorSiguiente` si hay cambios y fusionando por `id` (los fijados y el orden los decide el servidor; recargar primera página si se movió arriba). Hilo: `GET /messages?since=<ISO>` + página/`alrededor` según haga falta; dedup por `id`; nunca cargar el historial entero |
| `components/inbox/resultados-mensajes.tsx` / citas | al tocar un resultado se abre el chat y `refetchMessages` completo; `message-thread` hace scroll al nodo | `abrirMensaje` pide la ventana `alrededor=<messageId>` y centra en ese mensaje; si la cita apunta a un mensaje fuera de la ventana, cargar su `alrededor` o un tramo adyacente |
| Pruebas/arnés de Fase B | e2e esperan la lista completa en una petición y filtros en cliente | Añadir e2e de scroll/«cargar más», filtro/búsqueda en servidor, fijados entre páginas, salto a mensaje antiguo por `alrededor`, y aviso/cintillo con `/resumen` |
