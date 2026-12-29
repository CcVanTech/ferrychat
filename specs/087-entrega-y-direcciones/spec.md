# 087 — Entrega y direcciones del cliente (T1 de la tanda 1 del #14)

**Tipo:** ligero · **Estado:** implementado · **Migración:** ninguna (usa el esquema 0040 de la spec 086)
**Detrás de:** `PEDIDOS=on` (404 sin la bandera), salvo el origen y el aviso.

## Qué cambia

> **Ficha del contacto (P1-01):** la gestión de direcciones en la ficha (lista, alta,
> edición, borrado y «Marcar como principal») es de **T6 (Contactos)**, que reutiliza
> estas rutas. T1 solo usa las direcciones dentro del flujo del pedido y no agrega nada
> a la ficha del panel de la Bandeja.

1. **Direcciones guardadas del cliente.** `GET/POST /api/contacts/[id]/addresses` y
   `PATCH/DELETE /api/contacts/[id]/addresses/[addressId]` (`src/server/contacts-addresses.ts`).
   Campos: alias (`label`, ≤ 60), calle y número (`street`, obligatoria, ≤ 200),
   ciudad y sector (≤ 100), referencia (≤ 300). Una sola principal por contacto:
   la primera que se crea lo es; marcar otra libera la anterior (el contacto se
   bloquea para serializar marcas simultáneas); si se elimina la principal NO se
   promueve otra sola. Sin calle no se guarda nada (422).
   **El alta es idempotente:** si el contacto ya tiene una dirección con la misma calle,
   ciudad, sector y referencia (sin distinguir mayúsculas ni espacios sobrantes; el alias no
   cuenta), `POST` devuelve la existente —**200** con `created: false`— en lugar de crear
   otra; si crea, responde **201** con `created: true`. La existente no cambia (ni alias ni
   principal). Así un reintento tras un corte no duplica. Los parámetros de ruta `id` y
   `addressId` se validan con Zod (`[A-Za-z0-9_-]`, 1–64): inválidos → **422**
   `invalid_params`.
2. **Pedido.** `POST /api/orders` y `PATCH /api/orders/[id]` aceptan
   `deliveryDate` (`AAAA-MM-DD` real, o `null` en el PATCH) y `deliveryAddressId`.
   Al elegir una dirección guardada se **copia** su texto a `delivery_address`
   (orden fijo: calle, sector, ciudad, referencia; una línea por dato, sin el
   alias); `delivery_address_id` queda solo como dato de origen. Editar o borrar
   la dirección guardada no cambia el pedido; escribir texto a mano suelta el
   vínculo. Con retiro no hay dirección ni vínculo, pero se conserva la fecha
   (de retiro). `camposEditables`: `deliveryDate` y `deliveryAddressId` se editan
   en borrador, confirmado y preparando (como la dirección). El DTO del pedido
   los devuelve. Evento nuevo en el hilo y en «Cambios del pedido»: «Fecha de
   entrega del pedido X cambiada» (`order_change_event.kind = 'fecha'`, que es un
   enum de TypeScript sin CHECK en la base: no hay migración), **sin** la fecha
   ni la dirección (regla de PII de `textoEventoPedido`).
   Una dirección guardada que se borra entre la lectura y la escritura del pedido da el
   error tipado `invalid_address` (422), nunca un 500: la lectura toma `FOR KEY SHARE` (el
   borrado espera) y, por si acaso, se traduce la violación de la FK `delivery_address_id`.
3. **UI de Entrega** (Nuevo pedido y detalle): Retiro / A domicilio; fecha Hoy,
   Mañana u Otra fecha (selector nativo, con «Quitar fecha»); direcciones del
   cliente con la principal preseleccionada, «+ Nueva dirección» en línea y la
   casilla «Guardar para próximos pedidos» (sin marcarla, la dirección va solo al
   pedido). Si se guarda, primero se crea la dirección y después se envía su id;
   si el pedido falla luego, un reintento no la duplica. El resumen plegado del
   detalle muestra tipo, fecha y alias («A domicilio · Mañana · Casa»).
   **El detalle muestra la copia del pedido (P1-02):** «Dirección del pedido» es el
   `delivery_address` guardado y se marca por defecto, aparte de la lista viva del
   cliente. La lista viva solo aplica un cambio **explícito** (elegir una guardada, incluso
   el mismo id con otro texto: se envía `deliveryAddressId` y el servidor copia el texto de
   ese momento); no se infiere la intención comparando ids. Si el pedido falla tras guardar
   una dirección nueva, el mensaje dice que la dirección sí quedó guardada.
   **Teclado y foco (P2-06):** Retiro/Domicilio, Hoy/Mañana/Otra y las direcciones son
   `radiogroup` con foco itinerante (Tab entra en la opción marcada; flechas, Inicio y Fin
   cambian), vía `GrupoOpciones`. «+ Nueva dirección» mueve el foco a «Calle y número» y
   «Cancelar» lo devuelve al botón que la abrió.
4. **Origen del cliente** (`contact.origin`, `// PROVISIONAL PROV-04`): select en
   la ficha del panel del contacto con la lista cerrada Instagram, Facebook,
   TikTok, WhatsApp, Otro (`PATCH /api/contacts/[id]` con `origin`, 422 fuera de la
   lista). Al **crear** un contacto por la ingesta se prellena con el canal
   (whatsapp→whatsapp, instagram→instagram, messenger→facebook, tiktok→tiktok) o
   con la red del anuncio si su URL es de Instagram/Facebook. Solo escribe donde
   `origin` es NULL: nunca pisa un origen fijado a mano.
   También lo acepta `PATCH /api/v1/contacts/{id}` (la v1 reutiliza el handler): cambio
   **aditivo** del contrato público, documentado en `openapi.json` (enum + null) y probado en
   `tests/unit/api-v1.test.ts`. El MCP no lo expone.
5. **Aviso «Modo de prueba».** Franja fija y pequeña en el layout de `(app)`, solo
   con `WA_MOCK_ENABLED=true` fuera de producción (`isMockEnabled`).

## Decisiones

- **«Hoy» y «Mañana» salen del reloj del navegador** de quien arma el pedido y el
  servidor guarda solo la fecha (`date`, sin hora ni zona). No depende de UTC ni
  de la zona de la Agenda; la lógica pura vive en `src/lib/pedidos-entrega.ts`
  (con reloj inyectable para probarla). Un pedido armado cerca de medianoche en
  otra zona puede quedar con la fecha de «ayer» para el negocio: es el límite
  aceptado de usar el reloj del navegador.
- **Copia, no referencia** (D2 del plan): la etiqueta futura (T3) imprime
  `delivery_address`; cambiar la principal del cliente no altera pedidos previos.
- **Copia local del borrador** (`src/lib/borrador-pedido-local.ts`): formato
  versión 2 con `fecha` y `direccionId`; las copias versión 1 se siguen leyendo
  (sin fecha ni dirección elegida) y «Recuperar» no pisa la fecha del servidor con
  una copia v1. La dirección que se estaba escribiendo se guarda como texto.
- El origen es distinto de `contact.source` (fuente del prospecto, 018).

- **Registro de errores sin PII (P1-03):** `withAuth` y `withApiKey` ya no imprimen el error
  bruto (los errores de Drizzle traen los parámetros SQL: dirección, fecha, teléfono). Se
  registra solo nombre del error, código y restricción de Postgres y un id de correlación;
  el id viaja también en la cabecera `X-Request-Id` del 500, que sigue siendo genérico
  (mismo cuerpo y código). `src/lib/log-seguro.ts`; prueba en `tests/unit/log-seguro.test.ts`.

## Fuera de alcance

Catálogo en línea, accesos rápidos del compositor, agrupar eventos del hilo,
recordatorio de cobro, cédula/RUC y exportar contactos.

## Pruebas

Unitarias: `pedidos-entrega`, `contacto-direcciones-schema`, `origen-contacto`,
`pedidos-edicion`, `eventos-pedido-hilo`, `borrador-pedido-local`. Postgres:
`pnpm test:pedidos:postgres --suite=entrega`. E2E: `pnpm e2e entrega` (guion D13
de `tests/e2e/us-pedidos.md`).

## Sugerencia para T0.1

Ninguna: el esquema 086 bastó. (`order_change_event.kind` no tiene CHECK en la
base, así que «fecha» no exigió migración.)

## Pendientes conocidos

- No se verificó en vivo una campaña real con anuncio de Meta/Instagram: el prellenado por
  la URL del anuncio solo está probado con pruebas unitarias.
- No se verificó el comportamiento con cambio de huso horario en vivo: «Hoy» y «Mañana» se
  calculan con el reloj del navegador al pulsar; el `AAAA-MM-DD` guardado no cambia después.
- Si el `UPDATE` del origen falla justo tras crear el contacto, los mensajes siguientes no lo
  reintentan (solo se prellena cuando el contacto es nuevo).
- La gestión de direcciones en la ficha del contacto queda para T6.
