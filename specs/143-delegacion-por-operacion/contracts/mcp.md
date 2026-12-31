# Contrato 143 — Operaciones delegables (API v1 1.3.0, MCP)

## Compatibilidad

| Cambio | Tipo |
|---|---|
| Alcances nuevos por operación, en llaves y OAuth | Aditivo |
| `GET /me`: campo `operations` | Aditivo |
| Paquetes anteriores aceptados en llaves, OAuth y `scope` del refresco | Sin cambio de acceso |
| El token OAuth devuelve en `scope` las operaciones concedidas, aunque se pidieran paquetes | **Cambia la respuesta** (permitido por RFC 6749 §3.3) |
| El consentimiento ya no trae nada marcado | Cambia la pantalla |
| `scope` explícito sin ningún permiso concedible (desconocido, vacío, `messages.send`) redirige con `invalid_scope`; antes ofrecía todo. Omitirlo sigue ofreciendo todo | Restricción |
| Refresco con `scope` vacío o mayor que el concedido: `invalid_request` | Restricción |
| Un parámetro repetido en `/oauth/authorize` (pantalla y formulario) es `invalid_request`; con `client_id` o `redirect_uri` repetidos no se redirige. `resource` puede repetirse y se valida cada uno. Un parámetro presente que no es texto (archivo en multipart) es inválido, nunca «omitido» | Restricción |
| Un 403 `insufficient_scope` nombra la operación (`«contacts.update»`) | Cambia el texto |

## Escrituras

| Herramienta | Operación | Ruta v1 | Confirmación MCP |
|---|---|---|---|
| `create_order_draft` | `orders.create` | `POST /orders` (+`Idempotency-Key`) | no |
| `update_order_draft` | `orders.update` | `PATCH /orders/{id}` | no |
| `set_order_draft_promo` | `promotions.apply` | `PUT /orders/{id}/promo` | no |
| `create_product` | `products.create` | `POST /products` (+clave) | no |
| `update_product` | `products.update` | `PATCH /products/{id}` | no |
| `update_product_price` | `products.price_update` | `PUT /products/{id}/price` | sí |
| `create_promotion` | `promotions.create` | `POST /promotions` (+clave) | sí |
| `update_promotion` | `promotions.update` | `PATCH /promotions/{id}` | sí |

Cuerpos y códigos: `src/server/api-v1/openapi.json`. La respuesta es un recibo (`{order:{id,folio}}`, `{product:{id}}`, `{promotion:{id}}`, `{orderId,code}`), igual en la repetición. `set_order_draft_promo` exige `code`: un texto lo aplica y solo `null` explícito lo quita. La aprobación de `create_promotion` vale solo para su `idempotencyKey`, además del cuerpo, la operación y la credencial; las pendientes de antes de este cambio se descartan. `create_promotion` ya hecha (misma credencial, clave y cuerpo) responde el recibo sin nueva aprobación. Códigos propios: `idempotency_key_required`, `idempotency_conflict`, `pedido_no_borrador`.

## Operaciones

La tabla viva es `src/lib/permisos/operaciones.ts`; `scopes_supported` de los `.well-known` la publica junto con los paquetes. Forma: `<recurso>.<verbo>` (`contacts.read`, `notes.create`, `agent.update`, `promotions.read`…). `messages.send` no existe por OAuth ni por el MCP.

`whoami.scopes` sigue devolviendo los nombres con que se concedió, recortados a lo que aún sirve; `whoami.operations`, las operaciones vigentes.

`POST /api/settings/api-keys` (no publicado): `scopes` admite operaciones; `GET` añade `grupos` con lo que quien mira puede elegir.
