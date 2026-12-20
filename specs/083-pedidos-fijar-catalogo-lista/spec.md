# 083 — Pedidos del panel: filas compactas con fijado y catálogo en Lista

**Feature Branch**: `feat/issue-7-flujo-pedido-bandeja`

**Created**: 2026-12-18

**Status**: Implementada (2026-12-18).

**Carril**: ligero (Principio VI). Sin migración, sin API nueva, sin cambio de
contrato y sin reglas de negocio nuevas. Todo vive tras `PEDIDOS=on`
(`src/server/orders/flag.ts`), igual que la 080–082. Continúa la 082 (cajón de
pedido); no la modifica.

## Problema

1. Cada fila de pedido del panel derecho (pedidos actuales en
   `pedidos-actuales.tsx` y la lista/historial en `panel-pedidos-lista.tsx`)
   ocupa tres líneas (folio+estado+total, tipo+fecha/cliente, mini pista). Con
   varios pedidos la lista se vuelve larga y lo que importa queda lejos.
2. No hay forma de dejar a mano un pedido que se está atendiendo.
3. «Buscar en catálogo» abre en tarjetas (rejilla); para ubicar un artículo
   por nombre la lista compacta es más rápida.

## Qué cambia

Solo presentación e interacción local; datos, llamadas HTTP y reglas son las de
hoy.

1. Fila de pedido **compacta**: una línea principal y una secundaria pequeña.
2. **Fijar** un pedido: sube arriba de la lista; se guarda en el navegador.
3. «Buscar en catálogo» abre en **Lista**; las tarjetas siguen disponibles y la
   elección se recuerda.

## Criterios de aceptación

Los selectores son orientativos; lo vinculante es el comportamiento y el
nombre accesible (en español).

### A. Fila compacta de una línea

- A1. **Línea principal**, en UNA sola línea sin saltos: folio, `ChipEstadoPedido`
  (punto + etiqueta) y total (alineado a la derecha, `tabular-nums`). El botón de
  fijar (C) va al extremo, sin romper la línea.
- A2. **Línea secundaria**, gris (`text-text-2`) y más pequeña que el folio:
  la fecha y el cliente (lo que hoy muestra `textoLinea2`), truncada con
  elipsis si no cabe. El tipo (Retiro/Domicilio) y la mini pista dejan de ser
  líneas propias: ver D1.
- A3. La fila sigue siendo accionable: pulsarla abre el pedido (`onAbrir`) y su
  nombre accesible conserva folio, estado, total y «Abrir el pedido».
- A4. **Sin desbordes** a 1440 px y a 375 px: ningún elemento de la fila supera
  el ancho del panel (`scrollWidth ≤ clientWidth` del panel y de cada fila) y la
  línea principal no se parte en dos con folio de 9 caracteres y total de seis
  cifras con símbolo. El folio y el total nunca se truncan; si falta espacio,
  se trunca la línea secundaria.
- A5. La altura táctil de la fila es ≥ 44 px (como hoy, `min-h-11`).
- A6. Aplica igual en pedidos actuales, en la lista y en el historial.

### B. Estructura accesible de la fila

- B1. Un botón dentro de un botón es inválido: la fila pasa a ser un contenedor
  con **dos controles hermanos** —el botón «abrir pedido» (ocupa el ancho) y el
  botón de fijar—, sin anidar interactivos.
- B2. Orden de tabulación: abrir pedido → fijar, fila por fila. Ambos con anillo
  de foco visible (`focus-visible:ring-2 ring-ring`) en claro y oscuro.

### C. Botón de fijar

- C1. Ícono de chincheta (`Pin` de `lucide-react`, ya presente) con nombre
  accesible **«Fijar pedido»** cuando no está fijado y **«Quitar fijado»**
  cuando lo está, más `aria-pressed` coherente y `title` igual al nombre.
- C2. Área táctil ≥ 44 × 44 px (puede solaparse con el relleno de la fila, sin
  agrandarla). Fijado se distingue sin depender solo del color (ícono relleno
  o inclinado + color de marca).
- C3. Pulsar fijar **no** abre el pedido (no propaga el clic) y no pierde el
  foco: tras fijar/quitar, el foco queda en el mismo botón de esa fila aunque
  la fila cambie de posición.
- C4. No hay tope de fijados (a diferencia de la 070, que son chats y de
  servidor): lo fijado es una ayuda local.
- C5. En una conversación de prueba (`puedeCrear=false`) fijar sigue
  disponible: es solo local y no escribe nada.

### D. Qué se conserva de la fila anterior

- D1. La información que sale de la fila (tipo y mini pista) **no se pierde**:
  el tipo se resume en la línea secundaria («Retiro» / «Domicilio») y la mini
  pista del estado queda en el título (`title`) y en el nombre accesible de la
  fila, ya que el chip de estado dice lo mismo. Sin ellos como elementos
  propios.

### E. Orden con fijados

- E1. Los fijados suben **arriba** de la lista, en el **orden en que se
  fijaron** (el último fijado queda al final del bloque de fijados).
- E2. El resto conserva **exactamente** el orden actual (el que entrega la
  lista hoy); fijar no reordena a los demás.
- E3. Quitar el fijado devuelve la fila a su lugar natural en el resto.
- E4. Aplica por lista: en «pedidos actuales» y en la lista/historial se ordena
  sobre lo que ya muestra cada una; fijar en una se refleja en la otra (misma
  preferencia) para los pedidos que aparezcan en ambas.
- E5. El filtro (periodo/tipo) y el buscador siguen mandando: un fijado que no
  pasa el filtro **no se muestra** (no hay fijados «fantasma» fuera del filtro).

### F. Persistencia

- F1. Se guarda en `localStorage` del navegador, clave con prefijo
  `ferrychat.pedidos.fijados`; no viaja al servidor, sin migración ni contrato.
- F2. Valor: lista JSON de ids de pedido en orden de fijado. Un valor roto,
  vacío o con elementos que no son cadenas se normaliza (descarta lo inválido,
  sin duplicados) y **nunca lanza**; un fallo de almacenamiento (privado, lleno)
  deja la preferencia solo en la pestaña y la pantalla sigue funcionando.
- F3. Tras recargar la página el orden de fijados se mantiene.
- F4. Un id fijado que ya no existe en la lista (pedido cerrado, fuera de la
  ventana o de otro filtro) **se ignora sin error** ni aviso; no ocupa lugar.
  Se poda del almacenamiento solo al guardar un cambio de fijados (no al
  leer), para que un pedido que reaparezca en un filtro distinto conserve su
  fijado.
- F5. Cambiar de conversación no pierde ni mezcla los fijados (los pedidos
  tienen ids únicos).

### G. «Buscar en catálogo» abre en Lista

- G1. `CatalogoPedido` (`catalogo-articulos.tsx`) abre en **Lista** por defecto
  (hoy `rejilla`). Sin valor guardado o con uno roto → Lista.
- G2. El toggle actual de iconos se conserva sin cambios de diseño:
  `role="group"`, nombre «Vista del catálogo», botones con `aria-pressed` y
  los mismos nombres accesibles; exactamente uno presionado. El botón de
  tarjetas cambia a la rejilla.
- G3. La elección se **recuerda** en `localStorage` con clave propia
  `ferrychat.pedidos.catalogo-vista` (valores internos `rejilla` | `lista`;
  distinta de `ferrychat.pedidos.cajon-vista` de la 082: son preferencias
  independientes). Mismo patrón tolerante que `src/lib/pedidos-vista.ts`
  (nunca lanza, fallo de almacenamiento no rompe).
- G4. Al reabrir el catálogo, tras recargar o desde «Nuevo pedido» y desde el
  detalle (ambos usan `CatalogoPedido`), aparece la vista elegida.
- G5. Sin cambios de comportamiento en búsqueda, cantidades, avisos de stock ni
  agregado de artículos.

### H. Transversales

- H1. **Tema** claro y oscuro: fila, chip, fijado y foco legibles; solo tokens
  de `globals.css` (`bg-card`, `text-text-2`, `text-primary`…), sin hex ni
  `text-white`; `tests/unit/contraste-temas.test.ts` no se rompe.
- H2. **Móvil (375 px)**: sin desborde horizontal en el panel ni en el
  catálogo; botón de fijar alcanzable con el pulgar.
- H3. **Sin cambios de API, base de datos ni reglas de negocio**: ninguna
  llamada nueva ni distinta; `git diff` no toca `src/server/`, `src/app/api/`,
  `src/lib/db/` ni `drizzle/`.
- H4. Español en textos, comentarios y nombres accesibles; sin «FerryChat»
  cableado en la UI.

## Decisiones tomadas (ambigüedades resueltas)

1. **Fila = contenedor con dos botones hermanos** (B1), no un botón con otro
   dentro: es HTML válido y permite foco independiente.
2. **Tipo y mini pista**: se retiran como líneas propias (D1) para cumplir
   «una línea + una secundaria»; el tipo pasa a la segunda línea y la pista a
   `title`/nombre accesible. Si el usuario quiere conservar la mini pista
   visible, es un cambio de este spec.
3. **Sin tope de fijados** y **misma preferencia en ambas listas** (C4, E4).
4. **Organización en la clave**: hoy los componentes de la lista no reciben un
   identificador de organización. Se usa la clave base
   `ferrychat.pedidos.fijados`; si al implementar ya hay un id de organización
   disponible en el cliente sin añadir llamadas, la clave pasa a
   `ferrychat.pedidos.fijados.<organizationId>`. No se agrega una llamada ni un
   campo de API para obtenerlo (H3). Por ser self-hosted (una instancia = un
   negocio) el riesgo de mezcla es bajo.
5. **Poda** de ids inexistentes solo al escribir, no al leer (F4).
6. **Fijado fuera del filtro no se muestra** (E5).
7. **Clave del catálogo** distinta de la del cajón (G3), por instrucción.

## No hacer

- No crear tabla, columna, endpoint ni campo en el DTO del pedido.
- No sincronizar fijados entre dispositivos o personas.
- No tocar la maqueta «cajon-pedido-final» (HTML no versionado).
- No cambiar el toggle de vista del cajón (082) ni su clave.

## Constitution Check

| Principio | Resultado |
|---|---|
| I. Seguridad de datos | ✓ Solo ids de pedido en el navegador; sin secretos ni datos de clientes. |
| II. Soberanía | ✓ Sin dependencias nuevas (`Pin` de `lucide-react` ya presente). |
| III. Multi-tenancy | ✓ Sin consultas nuevas; la lista ya viene acotada por organización. Fijados locales. |
| IV. Idempotencia | ✓ Fijar/quitar es idempotente; sin integraciones nuevas. |
| V. Calidad verificable | Gates: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`. |
| VI. Specs antes de código | ✓ Carril ligero: este spec (problema, criterios, no-hacer). |
| VII. Trazabilidad | ✓ Decisiones explícitas arriba; `NEEDS CLARIFICATION`: ninguno abierto. |
| VIII. Foco vertical | ✓ Agiliza la atención de pedidos de una conversación. |
| IX. Verificación en vivo | Ver «Plan de self-test vivo». |
| UI con tokens / español / white-label | ✓ H1, H4. |

Si durante la implementación aparece la necesidad de tocar BD, un contrato o
una regla de negocio, **se sube de carril** (Principio VI) antes de seguir.

## Plan de self-test vivo (Principio IX)

Quien implementa conduce la UI real con Playwright (patrón de
`scripts/e2e-pedidos.mjs` y `tests/e2e/us-pedidos.md`; app con `PEDIDOS=on`,
mocks y `pnpm seed --cliente ferreteria --reset`), camino feliz e infeliz, e
itera hasta verde. Mínimo:

1. **Fila (A, B)**: con ≥ 4 pedidos en estados distintos, a 1440 y 375 px:
   folio, chip y total en la misma línea (mismo `top` de los tres), segunda
   línea gris más pequeña, sin desbordes (`scrollWidth ≤ clientWidth`), altura
   ≥ 44 px; tabulación abrir → fijar con foco visible.
2. **Fijar (C, E)**: fijar el 3.º y luego el 1.º → quedan arriba en ese orden,
   el resto intacto; nombre «Fijar pedido» ↔ «Quitar fijado», `aria-pressed`;
   fijar no abre el pedido y el foco se queda; quitar devuelve el lugar.
3. **Persistencia (F)**: recargar → mismo orden; sembrar en `localStorage` un id
   inexistente y un valor roto (`{`) → sin error en consola y la lista normal;
   `localStorage` bloqueado → la pantalla funciona.
4. **Filtros (E5)**: fijar y filtrar por un tipo que lo excluye → no aparece;
   quitar el filtro → reaparece fijado.
5. **Catálogo (G)**: abrir «Buscar en catálogo» sin preferencia → Lista; pulsar
   tarjetas → rejilla; cerrar, reabrir y recargar → tarjetas; desde «Nuevo
   pedido» y desde el detalle; valor roto → Lista.
6. **Tema y móvil (H)**: capturas claro/oscuro a 1440 y 375 px de la lista con
   fijados y del catálogo en ambas vistas.
7. **Sin cambios de backend (H3)**: `git diff --stat` sin `src/server/`,
   `src/app/api/`, `src/lib/db/`, `drizzle/`; `pnpm e2e pedidos` y
   `pnpm test:pedidos:postgres --suite=all` siguen en verde.

Unitarias esperables en `tests/unit/`: lógica pura del orden con fijados
(E1–E3, E5), normalización de la lectura (F2, F4) y la preferencia del
catálogo (G1, G3), con almacén inyectado. Los guardarraíles existentes
(`tooltip-botones`, contraste de temas) deben seguir verdes.
