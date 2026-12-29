# E2E — Inventario, pedidos manuales y vistas del cajón (080/082)

Arnés: [`scripts/e2e-pedidos.mjs`](../../scripts/e2e-pedidos.mjs). Specs:
[080 — Inventario y pedidos](../../specs/080-pedidos-inventario/spec.md) y
[082 — Vistas del cajón](../../specs/082-cajon-pedido-vistas/spec.md).

Precondición: app viva sobre una base migrada, con `PEDIDOS=on`,
`WA_MOCK_ENABLED=true` y `META_GRAPH_BASE_URL` apuntando al wa-mock de la
propia app (`http://<host>:<puerto>/api/dev/wa-mock/graph`). No hace falta
cerebro ni llave de IA. El arnés no envía nada a WhatsApp real: el wa-mock
intercepta la Graph API. Para el smoke completo, enciende también
`CHANNELS=whatsapp,instagram`, apunta `IG_GRAPH_BASE_URL` al mismo mock y
configura `META_APP_SECRET` y `META_WEBHOOK_VERIFY_TOKEN` sintéticos tanto
en la app como en el arnés. El entrante firmado de Instagram crea un
contacto sin teléfono; el alta manual de contactos exige uno.

```bash
BASE_URL=http://localhost:3000 \
E2E_EMAIL=duena@negocio.test E2E_PASSWORD='…' \
node scripts/e2e-pedidos.mjs
```

`BASE_URL` también acepta el nombre histórico `APP_BASE_URL`; las credenciales
salen de `E2E_EMAIL` / `E2E_PASSWORD`. Ejecuta **solo sobre una instancia
aislada y desechable**: el arnés cambia las conexiones de WhatsApp/Instagram
y crea datos con un sufijo por corrida. Con `pnpm e2e pedidos --sin-ui` (o `E2E_SIN_UI=1`) se
salta el smoke de navegador (CI sin Chromium). Sale con código 1 si algún check
falla.

Escenarios parciales para iterar (no sustituyen la corrida completa; no
admiten `--sin-ui`): `pnpm e2e pedidos --solo=cajones` (D11; alias
`--solo-cajones`), `--solo=seleccion` (selección en las tarjetas de Inventario)
y `--solo=barra` (barra y fila de Pedidos, y barra de Inventario).

## D1 — El borrador no descuenta; la confirmación sí

1. Se crea un artículo con stock 3 y mínimo 2.
2. Un entrante por el wa-mock abre la conversación; desde ella se crea un
   borrador de 2 unidades con dirección.
3. El pedido queda en `borrador`, con `totalMinor = 0` (todavía no hay
   snapshot) y **el stock sigue en 3**. No hay movimiento de confirmación.
4. Confirmar responde `changed: true`; el stock baja a 1 y aparece **un**
   movimiento `confirmacion` ligado al pedido (`-2`, saldo 1).
5. El total confirmado es el snapshot: `2 × 10.00 = 20.00`, no un recálculo.

## D2 — Estados humanos

6. Confirmado → `preparando` → `entregado`, cada paso por acción humana y con
   su evento en el historial.
7. Un pedido `entregado` **no** se puede cancelar: 409 `invalid_state`, sin
   movimiento de cancelación.

## D3 — Cancelación con reversa única

8. Segundo pedido de 1 unidad: confirmar deja el stock en 0.
9. Cancelar lo repone a 1 con **un solo** movimiento `cancelacion` (`+1`,
   saldo 1).
10. Cancelar otra vez es idempotente (`changed: false`) y no duplica el
    movimiento.

## D4 — Un pedido, tres vistas

11. El mismo ID (`ord_…`; la longitud no es contrato) aparece en
    `GET /api/orders` (pantalla Pedidos) y en
    `GET /api/orders?contactId=…`, que es exactamente lo que consulta el
    detalle del trato en Pipeline.

## D5 — Camino infeliz: vender más que la existencia

12. Un borrador de 5 unidades con stock 1 se crea (crear no descuenta).
13. Confirmarlo responde 409 `insufficient_stock`.
14. El pedido sigue en `borrador`, sin totales, **sin ningún movimiento** y
    con el stock intacto: no queda una venta a medias.

## D6 — Smoke de UI (Playwright)

15. En la Bandeja, el panel **Pedidos** de la conversación crea un borrador
    buscando el artículo en **Buscar en catálogo**, agregando una unidad,
    eligiendo **Entrega a domicilio** y escribiendo la dirección.
16. El detalle `/orders?pedido=…` muestra el **total estimado** del borrador
    (no `USD 0.00`), el importe del renglón y el botón **Confirmar pedido**.
17. Tras confirmar, el detalle muestra el total congelado y deja de ofrecer
    la confirmación, sin errores de JavaScript.
18. Inventario avisa **Stock bajo** cuando la existencia llega al mínimo.

## D7 — Recuperación de pedidos

19. Cancelar un confirmado repone el stock; reabrirlo (`cancelado → borrador`)
    lo deja en borrador **sin tocar el stock ni crear movimientos**. Un
    `entregado` no se reabre (409).
20. UI: en la Bandeja, **Más acciones → Cancelar pedido…** muestra el aviso
    «Deshacer»; deshacer deja borrador sin
    tocar el stock. «Reabrir como borrador» aparece en un cancelado y **no**
    en un entregado (que tampoco ofrece «Cancelar pedido»).

## D8 — Movimientos paginados

21. `GET /api/inventory/movements?itemId=…&pagina=N` responde
    `{items,total,pagina,paginas}` (20 por página); una página fuera de rango
    sirve la última; `pagina=0` o ilegible es 400.
22. UI: `/inventory?vista=movimientos` muestra «N movimientos · Página X de Y»
    con los números de la API, navega a la página 2 y el filtro por tipo
    vuelve a la 1.

## D9 — Formulario de ajuste

23. Segmentado Agregar / Quitar / Fijar existencia, vista previa
    («Existencia 5 → 2», «… (ajuste +3)»), botón que refleja la cantidad
    («Quitar 1», «Fijar en N») y bloqueo de quitar más que la existencia o de
    fijar la misma. Aplicar registra «Motivo: nota» en la trazabilidad.

## D10 — Pedido manual sin WhatsApp y Guardar y preparar

24. En **Pedidos → Nuevo pedido**, se busca y elige al contacto de Instagram
    sin teléfono. Se crea un borrador desde el catálogo y se confirma. Una
    lectura de la API comprueba que el pedido pertenece al contacto y no
    tiene una conversación ligada.
25. En el pedido confirmado se cambia la dirección y se añade una nota.
    Se simula HTTP 500 solo en el PATCH de esas dos ediciones. **Guardar y
    preparar** muestra el error, conserva ambos campos escritos y no intenta
    el PATCH de estado. Una lectura real verifica que sigue `confirmado` con
    la dirección y la nota anteriores.
26. Al retirar la simulación y reintentar, la API devuelve el pedido en
    `preparando` con la dirección y la nota nuevas.

El flujo de dominio de D1–D5 no depende del navegador.

## D11 — Vistas del cajón, selección y avisos (082)

El smoke anterior abre el cajón real en **Bandeja**. Este recorrido abre los
mismos componentes en **Pedidos**, en un contexto Chromium nuevo con la sesión
de la prueba. Siembra seis artículos identificables por SKU, con precio 10.00,
stock 4, nombres largos y una foto PNG real. No depende de los nombres ni del
precio de ningún artículo de la demo.

Para verificar 082 sin pasar primero por los recorridos históricos de
Inventario/Pedidos, usa `BASE_URL=http://127.0.0.1:3400 pnpm e2e pedidos --solo-cajones`
en la misma instancia aislada. Este filtro prepara sus propios pedidos de solo
lectura y no necesita Instagram; sí requiere Chromium, WhatsApp mock y
`PEDIDOS=on`. No se puede combinar con `--sin-ui`. `pnpm e2e pedidos` sigue
ejecutando la suite normal con sus comprobaciones históricas intactas.
Si falla «Nuevo pedido», se reporta el fallo y se usa un borrador de API
solo para poder comprobar el detalle. El fallo original sigue contando y
produce salida 1. El resultado de J1 no sustituye ni da por pasado J3.

| Criterios | Qué comprueba el recorrido |
| --- | --- |
| A–D, K | El valor roto de la preferencia cae a Cómoda. Se puede alternar con el pedido vacío. Se agregan seis artículos, se usa `+`/`−`, Enter/Esc/↑/↓, se prueban dígitos, campo vacío, «Máx. 4», `c/u` y el foco. En Lista, tabular recorre casilla → lápiz → casilla de la fila siguiente (la casilla va a la derecha de la fila 1), el foco es visible, y solo el lápiz abre un solo editor con el campo seleccionado; pulsar la fila fuera de sus controles alterna la selección. Segundo toque o cambio de vista cierran el editor. |
| C, E–G | La foto real aparece en Cómoda; en Lista no hay `<img>` y al abrir y recargar el detalle no se solicita la URL de esa foto. Vista, cantidades, orden y selección sobreviven a los cambios de vista que les corresponden. La fila seleccionada cambia de fondo sin borde lateral de acento ni alteración de tamaño; quitar uno o varios y deshacer devuelve las cantidades y posiciones, no la selección. Nuevo puede quedar vacío; en el detalle se mantiene el último artículo con explicación. |
| H–I | En el detalle, un cambio de cantidad vive tras recargar. Se cambian realmente precio y existencias con las API de Inventario; se vence el TTL de cliente sin espera real y se abre/cierra el catálogo para detectar el cambio. Se verifican las dos líneas de aviso, el chip, la franja y el punto de precio. Un 422 simulado **solo** para el PATCH de renglones de ese pedido muestra el error sin limpiar avisos; se comprueba el bloqueo mientras está en vuelo. Reintentar desde la franja aplica ambos cambios, acota a 1 y recalcula el total a 79.00. Otro PATCH responde 409 y la vista/selección y la cantidad persistida se conservan. Un artículo agotado no puede subir de 1. En Nuevo se prueba un cambio de solo precio: el total debe seguir en 10.00 mientras está pendiente y pasar a 19.00 al aplicar. |
| J | Confirmado, preparando, entregado y cancelado: texto de solo lectura, tabla conservada **sin** toggle de vistas (J2/J3, resueltas a favor de conservar la tabla), con cantidad e importe y sin controles de edición. El confirmado tiene foto real para comprobar que no se dibuja en Lista. |
| A0, K2b | En el detalle, el chip de estado («Borrador») está junto al folio y fuera de su título; «Estado del pedido» comparte el contenedor con scroll de «Artículos» (no es fijo, sin borde inferior) y solo «Artículos» es `sticky`. Al abrir el editor de cantidad con clic, el campo y su píldora no tienen `box-shadow` (sin anillo); tras Esc sigue sin anillo. |
| L | Con selección y avisos simultáneos se mide la fila compacta y el desborde en viewports de 360, 375, 420 y 460 px. En 375 px, la última casilla resulta tocable por encima de la barra y la franja; la barra no se desplaza con el cuerpo. Se aplica `data-theme` claro/oscuro a la UI real. Opcional: `E2E_PEDIDOS_CAPTURAS=/ruta/temporal` escribe dos PNG en 375 px. |

> **Edición local del borrador (enmienda a H–I).** En el detalle de un
> borrador un cambio de cantidad, «Quitar»/«Deshacer» y el resultado de «Listo»
> **no hacen `PATCH`**: cambian la copia local, recalculan el total al instante
> y activan «Cambios sin guardar» + «Guardar cambios». Un solo `PATCH` sale al
> guardar, confirmar o «Guardar y preparar»; si el servidor lo rechaza (422/409)
> se muestra el error y se conservan los cambios locales. Pendiente de adaptar
> en `scripts/aux-pedidos-cajones.mjs` (ya adaptado): sin guardar no hay
> `PATCH` y, tras recargar, la franja «Hay cambios sin guardar de esta
> sesión» con «Recuperar» restaura la cantidad; «Guardar cambios» persiste y
> borra la copia; «Actualizar» es local; el 422/409 simulado ocurre **al
> guardar** y conserva los cambios locales; quitar es local hasta guardar.
> Casos nuevos aún sin cubrir en el arnés: (1) «Descartar» de la franja; (2) «Volver a la lista» con cambios abre
> «¿Salir sin guardar?»; (3) Confirmar con cambios guarda y confirma en ese
> orden y, si el guardado falla, no confirma; (4) si `updatedAt` cambió, la
> franja añade «El pedido cambió desde entonces».

> **Fila de Lista (diseño final, spec 082 §C).** Fila 1: título (≤ 2 líneas),
> total en negrita y casilla **a la derecha**. Fila 2: «SKU | ícono de la
> categoría» (tooltip con el nombre; sin categoría no hay ícono ni
> separador) y la cantidad en texto («10 sacos», «10 mil sacos» desde 10 000)
> con el **lápiz**. **Ya no hay chip «×N» ni precio unitario en la fila.**
> Solo el lápiz (`aria-expanded`, `aria-controls`, nombre «Cambiar cantidad
> de X: N unidades») abre el editor; pulsar la fila selecciona. El editor
> (alto ≥ 48 px) lleva «USD x c/u · Máx. N» a la izquierda, en una línea, y el
> stepper de ancho natural (≈ 122 px) a la derecha; «Máx. N» solo cambia de
> color al tope, sin mover nada. Acordeón: un editor a la vez. En el detalle
> de un borrador, una cantidad distinta de la guardada muestra el punto
> «Cambio sin guardar» y el texto en color primario. Las casillas son
> cuadradas en todas las vistas (18 px/radio 5 px en filas; 22 px/radio 6 px
> en tarjetas). En el arnés, `chip()` ahora localiza el lápiz y
> `cantidadEnChip` comprueba el nombre accesible y el texto «N piezas» de la
> fila cerrada; la altura de la fila compacta esperada es de ≈ 48–96 px.

> **Casilla en tarjetas (issue #14, enmienda de la 082).** En «Tarjetas» del
> cajón, del catálogo y de Inventario la casilla va **arriba a la izquierda**,
> con área real de 44 × 44 px sobre la esquina de la imagen y la marca de 22 px;
> no pisa el nombre, el stepper ni «⋯», y marcarla no abre el detalle ni alterna
> dos veces. Probar a 320, 375, 390 px y escritorio. Las filas y tablas no cambian.

Los localizadores usan los roles del spec y los textos actuales. Puntos de
integración si cambia el marcado: `abrirCatalogo()` acepta un disparador
«Agregar»/«Buscar en catálogo», pero el diálogo de búsqueda se sigue llamando
«Buscar en catálogo»; se espera la región «Artículos» y lista semántica
«Artículos del/en el pedido», campo de texto «Cantidad de …», y pie con
«Total estimado». Deshacer se busca a nivel de página por si el aviso usa
portal. Si se cambia la semántica de un control, comprueba primero el contrato
del 082 antes de relajar el selector.

Pendiente de revisión complementaria: contraste/legibilidad de las capturas,
safe area real en dispositivo con recorte, tamaños táctiles, continuidad
aproximada del scroll al alternar y ausencia de anuncios duplicados con lector
de pantalla. Este recorrido no simula permisos de otro rol, indisponibilidad
de `localStorage` ni cada ruta de error de red/validación; el 422 y el 409
son respuestas sintéticas del navegador, no fallos reales del servidor.

## D12 — Fila compacta y pedidos fijados del panel (083, criterios A–F y H)

Manual con Playwright (el arnés `scripts/e2e-pedidos.mjs` solo abre filas por su
nombre accesible, `…Abrir el pedido`, que se conserva). Contacto con ≥ 4 pedidos
en estados distintos y un total de seis cifras con símbolo.

1. **Fila (A, B)**: a 1440 y 375 px, folio, chip y total comparten línea; la
   segunda línea es gris y más pequeña; sin desbordes en fila ni panel, tampoco
   en «Pedidos actuales» (Detalles) ni en el historial; altura ≥ 44 px.
   Tabulación: abrir pedido → fijar → siguiente fila.
2. **Fijar (C, E)**: fijar el 3.º y luego el 1.º los deja arriba en ese orden, el
   resto intacto; «Fijar pedido» ↔ «Quitar fijado» con `aria-pressed` y `title`;
   fijar no abre el pedido y el foco se queda en el botón; quitar devuelve el
   lugar. Fijar en «Pedidos actuales» se ve en la lista y viceversa.
3. **Persistencia (F)**: recargar conserva el orden; `ferrychat.pedidos.fijados`
   con `{`, con ids inexistentes o con elementos no cadena no da errores y la
   lista queda normal; con `Storage.prototype.setItem` lanzando, fijar funciona
   en la pestaña.
4. **Filtro (E5)**: un fijado excluido por el filtro no aparece; al quitar el
   filtro reaparece fijado.
5. **Tema y móvil (H)**: claro y oscuro a 1440 y 375 px sin desbordes.

Lógica pura en `tests/unit/pedidos-fijados.test.ts`.

## D13 — Entrega, direcciones del cliente, origen y modo de prueba (087)

Arnés: [`scripts/e2e-entrega.mjs`](../../scripts/e2e-entrega.mjs)
(`pnpm e2e entrega`; `E2E_SIN_UI=1` o `--sin-ui` salta el navegador). Misma
precondición que arriba (PEDIDOS, wa-mock). El smoke de UI reutiliza el
catálogo del cajón. Spec: [087](../../specs/087-entrega-y-direcciones/spec.md).

1. **Origen**: un contacto nuevo por el wa-mock nace con origen `whatsapp`;
   `PATCH /api/contacts/[id]` con `origin: "instagram"` lo cambia; con un valor
   fuera de la lista da 422 y no cambia; otro entrante no pisa lo fijado a mano.
2. **Direcciones**: la primera es principal; marcar otra deja UNA sola
   principal; **camino infeliz**: sin calle (o solo espacios), llaves extra o
   textos largos dan 422 y no guardan nada parcial; contacto inexistente, 404;
   sin sesión, 401.
3. **Pedido a domicilio**: con `deliveryAddressId` copia el texto en orden fijo
   (calle, sector, ciudad, referencia, una línea por dato) y guarda la fecha.
   Editar o eliminar la dirección guardada **no** cambia el pedido.
4. **Camino infeliz del pedido**: domicilio sin dirección → 422
   `address_required`; fecha inválida (`2026-02-30`, `24/12/2026`, `mañana`) →
   422 y no se crea el pedido; dirección que no es del cliente → 422
   `invalid_address`; retiro conserva la fecha pero no dirección ni vínculo.
5. **Edición por estado**: confirmado permite cambiar fecha y dirección (otra
   guardada copia su texto) y deja un evento `fecha` SIN la fecha ni la
   dirección; el tipo sigue bloqueado (409 `field_locked`); entregado es de
   solo lectura (409 `invalid_state`).
6. **UI (smoke)**: «Modo de prueba» visible con mocks activos; en «Nuevo
   pedido» a domicilio la principal viene preseleccionada; «Mañana» guarda la
   fecha de mañana del navegador; «+ Nueva dirección» sin marcar «Guardar para
   próximos pedidos» deja la dirección solo en el pedido.

7. **Revisión (P1-02, P1-04, P2-06…)**: reintentar el alta con los mismos datos
   normalizados devuelve la existente (200, `created: false`); ids de ruta inválidos,
   422; tras editar la dirección guardada, el pedido reabierto sigue con la original y el
   detalle la marca como «Dirección del pedido» (la viva sale aparte y sin marcar); elegir
   de nuevo el mismo id aplica el texto actual; flechas entre Hoy/Mañana y
   Retiro/Domicilio; foco en «Calle y número» y de vuelta al cancelar. Los avisos
   flotantes de «clientes esperando» se cierran antes de pulsar (`cerrarAvisoEsperando`).

8. **Barra y fila de Pedidos (tanda 1, maqueta aprobada)**: la forma de la barra
   depende del ANCHO DEL CONTENIDO (container query `barra-pedidos`, no de la
   ventana): con 1100 px o más, buscador y filtros en una fila; por debajo, buscador
   a todo el ancho y «Filtros», su derecha a 12 px, que abre el panel con
   Estado, Entrega y Fecha (Escape cierra y devuelve el foco). «Con saldo» es un
   botón-chip (`aria-pressed`) y «Limpiar filtros» solo aparece con filtros activos. La
   fila R2-b mide 72 px: línea 1 hora · folio (mono) · nombre (trunca con «…»);
   línea 2 entrega (icono + texto), estado y cobro; columna derecha de 96 px (80 px
   bajo 420 px de caja) con el total arriba y «Saldo $X» ámbar abajo (hueco
   reservado sin saldo; 7 px entre ambos y ≥ 16 px hasta el texto).

   **Filtro por entrega y resumen en la pestaña Pedido**: en Pedidos, el selector
   «Filtrar por entrega» ofrece Todas / A domicilio / Retiro y se combina con la
   búsqueda, el estado, la fecha y «Con saldo»; el contador y el estado vacío
   respetan el filtro y «Limpiar filtros» limpia también la entrega. En Lista cada
   fila lleva un indicador Truck/Store con `aria-label`; en Tabla hay columna
   «Entrega» (icono + texto). El detalle (Pedidos y Bandeja) muestra arriba de la
   pestaña Pedido una tarjeta compacta de solo lectura con tipo, fecha amigable y
   dirección limitada a dos líneas (`line-clamp-2`), y el botón «Editar en Entrega»
   (hitbox ≥44 px) que cambia a la pestaña Entrega llevando el foco a la pestaña
   activa. Un domicilio sin dirección —local o guardado— se pinta con tokens de
   warning («Falta la dirección») y los cambios locales de tipo/fecha/dirección
   muestran el estado efectivo con «Sin guardar». En entregados/cancelados sigue
   siendo solo lectura. Sin desborde horizontal a 1440, 390 y 360 px.

Lógica pura en `tests/unit/pedidos-entrega.test.ts`, `tests/unit/listado-filtros.test.ts`,
`log-seguro.test.ts`, `contacto-direcciones-schema.test.ts`, `origen-contacto.test.ts` y
`borrador-pedido-local.test.ts`; Postgres: `pnpm test:pedidos:postgres --suite=entrega`.

## Cómo levantar una instancia aislada

Para no tocar la instancia del dueño (3300/55432), usa puertos libres y una
base temporal. Ejecuta desde una copia del código sin archivos `.env*` de
otra instancia (se conserva `.env.example`), con las dependencias instaladas.
Para el smoke necesitas Chromium (`pnpm exec playwright install chromium`)
o Chrome del sistema. El disco de medios también debe ser aislado y escribible:

```bash
docker run -d --rm --name ferrychat-pedidos-pg \
  -e POSTGRES_PASSWORD=pedidos -p 127.0.0.1:55433:5432 postgres:16-alpine

export DATABASE_URL='postgresql://postgres:pedidos@127.0.0.1:55433/postgres?options=-c%20timezone%3DUTC'
pnpm db:migrate

export META_WEBHOOK_VERIFY_TOKEN='e2e-pedidos' META_APP_SECRET='e2e-pedidos-meta-secret'
export IG_GRAPH_BASE_URL=http://127.0.0.1:3400/api/dev/wa-mock/graph
export MEDIA_DIR="$(mktemp -d)"

APP_BASE_URL=http://127.0.0.1:3400 \
BETTER_AUTH_SECRET='e2e-pedidos-secret-123456' \
ENCRYPTION_KEY="$(openssl rand -base64 32)" \
META_GRAPH_API_VERSION=v25.0 \
WA_MOCK_ENABLED=true META_GRAPH_BASE_URL=http://127.0.0.1:3400/api/dev/wa-mock/graph \
OPENROUTER_BASE_URL=http://127.0.0.1:3400/api/dev/ai-mock \
PEDIDOS=on CHANNELS=whatsapp,instagram \
  pnpm dev --turbo -H 127.0.0.1 -p 3400

# En otra terminal, exporta DATABASE_URL, META_WEBHOOK_VERIFY_TOKEN,
# META_APP_SECRET e IG_GRAPH_BASE_URL con los mismos valores.
# Primero crea una cuenta dueña en http://127.0.0.1:3400/register y usa sus datos:
export E2E_EMAIL='duena@negocio.test' E2E_PASSWORD='contraseña-local-de-prueba'
# Solo sobre la base temporal: --reset elimina todos los datos de dominio.
pnpm seed --cliente ferreteria --reset
BASE_URL=http://127.0.0.1:3400 pnpm e2e pedidos
```

Al terminar: detén la app, ejecuta `docker rm -f ferrychat-pedidos-pg` y
elimina el directorio temporal de medios creado para esta corrida.

## D14 — Abonos, saldos y pestañas del pedido

Con `PEDIDOS=on`, el mock de WhatsApp de la precondición y una sesión dueña,
ejecutar `BASE_URL=http://localhost:3108 pnpm e2e cobro`. El arnés crea los
pedidos confirmados y el chat de prueba.

- Desde Pedido, pulsar → para llegar a Entrega y → para llegar a Cobro.
  Comprobar foco y selección de pestaña, folio persistente y pie con
  «Registrar abono». Abrir el formulario: foco en importe, valor inicial
  igual al saldo y primera forma activa seleccionada.
- Sobrepasar el saldo: se muestra error y no queda ningún abono. Registrar
  un abono parcial; ver Abonado, el saldo y su referencia; completar y ver
  Pagado. Anular con motivo: recuperar saldo y ver el abono tachado.
- Con abonos activos, volver a borrador falla; cancelar advierte el importe
  registrado, no devuelve dinero y conserva lo abonado.
- Ver «Con saldo» en Pedidos. Desde el contacto en Bandeja, elegir el folio
  específico si hay varios pendientes; la alerta abre ese pedido en Cobro.

## Auditoría previa a producción

- Con un borrador abierto, cambiar el precio o el IVA del artículo en otra
  pestaña y confirmar: sigue en borrador, avisa y muestra el total nuevo;
  confirmar otra vez lo registra. La existencia solo baja en el segundo intento.
- Supervisor con la excepción «Anular abonos» ve y usa la acción (sin
  devoluciones). Admin con ese permiso retirado no la ve y la ruta responde 403.
- Un perfil con «Exportar datos» sin ver precios recibe 403 en el CSV del
  catálogo y del respaldo.
- En producción, la Bandeja vacía no ofrece demo y `POST /api/seed/demo` da 404.
- Cobertura automatizada: `tests/postgres/auditoria-produccion.test.ts`.
