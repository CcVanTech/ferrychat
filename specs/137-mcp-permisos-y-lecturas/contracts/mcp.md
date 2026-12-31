# Contrato 137 — MCP 1.1.0 y API v1 1.1.0

## Compatibilidad

| Cambio | Tipo |
|---|---|
| Alcances, rutas y herramientas nuevas; `page`, `limit`, `orden` en `GET /contacts` | Aditivo |
| `search_contacts`: añade `page`, `pages`, `nextPage`; `total` pasa a ser el real | Aditivo y corrección |
| Acciones sensibles del MCP responden `confirmation_required` | **Cambia el comportamiento** (pedido expresamente; por eso `serverInfo.version` 1.1.0) |
| Los tokens OAuth `vat_` dejan de abrir la API v1 fuera de `/api/v1/mcp` | **Incompatible** (ADR-0014; OpenAPI 1.2.0, producto 3.0.0) |
| Llaves con canal (`api` \| `mcp`); las anteriores, sin canal, no cambian | Aditivo |
| Conceder solo alcances comerciales, sin `read` | Aditivo |
| `PUT /ai` sin `token` y con otro proveedor o dirección: `422 llave_requerida` | Restricción nueva |
| `contactId` de pedidos y su filtro exigen además `read`; sin él, sin campo y `403 insufficient_scope` | Restricción (sin publicar aún) |
| `PUT /ai` y la prueba de Ajustes rechazan usuario, contraseña, query y fragmento en `baseUrl` | Restricción nueva |
| Las peticiones con la llave de IA no siguen redirecciones; `/api/bot/llm` responde `502 direccion_del_proveedor` | Restricción nueva |
| `GET /contacts` por credencial: `ciudad` en `null` | Corrección (la llave se conserva) |
| Con Agenda apagada sus herramientas no se listan, tampoco sin política | Corrección |
| Topes de cuerpo y lote; los `tools/call` rechazados cuentan contra el límite | Restricción nueva |
| Sin política: sin `configure` vigente no hay herramientas de configuración ni guías | Corrección |

Formas, parámetros y códigos de la v1: `src/server/api-v1/openapi.json`.

## Canal

| Credencial | `/api/v1/mcp` | resto de `/api/v1/*` |
|---|---|---|
| `vat_` (OAuth) | sí | `403 wrong_channel` |
| `vk_` canal `api` | `403 wrong_channel` | sí |
| `vk_` canal `mcp` | sí | `403 wrong_channel` |
| `vk_` heredada (sin canal) | sí | sí |

`POST /api/settings/api-keys` (no publicado) acepta `channel` (`api` por defecto, `mcp`); `send` con `mcp` es 422.

## Sin `read`

Una credencial con solo alcances comerciales: `tools/list` devuelve `whoami` y sus lecturas; `whoami` omite `permissions`. Las demás rutas responden `403 insufficient_scope`.

## Herramientas nuevas

| Herramienta | Alcance | Ruta v1 |
|---|---|---|
| `list_products` | `catalog_read` | `GET /products` |
| `list_categories` | `catalog_read` | `GET /categories` |
| `list_families` | `catalog_read` | `GET /families` |
| `list_stock` | `stock_read` | `GET /stock` |
| `list_stock_movements` | `stock_read` | `GET /stock/movements` |
| `list_orders` (con `contactId`, historial del cliente) | `orders_read` | `GET /orders` |
| `get_order` | `orders_read` | `GET /orders/{id}` |
| `list_active_promotions` | `promos_read` | `GET /promotions` |

## Confirmación

Resultado con `isError: true`:

```json
{ "error": { "code": "confirmation_required", "message": "…", "approvalUrl": "https://…/oauth/confirmar/<id>", "expiresAt": "…" } }
```

El vencimiento lo decide el reloj de Postgres al decidir y al consumir, aunque se haya esperado un bloqueo. Una solicitud que ya no se puede descifrar (se cambió `ENCRYPTION_KEY`) se descarta y se pide de nuevo. Tras aprobar, repetir la **misma** llamada. Si entretanto cambió lo que se iba a tocar, no se escribe y vuelve `confirmation_required`. `invalid_body`: argumentos que la API rechazaría (no se retienen). Otros códigos: `confirmation_rejected`, `confirmation_limit` (20 pendientes por credencial, 200 en total), `payload_too_large`, `confirmation_unavailable`, `rate_limited`. HTTP 413 (cuerpo > 256 KB) y 400 (lote > 20).

`POST /api/oauth/confirmar` (formulario `id`, `decision=aprobar|rechazar` y, al aprobar, `version` de lo mostrado; si ya no coincide no se aprueba): sesión y mismo origen; 401, 403 (también si la credencial, los permisos o las banderas ya no lo permiten), 404 (ajena, caducada o resuelta), 303 al terminar.

`GET /api/dev/destinos?base=` (solo con mocks y fuera de producción; 404 si no) no es contrato público: responde `{meta, instagram, ia}` en booleanos para el preflight.

La paginación es por desplazamiento: sin foto fija entre páginas.
