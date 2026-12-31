# API pública v1 y MCP

La API deja que n8n, un script propio o un agente de IA trabajen con el CRM de
un negocio: leer y crear contactos, mover leads, leer conversaciones, dejar
notas, agendar y, con permisos aparte, mandarle mensajes a los clientes o
configurar el agente. Encima de ella vive un servidor **MCP** para que Claude
(Claude Code, claude.ai, la app de escritorio), ChatGPT o cualquier cliente MCP
configure el agente, lo pruebe sin WhatsApp y opere el CRM.

Es un puerto de la API y el MCP de Vocero Cloud (spec
[069](../specs/069-api-mcp/spec.md)). El contrato completo está en
[openapi.json](../src/server/api-v1/openapi.json) y la instancia lo sirve en
`/api/v1/openapi.json` y en **Ajustes → API y MCP → Documentación**.

## Cómo se enciende

```bash
API_V1=on
```

- Módulo opcional, apagado por defecto (como `AGENDA` y `ATRIBUCION`). Sin la
  variable, `/api/v1/*`, `/api/oauth/*`, los `.well-known` del OAuth y
  Ajustes → API y MCP responden 404, antes de mirar ninguna llave. La migración
  `0027_api_v1_mcp` se aplica igual: tablas vacías son inertes.
- No pide credenciales de nadie. `APP_BASE_URL` tiene que ser la URL pública
  con https: de ahí salen la URL base del contrato, los enlaces que la API le
  da al agente y el emisor del OAuth.
- Las llaves se crean en **Ajustes → API y MCP**, y solo el dueño o un
  administrador las ve y las crea. El valor completo se ve una sola vez;
  después solo quedan el prefijo y los últimos 4. Tope: 10 llaves activas.

## Canales: una credencial, una puerta

Desde el contrato 1.2.0 ([ADR-0014](adr/0014-credenciales-por-canal.md)):

| Credencial | `/api/v1/mcp` | resto de `/api/v1/*` |
|---|---|---|
| Token OAuth `vat_` | sí | `403 wrong_channel` |
| Llave `vk_` de canal **API** | `403 wrong_channel` | sí |
| Llave `vk_` de canal **MCP** | sí | `403 wrong_channel` |
| Llave `vk_` **heredada** (anterior) | sí | sí |

- El canal se elige al crear la llave y no se cambia: para otro, se crea otra.
- **Con una llave heredada la confirmación humana del MCP se puede eludir**:
  la misma llave ejecuta esas operaciones por REST sin preguntar. Ajustes las
  marca; para cerrarlo, crea una llave de canal MCP (o API) y revoca la vieja.
- **Actualizar**: quien usara un token OAuth contra la API REST necesita ahora
  una llave de canal API. Las llaves existentes no cambian.

## Cómo se usa

```bash
curl -s https://tu-crm.example.com/api/v1/me \
  -H "Authorization: Bearer $FERRYCHAT_API_KEY"
```

```bash
curl -s "https://tu-crm.example.com/api/v1/contacts?q=martillo" \
  -H "Authorization: Bearer $FERRYCHAT_API_KEY"
```

```bash
curl -s -X POST https://tu-crm.example.com/api/v1/conversations/cv_xxx/notes \
  -H "Authorization: Bearer $FERRYCHAT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"texto":"Llamó para confirmar el pedido"}'
```

## Las reglas que importan

- **Una instancia es un negocio.** La organización sale de la llave y tiene que
  ser la de la instancia: una llave que sobreviviera en una base copiada de
  otra instancia no sirve.
- **Permisos por operación** (143). Cada llave o app lleva operaciones sueltas
  (`contacts.read`, `notes.create`, `agent.update`, `promotions.read`…; tabla en
  `src/lib/permisos/operaciones.ts`). Ninguna arrastra otra ni exige lectura
  general. Lo efectivo, en cada petición: lo concedido ∩ lo que quien la creó
  puede hacer hoy ∩ lo que puede **delegar** (Ajustes → Equipo, áreas
  «Asistentes · …») ∩ módulos encendidos. `GET /me` lo enseña en `operations`.
  Si esa persona deja el equipo, la llave deja de servir.
- **Paquetes anteriores.** `read`, `operate`, `send`, `configure`,
  `catalog_read`, `stock_read`, `orders_read` y `promos_read` siguen valiendo y
  significan exactamente lo que ya permitían. Para operaciones nuevas hay que
  reconectar la app o crear otra llave.
- **Configurar es un permiso aparte** (`configure`) y no arrastra operar: una
  llave para Claude que configura no mueve leads, y una de n8n que mueve leads
  no cambia cómo le habla el agente a todos los clientes.
- **Mandar mensajes es un permiso aparte** (`send`). Respeta la ventana de 24 h
  de WhatsApp y, como contestar desde la Bandeja, pausa la IA de esa
  conversación.
- **Mismo código que la pantalla.** Cada ruta v1 envuelve el mismo handler que
  usa la UI (`src/server/http/`): una regla de negocio cambia en un solo lugar.
  Los handlers deciden «configurar» con `canConfigure(session.role)`, así que
  sin `configure` la puerta les pasa el rol `member`.
- **Lecturas comerciales, cada una aparte** (137): `catalog_read`,
  `stock_read`, `orders_read` y `promos_read`. `read` no las incluye y ninguna
  llave anterior las tiene. Exigen `PEDIDOS` encendido, recortan lo que la
  persona puede y nunca devuelven costos, márgenes, direcciones, notas ni datos
  de contacto. Se pueden conceder **solas, sin `read`** (por OAuth o en una llave
  nueva): esa credencial no ve contactos ni conversaciones, y `whoami` no le
  enseña la lista de permisos (sí `operations`). Así conecta un asistente quien es de Bodega.
- **Escrituras comerciales** (143): borradores de pedido, productos (precio
  aparte) y promociones, cada una con su operación y sin paquete que las dé.
  Nunca confirman, cancelan, cobran, envían ni tocan existencias. Crear exige
  `Idempotency-Key`; 30 escrituras por minuto. La respuesta es solo un recibo:
  leer el resultado exige su operación de lectura. Por el MCP, precios y
  promociones piden aprobación humana.
- **Llave de IA y destino** (137). `PUT /ai` sin `token` solo cambia el modelo.
  Cambiar de proveedor o de dirección exige enviar la llave: `422
  llave_requerida`. La guardada nunca se envía a otro destino.
- **Dirección del proveedor** (137). Sin usuario, contraseña, query ni
  fragmento (`422`). Lo guardado antes se sigue usando igual, pero se enseña sin
  esas partes. Las peticiones con la llave **no siguen redirecciones**: hay que
  escribir la dirección final.
- **Cliente de un pedido** (137). `contactId` en `/orders` y `/orders/{id}`, y el
  filtro `?contactId=`, exigen además `read` (ver contactos). Sin él el campo no
  viene y el filtro responde `403 insufficient_scope`, exista o no el cliente.
- **Ciudad de contactos.** Por credencial, `ciudad` llega `null` en
  `GET /contacts`.
- **Saldos de contactos.** En `GET /contacts` el campo `saldoMinor` es opcional
  y `conSaldo` exige `pedidos.ver`, igual que en la pantalla: con la política de
  permisos aplicada, una llave sin ese permiso no recibe el importe (hoy el
  catálogo no concede `pedidos.ver` a credenciales) y recibe 403 si filtra por
  saldo; sin política aplicada se conserva la respuesta histórica.
- **Límites**: 120 peticiones por minuto por llave, 20 envíos por minuto, y 30
  credenciales fallidas por minuto por IP. Al pasarse, 429 con `Retry-After: 60`.
- **Una cookie de sesión no abre la API.** Solo cuenta `Authorization`.

## Configurar el agente (`configure`)

| Qué | Ruta v1 |
|---|---|
| Qué falta para que conteste, con enlaces | `GET /agent/readiness` |
| Instrucciones, tono, saludo, escalado, herramientas, encendido | `GET/PUT /agent/profile` |
| Cargar un rol completo | `POST /agent/preset` |
| Probar sin WhatsApp | `POST /agent/simulate` |
| Conocimiento | `/knowledge`, `/knowledge/{id}`, `/knowledge/size` |
| Agenda (con `AGENDA=on`) | `/calendar/settings`, `/calendar/availability` |
| Etapas del embudo | `POST /pipeline/stages`, `PATCH/DELETE /pipeline/stages/{id}` |
| Respuestas rápidas | `/quick-replies`, `/quick-replies/{id}` |
| Quién contesta (solo lectura) | `GET /brain` |
| Proveedor de IA (la llave se guarda, nunca se lee) | `GET/PUT /ai` |

- **Lo que falta viene con su enlace.** `readiness` → `pendientes[]` trae por
  cada paso sin terminar `explicacion`, `problema`, `enlaces` (absolutos: la
  página del proveedor y la pantalla de esta instancia) y `api` (la ruta que lo
  resuelve). Así un agente guía sin inventar URLs.
- **El agente que contesta se conecta en el despliegue**
  (`BRAIN_DISPATCH_URL` + `BOT_API_KEY`), no por la API: `GET /brain` lo lee y
  el pendiente trae el enlace a la receta del par.

Diferencias con Vocero Cloud: la raíz no guarda versiones de la configuración
(no hay `/agent/revisions` ni `expectedConfigVersion`), no tiene recordatorios
de citas ni el «ejemplo» de Cloud (en su lugar, `POST /agent/preset` carga un
rol), y no ofrece `/templates/send` ni `/templates/record` (quedan como
pendiente).

## Probar el agente sin WhatsApp (`POST /agent/simulate`)

Le escribes al agente como si fueras un cliente y devuelve lo que contestó.

- **Mismo agente, mismo camino que el Laboratorio.** En Cloud la simulación es
  un «ensayo» que Nea corre aparte; en la raíz el cerebro puede ser cualquiera,
  así que cada línea entra como un mensaje del cliente en una conversación
  `is_test`, se le despacha al agente conectado y su respuesta vuelve por
  `/api/bot/messages`, que la guarda sin enviarla (`sendText` lanza
  `sandbox_violation` para `is_test`). Una cita de prueba no llega a ningún
  conector. Al terminar, el cerebro olvida la conversación y el contacto
  sintético se borra con todo lo que colgó de él.
- Funciona con el agente apagado; sin agente conectado es 409 `sin_cerebro`
  con el enlace a la receta.
- `turns` (1 a 10), `history` opcional y `contactName`. Responde por turno
  `replies`, `actions` (`handoff`, `stage`, `booking`) y `error`. Tras un
  traspaso, los turnos siguientes salen con `skipped: "handoff"`, como en el
  CRM de verdad.
- Cada turno espera la respuesta real (de 5 a 30 s; 90 s antes de darlo por
  fallido). 10 simulaciones por minuto y una a la vez por negocio. Gasta saldo
  del proveedor de IA del negocio.
- Código: `src/server/lab/simular.ts` (reusa `turnoPorDespacho` y `olvidar` de
  `runner.ts`) y `src/server/http/agent-simulate.ts`.

## MCP (para agentes de IA)

`POST /api/v1/mcp` es un servidor [MCP](https://modelcontextprotocol.io) con la
misma llave o con OAuth.

```bash
claude mcp add --transport http ferrychat https://tu-crm.example.com/api/v1/mcp --header "Authorization: Bearer vk_…"
```

- **Transporte**: Streamable HTTP sin estado. Cada POST es un mensaje JSON-RPC
  y la respuesta es `application/json`; no hay `Mcp-Session-Id` ni SSE (GET
  responde 405). Versiones 2024-11-05 a 2025-11-25.
- **Configuración** (permiso `configure`, primeras en `tools/list` después de
  `whoami`): `get_setup_status`, `get_agent_config`, `update_agent_config`,
  `load_role`, `simulate_conversation` (hasta 3 turnos por llamada),
  `list_knowledge`, `get_knowledge_size`, `add_knowledge`, `update_knowledge`,
  `delete_knowledge`, `get_calendar_settings`, `update_calendar_settings`,
  `check_availability`, `create_pipeline_stage`, `update_pipeline_stage`,
  `delete_pipeline_stage`, `list_quick_replies`, `create_quick_reply`,
  `update_quick_reply`, `delete_quick_reply`, `get_brain`, `get_ai_status` y
  `save_ai_key`.
- **Operativas**: `whoami`, `search_contacts`, `get_contact`,
  `create_contact`, `update_contact`, `list_conversations`,
  `read_conversation`, `list_notes`, `add_note`, `list_pipeline_stages`,
  `move_lead`, `list_bookings`, `book_appointment`, `block_time`.
  `tools/list` solo enseña las que la credencial puede usar.
- **Las guías** «configurar FerryChat» y «probar el agente» se sirven como
  prompts (`configurar_ferrychat`, `probar_agente`) y las instrucciones del
  servidor le dicen al modelo que las siga. Una sola fuente
  (`src/server/mcp/guia.ts`, `guia-probar.ts`); el plugin de Claude Code
  (`plugin/ferrychat/`) las trae como skills y una prueba exige que digan lo mismo.
- **Lecturas comerciales** (137): `list_products`, `list_categories`,
  `list_families`, `list_stock`, `list_stock_movements`, `list_orders`,
  `get_order` y `list_active_promotions`.
- **Paginación**: `search_contacts` devuelve `total` real y `nextPage`.
- **Confirmación humana** (137): borrar conocimiento, etapas o respuestas
  rápidas, cargar un rol, guardar la llave de IA y cambiar instrucciones,
  escalado o encendido del agente responden `confirmation_required` con
  `approvalUrl`. La persona dueña de la credencial lo aprueba en el CRM y se
  repite la misma llamada, dentro de 10 minutos. Un token OAuth y una llave de canal MCP no abren la
  API v1, así que no la eluden; **una llave heredada sí**
  ([contrato](../specs/137-mcp-permisos-y-lecturas/contracts/mcp.md)).
- **Topes del MCP**: cuerpo de 256 KB, lotes de 20 mensajes y una unidad del
  límite por cada `tools/call`, llegue o no a la API.
- **Paginación por desplazamiento** (`page`): no es una foto fija. Si los datos
  cambian entre una página y otra, un elemento puede repetirse o saltarse (en
  contactos, ordenados por actividad, basta con que escriban).
- **El MCP no le escribe al cliente**, ni con `send` («agent first»): mandar por
  máquina es `POST /conversations/{id}/messages` de la API.
- **Cada herramienta es una llamada a la API v1**, no código aparte: aislamiento,
  permisos, límites y bitácora de uso son los mismos. Un 4xx de la API llega
  como resultado con `isError: true` para que el modelo lo lea y corrija.

## Conectar con OAuth (claude.ai, ChatGPT)

En claude.ai: Ajustes → Conectores → Agregar conector personalizado →
`https://tu-crm.example.com/api/v1/mcp`. El cliente recibe un 401, descubre el
OAuth de la instancia, abre la pantalla de consentimiento en el CRM (pide
iniciar sesión si hace falta) y, al aceptar, se queda con un token. Las llaves
`vk_` de canal API siguen para n8n y scripts; el token OAuth solo abre el MCP.

- **El servidor de autorización es la propia instancia** (el origen de
  `APP_BASE_URL`). `/.well-known/oauth-protected-resource/api/v1/mcp`
  (RFC 9728), `/.well-known/oauth-authorization-server` (RFC 8414),
  `POST /api/oauth/register` (registro dinámico, solo clientes públicos),
  `/oauth/authorize` (la pantalla; PKCE S256 obligatorio), `POST /api/oauth/token`
  (código y refresco que rota) y `POST /api/oauth/revoke`. El 401 del MCP lleva
  `WWW-Authenticate: Bearer resource_metadata="…"`.
- **Permisos**: se elige operación por operación, por grupos y **sin nada
  marcado**; lo sensible no entra en la selección en bloque (no hay
  `messages.send`). La pantalla dice qué app pide acceso, a qué negocio y a qué
  dirección volverá. El `scope` del token son las operaciones concedidas.
- **Mismas reglas que una llave**: los tokens `vat_` pasan por
  `autenticarLlave`, actúan como quien los concedió recortados a sus permisos
  de HOY y dejan de servir si esa persona sale del equipo.
- **Vidas**: código 10 min y de un solo uso; acceso 1 h; refresco 30 días, rota
  en cada uso (reusar uno viejo tumba la conexión).
- **Ajustes → Apps conectadas** (Mi cuenta): quien no configura integraciones ve
  y desconecta las apps que él mismo conectó, y ninguna otra.
- **Ajustes → API y MCP → Apps conectadas** lista lo conectado y permite
  desconectar al instante.
- Implementación propia y mínima en `src/server/oauth/` (sin OIDC ni JWT:
  tokens opacos guardados por hash), igual que en Cloud.

## Cómo está hecha

- `src/server/api-v1/flag.ts` (la bandera), `llaves.ts` (generar, guardar solo
  el sha256, listar, revocar), `acceso.ts` (el rol vigente), `handler.ts`
  (`withApiKey`, la puerta de cada ruta), `ajustes.ts` (la puerta de Ajustes →
  API y MCP), `docs.ts` + `openapi.json` (el contrato).
- `src/server/http/`: los handlers que comparten la UI (`withAuth`) y la API
  (`withApiKey`); `enlaces.ts` arma los pendientes con sus enlaces.
- `src/server/mcp/` (protocolo, herramientas, guías) y `src/server/oauth/`.
- Tablas `api_key`, `oauth_client`, `oauth_grant`, `oauth_token` (migración
  `0027_api_v1_mcp`).
- Pruebas: `tests/unit/api-v1.test.ts` (la puerta y que el OpenAPI no se
  desfase de las rutas), `tests/unit/mcp.test.ts`, `tests/unit/oauth.test.ts` y
  el arnés E2E `pnpm e2e api-mcp` contra la app viva.
