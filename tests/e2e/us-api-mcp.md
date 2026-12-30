# Guion E2E — 069: API pública v1, MCP y OAuth

Automatizado en `scripts/e2e-api-mcp.mjs` (`pnpm e2e api-mcp --aislado`; sin
`--aislado` el preflight aborta antes de escribir: exige la base que crea el
runner, que la app acredite en `/api/dev/destinos` que Meta, Instagram e IA
salen a sus mocks, y que lea esa misma base). Es una foto al empezar: un guion
que después guarde otra credencial de IA cambiaría el destino. Requiere la
app viva con `API_V1=on`, los mocks (`WA_MOCK_ENABLED=true`, wa-mock, ai-mock)
y la configuración del cerebro falso de `scripts/lib/cerebro-falso.mjs`
(`BOT_API_KEY`, `BRAIN_DISPATCH_URL`). El guion levanta el cerebro falso en su
proceso.

1. **Ajustes → API y MCP.** La dueña crea tres llaves (lectura; n8n con
   operar y mandar; Claude con configurar). El valor sale una vez; la lista solo
   trae prefijo y últimos 4; la base guarda el sha256. Un miembro del equipo
   recibe 403 al listar o crear.
2. **La puerta.** Sin llave 401 `missing_key`; una cookie no abre; una llave
   inventada 401 `invalid_key`. Lectura lee y no crea ni configura; n8n crea un
   contacto y no configura; Claude configura y no crea contactos.
3. **Mismo código que la pantalla.** Claude cambia el nombre del agente y
   agrega conocimiento por la v1: la pantalla lo ve. `readiness` trae enlaces
   absolutos; `/brain` y `/ai` se leen sin secretos; `openapi.json` trae la URL
   pública de la instancia.
4. **MCP.** Sin credencial 401 con `resource_metadata` de esta instancia;
   `initialize`; `tools/list` según el permiso (configurar primero, nunca
   mandar mensajes); `tools/call` de lectura y de cambio; sin permiso no llega a
   la API; un 404 llega como `isError`; el prompt `configurar_ferrychat`.
5. **Simulación.** Tres turnos: el agente contesta, traspasa a una persona y el
   tercero sale `skipped: "handoff"`. El cerebro recibió los despachos, nada
   salió al wa-mock y el contacto y la conversación de prueba ya no existen. Más
   de 3 turnos por llamada se rechaza; sin `configure`, 403.
6. **OAuth.** Metadatos, registro dinámico (un `javascript:` se rechaza), la
   pantalla manda al login con `next` sin sesión y enseña app y destino con
   sesión; el formulario desde otro origen es 403; el código vuelve con `state`
   e `iss`; PKCE equivocado gasta el código; canje bueno da `vat_` + `vrt_`; el
   MCP con el token; el refresco rota y apaga el acceso viejo; Apps conectadas
   la lista y desconectarla apaga el token. Un miembro solo concede leer y
   operar.
   **6b. `client_id` por URL** (Client ID Metadata Document, como se presenta
   Muse de Meta): los metadatos anuncian `client_id_metadata_document_supported`;
   un documento que dice ser de otra URL no se acepta; el bueno enseña el
   consentimiento con su nombre; un regreso que no publica se rechaza; canje,
   refresco, Apps conectadas (una sola copia `vcu_…`) y revocar con la URL
   como `client_id` funcionan igual que con un cliente registrado.
7. **Revocar** una llave la apaga en la siguiente petición.
8. **La pantalla.** «API y MCP» en el menú; crear una llave con «Configurar el
   agente» enseña el valor una vez y sirve; la URL del MCP es la pública; la
   documentación se dibuja del contrato; un miembro recibe 404.

## 137 — Confirmación, lecturas comerciales y paginación

Además de lo de arriba: `AGENTE_IA=on` (sin él, o con `off` heredado de
`.env.local`, lo del agente responde `module_disabled`) y `PEDIDOS=on`.

9. **Confirmación humana (4b).** `delete_quick_reply` responde
   `confirmation_required` con un enlace y no borra, aunque el modelo mande
   `confirm`; repetir no aprueba. La llave no abre la aprobación (401), otro
   origen 403, otra persona 404 y no ve el contenido. La dueña ve qué se borra y
   aprueba: la misma llamada se ejecuta una sola vez. Rechazada:
   `confirmation_rejected`.
10. **Lecturas comerciales (4c, `PEDIDOS=on`).** Las 8 herramientas solo con sus
    alcances; `read`, `configure` y `operate`+`send` ni las ven ni las llaman
    (403 en la v1). Devuelven producto, precio, pedido y promoción; nunca costo,
    dirección ni nota. 404, página fuera de rango y 422.
    Sin `read`, ningún pedido lleva `contactId` y filtrar por cliente es
    `insufficient_scope` (MCP) y 403 (REST); con `read` sale y filtra. La dirección
    del proveedor de IA con usuario, query o fragmento es 422.
11. **Más de 200 contactos (4d).** Total real y segunda página.
12. **OAuth.** Nada viene marcado.
13. **Canales (3b).** Una llave de la API no abre el MCP y una del MCP no abre la
    API (`403 wrong_channel`), tampoco para escribir lo sensible; una llave sin
    canal (heredada) abre las dos y Ajustes la marca. `send` no se emite para el
    MCP (422). El token `vat_` abre el MCP y recibe 403 en la API.
14. **Bodega (6c).** Ve «Ver contactos» bloqueado; aunque marque todo solo
    concede catálogo y existencias; `whoami` sin `permissions`; contactos
    `insufficient_scope`.

15. **143 (6d).** La dueña retira «delegar existencias» a Bodega: el token deja
    de listarlo y llamarlo, Bodega sigue viendo el inventario en el CRM, y al
    restituir vuelve. Una llave con solo `promotions.read` enseña esa operación
    en `whoami` y no abre nada más. Crear llave en la pantalla: nada marcado y
    el botón bloqueado hasta elegir.

16. **Escrituras (6e).** Llave MCP con cuatro operaciones: ve solo sus
    herramientas; crea un borrador (repetir con la clave no duplica), lo edita
    y las existencias no cambian; cambiar el precio y crear una promoción
    piden aprobación y no escriben; aprobado el precio, cambia; lo no concedido
    es `insufficient_scope`; revocada la llave, 401. Aprobada la promoción, se
    crea; repetir la misma llamada devuelve su recibo sin otra aprobación.

Camino infeliz con la bandera apagada (404 en toda la superficie sin mirar la
llave): `tests/unit/api-v1.test.ts`.
