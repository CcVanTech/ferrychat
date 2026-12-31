# Guion E2E — Del pedido al momento del chat (135)

> Automatizado en `scripts/e2e-pedido-al-chat.mjs`. Spec:
> [135](../../specs/135-pedido-al-chat/spec.md).

```bash
node --env-file=<env> scripts/e2e-pedido-al-chat.mjs
```

App viva con `WA_MOCK_ENABLED=true` y `PEDIDOS=on`, sobre una base desechable.
`E2E_CAPTURAS_PEDIDO_CHAT` elige dónde guardar las capturas.

## Camino verificado

1. Un pedido creado entre el sexto y el séptimo grupo de mensajes de un hilo de
   más de 60: su momento queda fuera de los últimos 50.
2. «Ver en el chat» desde Pedidos, desde Contactos, desde el panel de la
   Bandeja (sin recargar) y con el enlace copiado: carga y resalta el mensaje
   ancla y limpia `creacion` de la dirección.
3. 1440 y 375 px, claro y oscuro; en teléfono el panel se cierra.
4. Íconos: pedido, abono y abono anulado, ocultos a lectores de pantalla.

## Camino infeliz

- Pedido sin conversación: 404 y sin botón.
- Enlace a un pedido inexistente: aviso y se muestra el chat sin marcarlo leído.
- Enlace manipulado: se toma el chat del pedido, no el parámetro de la URL.
- Elegir otra conversación mientras se resuelve un salto cancela el anterior.
- Un Bearer sin sesión de la aplicación no abre el chat.
- Conversación borrada: sin botón y el enlace viejo avisa.

Los permisos, el empate de hora y la otra organización se prueban en
`tests/unit/pedido-al-chat-postgres.test.ts`.
