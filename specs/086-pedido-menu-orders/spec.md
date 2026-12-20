# 086 — Menú ⋮ del pedido en la pantalla de Pedidos

**Feature Branch**: `feat/issue-7-flujo-pedido-bandeja`

**Created**: 2026-12-19

**Status**: Aprobada; implementada junto con este spec.

**Carril**: ligero (Principio VI). Sin migración, sin API nueva, sin cambio de
contrato y sin reglas de negocio nuevas: «Copiar folio», «Repetir pedido» y
«Cancelar pedido…» son las acciones que el detalle ya tiene. Todo vive tras
`PEDIDOS=on`. Maqueta: «panel-pedido-bandeja» (HTML no versionado) («Propuesta»).

## Problema

En la pantalla `/orders` el detalle del pedido abre a pantalla completa con la
fila «← Volver a la lista», pero **no tiene menú ⋮**: para cancelar o repetir hay
que buscar el botón del pie. El menú ⋮ del panel de la Bandeja
(`contact-panel.tsx`) sí ofrece «Cancelar pedido…», y ahí no debe duplicarse.

## Qué cambia

El detalle (`PanelPedidosDetalle`) gana un **único botón ⋮** a la derecha de la
fila «← Volver a la lista», **solo cuando lo usa `/orders`** (prop
`menuEnCabecera`). Se reutiliza `MenuMasPanel` (el menú ⋮ del panel de contacto).
No hay pestañas, «+», «›», buscador ni filtros.

## Criterios de aceptación

### A. Dónde aparece

- A1. En `/orders`, con un pedido abierto (`origen="lista"`), la fila superior del
  cajón tiene «← Volver a la lista» a la izquierda y **un solo botón ⋮** («Más
  acciones») a la derecha, en la misma fila.
- A2. **No aparece** cuando el detalle se ve dentro del panel de la Bandeja (ahí
  manda el menú ⋮ del panel de contacto, que no cambia y no se duplica) ni
  mientras el pedido no ha cargado.
- A3. Cambiar de pedido o de estado cierra el menú abierto.

### B. Acciones

- B1. **«Copiar folio»**: copia el folio completo (la acción `copiarFolio` que ya
  usa el botón del folio) y muestra el aviso «Folio copiado» de siempre.
- B2. **«Repetir pedido»**: solo si el pedido **no es borrador**. Ejecuta
  `onRepetir(id)` (el `repetir` que ya recibe `orders-client`). Deshabilitada
  mientras hay una petición en curso.
- B3. Un **separador** y, en rojo, **«Cancelar pedido…»**: abre el mismo
  `ConfirmDialog` de cancelar que ya existe (no cancela directamente). Está
  **deshabilitada** cuando `puedeCancelar(estado)` es falso (hoy: entregado y
  cancelado) y mientras hay una petición en curso.
- B4. Orden: Copiar folio → Repetir pedido (si aplica) → separador → Cancelar
  pedido….

### C. Accesibilidad y teclado

- C1. El botón ⋮ tiene `aria-label="Más acciones"`, `aria-haspopup="menu"`,
  `aria-expanded` y foco visible; el menú es `role="menu"` con `menuitem`.
- C2. Enter/Espacio abren; ↑/↓ mueven el foco; **Esc cierra** el menú y devuelve el
  foco al botón; tocar fuera lo cierra. Esc con el menú abierto no cierra el
  cajón.
- C3. Área táctil ≥ 44 px; textos en español; solo tokens de `globals.css`
  (claro y oscuro).

### D. Layout

- D1. Sin desborde horizontal a 375 px: la fila de navegación y el menú caben en
  el ancho del cajón.

## Decisiones

- **D1 — Prop explícita `menuEnCabecera`**, no una detección del origen: el
  detalle de la Bandeja también usa `origen="lista"`, y la regla es «solo en
  /orders». `orders-client.tsx` la activa; el panel de la Bandeja no.
- **D2 — Reutilizar `MenuMasPanel`** (sin componente nuevo), con las tres acciones
  como `AccionMenuPanel`.
- **D3 — «Cancelar pedido…» deshabilitada, no oculta**, cuando no se puede
  cancelar, para que la persona vea que existe y por qué no responde.

## Qué NO se hace

- No se toca el menú ⋮ del panel de contacto ni «Cancelar pedido…» de ahí.
- No hay API, BD ni reglas nuevas; no se cambian el pie ni sus acciones.
- Sin pestañas, «+», «›», buscador ni filtros en el menú.

## Plan de self-test vivo (Principio IX)

Playwright en la app aislada (BD propia, mocks) en `/orders`: borrador (sin
«Repetir»), confirmado, entregado y cancelado (con «Repetir»); copiar folio;
cancelar pide confirmación; «Cancelar pedido…» deshabilitada en
entregado/cancelado; Esc cierra; sin desborde a 375 px; claro y oscuro; el
detalle dentro de la Bandeja no muestra el ⋮ de la cabecera.
