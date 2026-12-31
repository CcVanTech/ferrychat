# 135 — Del pedido al momento del chat

**Carril ligero.** Quien revisa un pedido quiere ver qué se habló cuando se creó.

- En el detalle del pedido (Bandeja, Pedidos y Contactos), «Ver en el chat»
  abre la conversación del pedido en ese punto y resalta el mensaje ancla
  (crear un pedido no deja evento en el hilo).
- El ancla es el último mensaje en o antes de `created_at`; si no hay, el
  primero posterior (empate de hora: el mayor id antes, el menor después). La
  resuelve el servidor: `GET /api/orders/{id}/chat` →
  `{conversationId, messageId}`, con la ventana `alrededor` que ya
  existe. Sin cambios de esquema.
- El enlace (`/inbox?conversation=…&creacion=ord_…`) se puede compartir. Dentro
  de la Bandeja salta sin recargar; en pantallas angostas cierra el panel.
- Exige `pedidos.ver` y `conversaciones.ver`. Sin permiso, sin conversación,
  conversación borrada, de prueba o de otro contacto u organización: no hay
  botón, y un enlace viejo avisa. Un salto válido marca leído igual que abrir
  el chat; ver el historial como alternativa de un enlace viejo no lo marca.
- En el hilo, los eventos de pedido llevan ícono según un campo aditivo
  `cambio` del evento (pedido, abono, anulación o devolución, entrega), nunca
  según el texto.

**Puerta constitucional:** lectura con `scoped()`; no cambia `/api/bot/*`,
API v1 ni el despacho; sin terceros ni secretos.

**Verificación:** `tests/unit/eventos-hilo-iconos.test.ts`,
`tests/unit/pedido-al-chat-postgres.test.ts` y
[guion en vivo](../../tests/e2e/us-pedido-al-chat.md).
