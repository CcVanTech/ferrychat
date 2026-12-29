# Plan — 133

## Constitution Check

- I: la cédula es dato personal; se corta en el servidor y no va a logs, eventos, Actividad ni IA.
  Sin secretos nuevos (no se cifra: se busca por ella, como el teléfono).
- III: todo con `scoped()`; el `id` del CSV se resuelve dentro de la organización.
- II: sin dependencias. IV: reimportar es idempotente. VI/IX: este ciclo y E2E.
- Sin violaciones. Revisión independiente de seguridad antes de cerrar (permisos y datos).

## Datos (una migración aditiva, `0059` si sigue libre)

- `contact`: `national_id text`, `email text`, `city text`; índice `(organization_id, national_id)`
  **no único**.
- `customer_order`: `payment_follow_up_note text`, CHECK `char_length(...) <= 200`.
- Todo nullable, sin backfill. **Sin** CHECK «nota implica fecha»: una imagen anterior que quite la
  fecha tras un retroceso fallaría. La puerta de escritura lo garantiza y limpia notas huérfanas.

## Decisiones técnicas

- `src/lib/datos-contacto.ts` (puro): normalizar, verificar, formatear para CSV y esquemas zod.
  Lo comparten ficha, alta, importador y exportador.
- `src/server/contactos-acceso.ts`: `veCedula(session) = !session.credencial && permite(session,
  "contactos.editar")`. **Una sola puerta**: no basta `permite`, porque sin política aplicada da
  `true` a una llave.
- `serializeContact(..., extras)` cerrado por defecto: sin `extras` no agrega ninguno de los tres.
  La sesión pide `correo`/`ciudad`, y `cedula` solo con `veCedula`. `listarDirectorio` recibe
  `incluirDatos` e `incluirCedula`, ambos `false` por defecto; la búsqueda por cédula depende del
  segundo.
- Entrada por credencial: se descartan los tres campos antes de escribir (hoy zod ya ignora llaves
  desconocidas; se conserva ese contrato en v1).
- `contactos.exportar`: catálogo `{ requiere: ["contactos.ver"] }`, sin `credencial`. Admin lo hereda
  del catálogo; Supervisor/Vendedor/Bodega no. Handler: `permite(session, "contactos.exportar",
  canConfigure(role))` y rechazo de credenciales.
- `POST /api/contacts/export.csv` (filtros en el cuerpo, para no dejar una cédula en la URL), mismos filtros y `condicionesDeFiltro` del directorio;
  `anotarExportacion(session, "contactos", csv)` (el tipo ya existe en `TIPOS_DE_DATOS`).
- Importación: `contacts[]` gana `id?`, `cedula?`, `email?`, `city?`; cuerpo gana `actualizar?`;
  respuesta gana `updated`, `cedulasRepetidas`. Todo aditivo. `cantidad` en Actividad =
  nuevos + actualizados.
- Aviso de repetida: `POST`/`PATCH` devuelven `cedulaRepetida: [{id,name}]` (máx. 5) solo si
  `veCedula`.
- Nota: el `PATCH .../payment-follow-up` admite `note?` (ausente = conservar; vacío = `null`;
  `paymentFollowUpDate: null` la borra; nota sin fecha = 422). `changed` la considera.
  `proyectarPedidoComercial` la anula en pedidos sin contacto identificado.

## Inventario de superficies

`C` = cédula, `E/C` = correo y ciudad.

| Superficie (archivo:línea) | C | E/C |
|---|---|---|
| `GET /api/contacts` (`server/http/contacts.ts:52`, `contactos-directorio.ts:151-183,246`) | editores | sí |
| `POST /api/contacts` (`server/http/contacts.ts:90-145`) | editores | sí |
| `GET /api/contacts/[id]` (`server/http/contact.ts:28`) | editores | sí |
| `PATCH /api/contacts/[id]` (`server/http/contact.ts:79-130`) | editores | sí |
| `POST /api/contacts/import` (`app/api/contacts/import/route.ts:33`) | entrada: editores | entrada |
| `POST /api/contacts/export.csv` y `POST /api/contacts/search` (nuevos) | editores | sí |
| `serializeContact` (`server/contacts.ts:7`) | cerrado por defecto | cerrado por defecto |
| Direcciones, consentimiento, iniciar conversación (`app/api/contacts/[id]/*`) | no | no |
| Vista previa/borrado de privacidad (`server/privacidad/datos.ts:404`, `evaluar-borrado.ts:85`) | sin valores | sin valores |
| Copia de datos personales JSON/PDF (`server/privacidad/datos.ts:157`, `pdf.ts:207`) | solo editores; si no, se declara omitida | sí |
| API v1 (`app/api/v1/contacts/**`, reutiliza los handlers) y `server/api-v1/openapi.json:94-262` | no | no |
| MCP (`server/mcp/herramientas.ts:75-165`) | no | no |
| Conversaciones: internas, v1 y SSE (`server/inbox/queries.ts:880`, `events/bus.ts`) | no | no |
| Buscar mensajes, resumen, reacciones, envío (`server/inbox/*`) | no | no |
| `GET /api/bot/context` (`app/api/bot/context/route.ts:128-141`), ficha (`server/bot/ficha.ts`), bot openapi | no | no |
| Despacho (`server/brains/deliver.ts:233-283`, `contract.ts`) | no | no |
| Pipeline (`server/pipeline/board.ts:283-366`), Citas (`server/agenda/queries.ts:59`, `service.ts:674`) | no | no |
| Pedidos, envíos, etiquetas (`app/api/orders/route.ts:165`, `orders/detalle.ts:38`, `envios.ts:47`, `etiquetas.ts:45`) | no | no |
| Analítica y atribución (`server/analytics/*`, `attribution/conversions.ts:303`) | no | no |
| Ingesta, identidad, Laboratorio (`server/inbox/identity.ts`, `messenger/ingest.ts:203`, `lab/*`) | no escriben | no escriben |
| Actividad (`server/actividad/servicio.ts:369,501`) | solo cantidades | — |
| Logs y auditoría (`lib/log-seguro.ts:161`, `server/permisos/auditoria.ts`) | nunca | nunca |

**Nota de cobro**: el pedido se esparce entero en `app/api/orders/route.ts:138,214,245`,
`server/orders/listado.ts:189-200` y `detalle.ts:78`; todo exige `pedidos.ver`/`operar`
(`lib/permisos/superficies.ts:56-63`). `envios.ts:47` usa lista cerrada (bodega no la ve). La copia
de privacidad ya excluye texto libre; `avisosInternosDeCobro` (`modalidades-cobro.ts:105`) también.
El lote 4 debe revisar cada respuesta que devuelva `customerOrder`.

Borrado de datos: el borrado de persona sigue bloqueado (118); vaciar los campos en la ficha es la
vía para quitarlos. `scripts/reset-instancia` no requiere cambios (borra tablas).

## Riesgos

- `?q=<cédula>` viaja en la URL como hoy el teléfono: la app no registra consultas
  (`rutaSegura`), pero el proxy del operador puede. La dirección del navegador también conserva
  filtros (`contacts-client.tsx:176-181`).
- `contactos.importar` sin `editar` puede fijar correo/ciudad en contactos **nuevos** (igual que hoy
  fija nombre); no puede actualizar ni tocar cédulas.
- Excel en equipos con separador `,` (limitación ya documentada en 131).
- Reimportar más de 2000 contactos exige partir el archivo.
- La regla de 10/13 dígitos es de Ecuador; el campo es opcional.
- La cédula que el cliente escriba en el chat, notas o ficha libre sigue visible para la IA como
  hoy: fuera de este cambio.

## Pruebas

- **Unitarias** (`tests/unit/`): `datos-contacto` (normalización, verificador, ceros, científica,
  formula guard); `contactos-csv` (ida y vuelta, incluida la simulación de Excel); `importar-*`;
  permisos (`permisos-evaluador`, `-dependencias`, `-negativas`, `equipo-vista`); contrato de
  `serializeContact` cerrado; `despacho-contrato` sin cambios; Actividad.
- **Postgres** (`tests/postgres/datos-cliente.test.ts`, `seguimiento-cobro.test.ts`,
  `privacidad-exportacion.test.ts`): migración sobre datos viejos; aislamiento entre
  organizaciones; matriz sesión/ver/editar/llave, con y sin política; búsqueda sin fuga (mismos
  resultados y totales); upsert sin borrar y repetible; auditoría fallida = sin CSV; nota y fecha.
- **E2E**: `us-contactos.md`, `us-importar.md`, `us-seguimiento-cobro.md` con
  `e2e-contactos.mjs`, `e2e-importar.mjs`, `e2e-seguimiento-cobro.mjs`; 375/800/1440, claro y oscuro.
- Cierre completo, con build (permisos y migración).
