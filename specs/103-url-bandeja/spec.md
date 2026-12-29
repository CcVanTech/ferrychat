# 103 — La dirección de la Bandeja refleja la conversación y el pedido

**Feature Branch**: `feat/14-url-bandeja`

**Status**: Implementada. Ver la evidencia en `docs/contratos/issue-14/ramas/url-bandeja.md`.

**Carril**: ligero (Principio VI). Solo interfaz: sin API, permisos, tablas ni migración.

## Problema

`/inbox?conversation=` se leía, pero no se escribía, y el pedido abierto en el
panel no quedaba en ninguna parte: recargar o compartir el enlace perdía ambos.

## Comportamiento

Formato: `/inbox?conversation=cv_…#pedido=ord_…` (el hash es el de Pedidos).

1. Elegir una conversación escribe `conversation`; volver a la lista o eliminarla
   lo quita. Se usa `replaceState` (sin historial), se conservan los demás
   parámetros y `contact` desaparece una vez resuelto.
2. El hash `pedido` es **lo que se está viendo**: panel abierto, pestaña Pedidos y
   un detalle. Lo quitan volver a la lista, «Nuevo», historial, la pestaña
   Detalles, cerrar el panel y cambiar de conversación; vuelve al regresar al
   detalle.
3. **Apertura automática** (un único pedido en curso): también se refleja, porque
   es lo que se ve. Con el panel cerrado no.
4. Al abrir el enlace: conversación, panel (cajón en pantallas estrechas), pestaña
   Pedidos y pedido, por encima de la preferencia guardada y sin reescribirla.
   Solo con `conversation` no se abre nada extra. Editar el hash también responde;
   vaciarlo vuelve a la lista.

## Casos infelices

- Conversación inexistente o eliminada: se relee la lista una vez; si tampoco
  está, se limpia la dirección y no queda nada pendiente.
- Pedido inexistente o de otro contacto: se comprueba contra
  `GET /api/orders/{id}` antes de mostrarlo; queda la lista con un aviso y se
  limpia el hash. Si la comprobación falla por red, aviso propio y hash limpio.
- Hash malformado: se limpia en silencio. Hashes que no son de pedido no se tocan.
- Si la persona navega mientras se comprueba el enlace, la petición se cancela.
- Sin `PEDIDOS`, el hash se ignora.

## Decisiones

- `replaceState(null, …)`: Next conserva su estado y sincroniza `useSearchParams`.
  Pasarle `history.state` lo dejaría con la dirección anterior.
- `searchParams` solo avisa del cambio; se lee `window.location` y se ignora la
  conversación ya abierta, para que una escritura propia no pise un aviso.
- La sincronización vive en el panel de la Bandeja (`use-pedido-url.ts`).
  `PanelPedidos` gana dos avisos opcionales y un texto en `solicitud`; Contactos y
  Pedidos no cambian.
