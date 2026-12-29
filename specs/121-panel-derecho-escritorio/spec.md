# 121 — Panel de detalle a la derecha del contenido en escritorio

Ligero. Sin migración. `CajonDetalle` deja de ser una capa `fixed inset-0`
en escritorio (≥ 1024 px) y pasa a montarse por portal en una ranura de
`AppShell`, hermana de `<main>` en una fila flexible, debajo de menús, franja
de prueba, avisos y cintillo: tarjeta aparte con el mismo alto que la tarjeta
vecina, separada por `var(--hueco)` (el mismo hueco de la Bandeja), sin tapar
nada y sin `lg:pr-[…]` en Contactos, Pedidos, Inventario ni Pipeline.

- La ranura mide `--cajon-ancho` y anima su ancho (y el margen del hueco) en
  200 ms con curva suave; el contenido del panel conserva un ancho fijo dentro
  y no se comprime ni salta de línea. Al cerrar se mantiene montado 200 ms
  para ver la salida. Cambiar de un elemento a otro mantiene la ranura abierta
  (no repite la animación). El arrastre del divisor, las teclas, el doble clic
  y `prefers-reduced-motion` no animan el ancho. El zoom de la página no
  re-renderiza la lista por fotograma: solo se actualiza la variable CSS.
- Por debajo de 1024 px sigue exactamente el cajón fijo de siempre (velo,
  `aria-modal`, hasta 420 px, sin divisor). En escritorio el diálogo es no
  modal (`aria-modal` ausente), con el mismo nombre y foco inicial/retorno;
  Esc, `sinCabecera`, `sinDesplazamiento` y los enlaces directos se conservan.
  Los diálogos y menús abiertos desde el panel mantienen su z-index por encima.
- El ancho se calcula con el ancho REAL de la fila contenido+panel (sin menú
  lateral ni márgenes): rango 400–760 con lista mínima de 480 px. Si no caben
  ambos (p. ej. 1024 con menú lateral expandido), el panel cede hasta 360 px
  y la página no desborda horizontalmente. El divisor vive en el hueco entre
  las dos tarjetas, visible entero y con su tooltip, teclado y doble clic.
- El portal usa siempre la misma ranura (también en móvil, donde la ranura es
  fija) para que cruzar 1024 px no desmonte el contenido ni pierda borradores
  o formularios a medio escribir.

Pruebas: `tests/unit/cajon-ancho.test.ts`; `scripts/e2e-contactos-paginas.mjs`
(Contactos, Pedidos detalle y nuevo, Inventario; menú superior y lateral;
1024/1280/1440/1920; rectángulos del panel contra menú, cintillo y lista,
hueco, alto, divisor, ancho real; borrador que cruza 1024; animación y
movimiento reducido; 1023 igual que antes) y `scripts/e2e-pipeline-partes.mjs`
(Pipeline en la misma matriz). Ayudante común `scripts/aux-panel-derecho.mjs`.
Se repiten `pedidos --solo-cajones` y `autorizacion-precio`.
