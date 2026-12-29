# 01 — Tarjetas y listados

> Auditoría estática del repositorio en `ae5a32f9`. No se ejecutaron pruebas ni recorridos visuales en este capítulo; los riesgos marcados «a verificar» son hipótesis de lectura de código. Referencias: [reglas de diseño](../reglas.md), [README de la auditoría](./README.md).

## 1. Piezas que hoy existen

### 1.1 `ui/card` es un contenedor estático, no un ítem de lista

`Card` es un marco pasivo: `rounded-lg border border-border-strong bg-card text-card-foreground shadow-sm`, con `CardHeader`, `CardTitle`, `CardDescription` y `CardContent` ([card.tsx](../../../src/components/ui/card.tsx#L3-L53)). No tiene hover, foco, selección ni apertura. Se usa en formularios y paneles (por ejemplo Ajustes y Marca), no como fila seleccionable.

### 1.2 `results/section` se repite en Resultados

`Section` ([section.tsx](../../../src/components/results/section.tsx#L16-L67)) encapsula el marco `rounded-lg border border-border-strong bg-card shadow-sm`, cabecera, `aria-busy`, error, vacío y opacidad al recargar. Sin embargo, solo `BotSection` lo importa ([bot-section.tsx](../../../src/components/results/bot-section.tsx#L5-L26)); el resto de bloques de Resultados define su propio marco:

- `SalesSection` repite secciones `rounded-2xl border border-border-strong bg-card p-4 sm:p-5` en varios estados ([sales-section.tsx](../../../src/components/results/sales-section.tsx#L46-L130)).
- `AdsSection` hace lo mismo ([ads-section.tsx](../../../src/components/results/ads-section.tsx#L50-L86)); `HygieneSection` usa `rounded-2xl` ([hygiene-section.tsx](../../../src/components/results/hygiene-section.tsx#L168-L171)).
- `KpiRow` usa `rounded-xl` ([kpis.tsx](../../../src/components/results/kpis.tsx#L124-L127)); `StatCard`/`RateCard` usan `Tile` con `rounded-md bg-subtle` ([stat-card.tsx](../../../src/components/results/stat-card.tsx#L7-L14)); los esqueletos usan `rounded-2xl` ([skeleton.tsx](../../../src/components/results/skeleton.tsx#L14-L18)).

Conclusión: en Resultados conviven `rounded-lg` (20 px fijo por token), `rounded-xl` (12 px por defecto de Tailwind) y `rounded-2xl` (16 px por defecto de Tailwind). No es una única anatomía.

### 1.3 El marco `.tarjeta` de la app

`.tarjeta` pinta `background-color: var(--bg)`, `border-radius: var(--radio-tarjeta)` y `box-shadow: var(--sombra-tarjeta)`, con un contorno interior `::after` para Alto contraste ([globals.css](../../../src/app/globals.css#L475-L494)). Se aplica al contenedor principal de pantalla (`AppShell` cuando no es Bandeja), al cajón de detalle, a la barra superior y al riel ([app-shell.tsx](../../../src/components/app-shell.tsx#L192-L199), [cajon-detalle.tsx](../../../src/components/lista/cajon-detalle.tsx#L409-L413), [app-nav.tsx](../../../src/components/app-nav.tsx#L928)). No es una tarjeta de datos ni de lista: es el marco de zona de la app.

### 1.4 El contrato CSS de listas (`.tarjeta-lista`, `.tarjeta-eleccion`, `.fila-lista`)

Está en [globals.css](../../../src/app/globals.css#L502-L591):

| Clase | Reposo | Hover (solo `hover: hover`) | Selección | Foco | Medidas |
|---|---|---|---|---|---|
| `.tarjeta-lista` | color de borde `--border-card`, sombra de estado `none` | fondo `--sobre-lista` (`color-mix` de `--accent-tint` 50 % con `--bg`), color de borde `--accent`, `--shadow-sm` | `data-seleccionada`: color de borde `--accent`, fondo `--accent-tint`, anillo interior 1 px de `--accent` | `:focus-visible` o `:has(:focus-visible)`: contorno 2 px `--text` con separación 2 px y preserva sombra de estado | No declara grosor de borde, radio ni alto: lo ponen los consumidores; sí declara el color del borde |
| `.tarjeta-lista[data-abierta]` | — | — | Detalle abierto sin selección: borde `--accent` y fondo `--sobre-lista`, sin tinte ni anillo (L540-L544) | — | — |
| `.tarjeta-eleccion` | borde `--border-card`, fondo `--bg` | con `data-clicable`: borde `--accent`, fondo `--sobre-lista` | borde `--accent`, fondo `--accent-tint`, anillo interior 1 px | No tiene regla propia de foco en este bloque | — |
| `.fila-lista` | fondo `--bg` | con `data-interactiva`: `--sobre-lista` | `data-seleccionada`: fondo `--accent-tint`; primera celda con barra interior 3 px `--accent` | Lo pone la celda/botón interno | — |

El contrato está fijado por [tarjeta-lista.test.ts](../../../tests/unit/tarjeta-lista.test.ts#L58-L103): ninguna regla de `.tarjeta-lista` cambia borde, tamaño, padding ni márgenes; la selección tiene tinte y anillo que el hover no tiene; tarjetas y filas comparten `--sobre-lista`; el foco usa dos tonos y conserva la sombra del estado; el movimiento respeta `prefers-reduced-motion`.

### 1.5 `VistaConmutable` de Pedidos, Inventario y Movimientos

`VistaConmutable` es el armazón de Lista, Tabla y (si se aporta `tarjetas`) Tarjetas ([vista-conmutable.tsx](../../../src/components/lista/vista-conmutable.tsx#L86-L105)). Cada vista aplica el contrato de forma distinta:

- **Tabla**: `fila-lista` con `data-abierta` (detalle abierto) y `data-seleccionada` (casilla marcada) por separado ([L365-L373](../../../src/components/lista/vista-conmutable.tsx#L365-L373)); la celda de acciones es `sticky right-0 ... bg-inherit` ([vista-conmutable.tsx](../../../src/components/lista/vista-conmutable.tsx#L412-L413)).
- **Lista**: la fila es un botón `tarjeta-lista`; cuando hay detalle abierto pasa `data-seleccionada={seleccionadoId === id}` y **no** `data-abierta` ([vista-conmutable.tsx](../../../src/components/lista/vista-conmutable.tsx#L515-L524)). Es una desviación semántica: una fila abierta en Lista recibe el estilo de selección múltiple (tinte y anillo). A verificar si es deliberado o deuda.
- **Tarjetas con selección**: `data-seleccionada` y `data-abierta` conviven; tocar la tarjeta alterna selección y el detalle se abre desde el menú; casilla arriba a la derecha con `SeleccionEnEsquina` ([vista-conmutable.tsx](../../../src/components/lista/vista-conmutable.tsx#L448-L481)).
- **Tarjetas sin selección**: solo `data-abierta` ([vista-conmutable.tsx](../../../src/components/lista/vista-conmutable.tsx#L476-L485)).

Usos:

- **Pedidos**: `VistaConmutable` sin la prop `seleccion` ([orders-client.tsx](../../../src/components/orders/orders-client.tsx#L404-L421)); por tanto no hay selección general en Lista ni Tarjetas de Pedidos. Lo confirma el contrato [tarjetas-v1.md](../../contratos/ui/tarjetas-v1.md#L30): las casillas de Pedidos viven dentro del cajón, en la superficie de catálogo.
- **Inventario**: la selección solo existe con `puedeAdministrar && seleccionMultiple && vista !== "lista"` ([inventory-client.tsx](../../../src/components/inventory/inventory-client.tsx#L472-L475)); se pasa como `seleccion` a `VistaConmutable` (L615). En Lista no hay selección; el `data-seleccionada` de L519 se usa para marcar la fila abierta.
- **Movimientos**: monta `VistaConmutable` sin selección visible ([movimientos.tsx](../../../src/components/inventory/movimientos.tsx#L311)); Lista/Tabla, sin vista de Tarjetas.

### 1.6 Envíos, Campañas y catálogo

- **Envíos** comparte `.tarjeta-lista` y `.fila-lista` ([envios-tab.tsx](../../../src/components/orders/envios-tab.tsx#L387-L390), [L441-L473](../../../src/components/orders/envios-tab.tsx#L441-L473)), pero tiene contenedores y reglas propias: `.envios-lista`, `.envios-grupo`, `.envios-chips`, `.envios-raiz`, con container queries y umbral 760 px ([globals.css](../../../src/app/globals.css#L638-L680)). La tarjeta usa `rounded-2xl` y la tabla `rounded-xl`. Comparte estados de interacción, no medidas ni anatomía completa.
- **Campañas** usa `.tarjeta-lista` en listas, audiencias y `TarjetaContacto` ([lista-campanas.tsx](../../../src/components/campanas/lista-campanas.tsx#L43), [audiencias.tsx](../../../src/components/campanas/audiencias.tsx#L39), [tarjeta-contacto.tsx](../../../src/components/campanas/tarjeta-contacto.tsx#L24-L30)); también usa `SeleccionEnEsquina` (L28). No comparte el grid de Envíos ni el de `VistaConmutable`.
- **Catálogo y cajón de pedido** usan `.tarjeta-eleccion` con `rounded-[20px]` ([catalogo-tarjeta.tsx](../../../src/components/inbox/catalogo-tarjeta.tsx#L206-L212)). Aquí la casilla es un `<button aria-pressed>` (`CasillaCatalogo`, L59-L85), no el `<input type="checkbox">` de `CasillaSeleccion`.

### 1.7 Módulos con anatomía propia

- **Contactos**: tarjeta propia `.contactos-tarjeta` de `height: 164px` ([globals.css](../../../src/app/globals.css#L822-L833)), radio `rounded-2xl`, borde `bg-card` y `.contactos-rejilla` con columnas mínimas de 230 px (L815-L821). No usa `.tarjeta-lista`. La tabla sí usa `.fila-lista` ([contacts-client.tsx](../../../src/components/contacts/contacts-client.tsx#L591)). La spec 119 describe «tarjetas de alto fijo (148 px)» ([spec.md](../../../specs/119-contactos-paginados/spec.md#L25)): hay una diferencia de 16 px entre documento y código, a confirmar con diseño/implementación. Tiene container queries propias para el botón «Abrir conversación» y columnas (globals L836-L867). En el cajón se activa la rejilla de datos a dos columnas (L872-L880).
- **Equipo**: lista `divide-y overflow-hidden rounded-lg border` ([team-client.tsx](../../../src/components/settings/team-client.tsx#L128)) con filas `CLASE_FILA`: `min-h-[66px]`, hover `bg-accent` (no `--sobre-lista`), detalle abierto con `bg-[color-mix(...accent-tint 50%...)]` y anillo interior; extremos con radio interior ([filas.ts](../../../src/components/settings/filas.ts#L1-L8)). Se usa en Personas, Perfiles y en el panel de perfil ([team-permisos-client.tsx](../../../src/components/settings/team-permisos-client.tsx#L115-L117), [perfil-panel.tsx](../../../src/components/settings/perfil-panel.tsx#L115)). Es una lista de apertura, sin selección múltiple: la diferencia con `.tarjeta-lista` está justificada por el uso, aunque el contrato visual de hover/abierta diverge.
- **Pipeline**: columnas `rounded-lg border border-border-strong bg-subtle` ([pipeline-client.tsx](../../../src/components/pipeline/pipeline-client.tsx#L1278)), tarjetas de trato `h-[84px] rounded-md border border-border-strong bg-card p-2.5 shadow-sm`, con arrastre y `overlay` giratorio (L1496-L1497). No usan `.tarjeta-lista`; el arrastre exige su propio estado. No hay selección general.
- **Citas**: la rejilla Día/Semana y Mes usan `rounded-lg border bg-card` ([time-grid.tsx](../../../src/components/bookings/time-grid.tsx#L105), [month-grid.tsx](../../../src/components/bookings/month-grid.tsx#L51)); la lista usa el mismo marco ([agenda-list.tsx](../../../src/components/bookings/agenda-list.tsx#L58-L76)); los eventos del calendario tienen su propio rectángulo `rounded-[6px]` ([time-grid.tsx](../../../src/components/bookings/time-grid.tsx#L267)). El detalle es `BookingDrawer`, un `aside` propio, no `CajonDetalle` ([booking-drawer.tsx](../../../src/components/bookings/booking-drawer.tsx#L97-L112)).
- **Resultados**: ver §1.2; además la gráfica, la tabla de origen y el embudo usan marcos propios; no hay selección de filas ni tarjetas seleccionables.

## 2. Matriz por módulo

Leyenda: «Propaga» = usa el token/clase común y reacciona al tema/radio/densidad; «Parcial» = comparte algunos estados o clases, pero fija medidas o radios propios; «No» = anatomía local.

| Módulo | Anatomía / componente | Interacción | Radio | Borde / sombra | Hueco / densidad | Selección |
|---|---|---|---|---|---|---|
| Pedidos (Lista/Tabla) | `VistaConmutable` | Abre `CajonDetalle`; fila `fila-lista`, fila-tarjeta `tarjeta-lista` | Lista y tabla: `rounded-xl` (12 px default Tailwind); tabla sin radio | `fila-lista` / `tarjeta-lista`; sombra solo en hover/selección | Gap fijo (`gap-2`, `gap-3`); no sigue `--hueco` | No general; solo dentro del cajón (catálogo) |
| Inventario | `VistaConmutable` con `tarjetas` | Abre `CajonDetalle`; selección múltiple solo si administra y vista ≠ Lista | Tarjetas `rounded-xl`; filas `rounded-xl` de `clases` | `tarjeta-lista` / `fila-lista`; `--sobre-lista`, selección con tinte + anillo o barra | Gap fijo; `padding` fijo | Sí en Tabla/Tarjetas según permiso y conmutador; no en Lista |
| Movimientos | `VistaConmutable` | Lista/Tabla; sin detalle de selección múltiple | `rounded-xl` | `tarjeta-lista` / `fila-lista` | Fijo | No |
| Envíos | `envios-tab` + `tarjeta-lista` / `fila-lista` | Tarjetas y tabla; selección de envíos | `rounded-2xl` tarjeta, `rounded-xl` tabla | `tarjeta-lista` / `fila-lista` + `.tarjeta-envio`; sombra de estado | Grid `minmax(300px, 1fr)` fijo; `gap: 12px`; container queries propias | Sí, con barra de lote |
| Campañas / Audiencias | Listas con `tarjeta-lista` + `TarjetaContacto` | Marcar es transitorio; se aplica con Incluir/Quitar | `rounded-2xl` | `tarjeta-lista`; sin grid común | Grid propio | Sí, casilla arriba a la derecha (`SeleccionEnEsquina`), arranque limpio |
| Catálogo / cajón | `TarjetaCatalogo` con `tarjeta-eleccion` | Agregar/quitar o seleccionar para quitar | `rounded-[20px]` | `tarjeta-eleccion` | Fijo | Sí, botón `aria-pressed` |
| Contactos | `.contactos-tarjeta` local + `.fila-lista` en tabla | Abre `CajonDetalle`; menú ⋮; botón conversación | `rounded-2xl` tarjeta; tabla `rounded-xl` | `--border-card` en tarjeta; sin hover de lista; `fila-lista` en tabla | Grid 230 px y alto fijo 164 px; container queries | No (sin selección general) |
| Equipo | Lista `divide-y rounded-lg border` + `CLASE_FILA` | Abre `CajonDetalle` (personas/perfiles) | `rounded-lg` (token 20 px) | Borde de lista + `bg-accent` hover; abierta con mix de `accent-tint` | `min-h-[66px]` fijo | No |
| Pipeline | Columnas y tarjetas propias | Arrastre de tratos; abre panel de lead | `rounded-lg` columnas, `rounded-md` tarjeta | `border-border-strong`; `shadow-sm` → `shadow-md` | Columna `min-w-[240px]`; tarjeta 84 px | No |
| Citas | Rejillas propias + `BookingDrawer` | Abre cita/bloqueo; reprograma; Esc | `rounded-lg` marcos; eventos `rounded-[6px]` | Marcos con borde; drawer `bg-popover shadow-pop` | Grid por horas; ancho drawer 360/400 | No |
| Resultados | `Section` solo en Bot; marcos locales en Ventas, Origen, Higiene, KPI, esqueleto | Sin selección; filtros y periodo | Mezcla `rounded-lg`, `rounded-xl`, `rounded-2xl` | `border-border-strong bg-card`; `shadow-sm` solo en `Section` | `p-4/p-5` y gap fijo (documentado en [resultados.md](../resultados.md#L44-L45)) | No |

### Propagación real de tokens

- **Color de tema y texto**: se propaga por variables (`bg-card`, `text-foreground`, `text-text-*`, `border`, `border-strong`) en todos los módulos, salvo marcas de terceros y colores de avatar/estado documentados en [02-fundamentos.md](./02-fundamentos.md). Los puntos de etapa y avatares de contacto usan colores propios; no son tokens de tema.
- **Acento**: los estados de selección/hover usan `--accent*` y `--sobre-lista`; el acento white-label se recalcula en runtime. `.tarjeta-eleccion` y `.tarjeta-lista` lo siguen. Los estilos de foco internos mezclan `ring-ring` y `ring-brand-soft` (ver fundamentos), por eso el foco no es uniforme.
- **Radio**: se propaga **parcialmente**. `.tarjeta` y algunos usos directos como el cajón móvil de `AppNav` (`rounded-r-[var(--radio-tarjeta)]`, [app-nav.tsx](../../../src/components/app-nav.tsx#L494)) usan `var(--radio-tarjeta)` y cambian por tema, y existe la utilidad `rounded-tarjeta` ([tailwind.config.ts](../../../tailwind.config.ts#L129-L134)); `rounded-lg`/`rounded-md`/`rounded-sm` están remapeados en Tailwind a `var(--radius-lg)`, `var(--radius)` y `var(--radius-sm)` (fijos, no por tema); `rounded-xl` y `rounded-2xl` no están extendidos en `tailwind.config.ts`, así que usan los valores por defecto de Tailwind (12 y 16 px) y **no** siguen `--radio-tarjeta` ni el tema Alto contraste. Los listados usan mayoritariamente `rounded-xl`/`rounded-2xl`.
- **Borde y sombra**: el borde de reposo de listas sigue `--border-card` vía CSS; los marcos de Resultados y secciones propias usan `border-border-strong` o `border`. La sombra `--shadow-sm` de Tailwind sí es token; los hover/selección de listas la toman de `--sombra-estado-lista`. Los paneles flotantes usan `shadow-pop`; `BookingDrawer` y algunos diálogos propios usan `shadow-pop`/`shadow-lg`, que son tokens o utilidades de Tailwind (éstas últimas fijas).
- **Hueco y densidad**: `--hueco` solo se consume donde hay `var(--hueco)` explícito (marco de `AppShell`, margen de la ranura del cajón, ancho del divisor; globals L911 y L870-L915). Las rejillas y gaps de listados usan utilidades fijas (`gap-2`, `gap-3`, `mt-[22px]`, `height: 164px`, `minmax(300px…)`). La densidad cambia `--row-py` ([globals.css](../../../src/app/globals.css#L625-L626)) y lo usan las filas de conversación, no todas las listas. Resultados lo declara explícitamente como decisión para no romper la rejilla fija ([resultados.md](../resultados.md#L44-L45)).
- **Selección**: `.tarjeta-lista[data-seleccionada]` y `.fila-lista[data-seleccionada]` comparten tinte/anillo o barra; Campañas y Envíos la usan, Contactos y Equipo no seleccionan; Pedidos no tiene selección general. La semántica de `data-seleccionada` se mezcla con «abierta» en la vista Lista de `VistaConmutable` (L519), mientras Tabla y Tarjetas usan `data-abierta`.

## 3. Contraste documental: `tarjetas-v1` vs `seleccion-esquina`

- [tarjetas-v1.md](../../contratos/ui/tarjetas-v1.md#L3-L10) se declara implementado en una rama no integrada y fija la casilla **arriba a la izquierda** en tarjetas; su alcance excluye filas, tablas y Pedidos (L6) y deja Pedidos sin selección general (L30).
- [seleccion-esquina.md](../../contratos/issue-14/ramas/seleccion-esquina.md#L5) registra la integración en `feat/issue-14-tanda-1` (`63ef39e`) y dice que la casilla pasó a **arriba a la derecha** con `SeleccionEnEsquina`, y que el contrato histórico no se toca.
- El código actual implementa la esquina derecha: `CLASE_ESQUINA = "absolute right-0.5 top-0.5"` y `SeleccionEnEsquina` ([casilla.tsx](../../../src/components/ui/casilla.tsx#L56-L87)), usada en `VistaConmutable` (L460-L466), Envíos y `TarjetaContacto`.
- [tarjeta-lista.test.ts](../../../tests/unit/tarjeta-lista.test.ts#L27-L56) fija quién usa la clase: `audiencias`, `lista-campanas`, `tarjeta-contacto`, `vista-conmutable` y `envios-tab`; y que avisos/alertas/bandas/estado no la usan (L39-L55). El título del test dice «Envíos y la vista de Pedidos/Inventario», pero la lista incluye Campañas; conviene alinear nombre y contrato.
- No hay una prueba unitaria que fije el lado de la casilla (izquierda/derecha) en `tarjeta-lista.test.ts`; ciertas pruebas de rama citan `casilla-seleccion.test.ts` (ver ficha de rama), pero la fuente vigente en este snapshot es la ficha de integración. A verificar si existe esa prueba en el árbol actual: no forma parte de los archivos tocados por esta auditoría.

## 4. Conservar, unificar, decidir

### Conservar

- `.tarjeta-lista`, `.tarjeta-eleccion` y `.fila-lista` como contrato CSS probado de reposo/hover/selección/foco, sin mover medidas.
- La separación entre marco de app `.tarjeta` y ítem de lista: son capas distintas.
- Las anatomías que responden a una interacción irreducible: Pipeline (arrastre), Citas (rejilla calendario), Contactos (densidad propia con container queries) y Equipo (lista de apertura sin selección).
- Los colores de estado, avatares y marcas de terceros como excepciones explícitas.

### Unificar (candidatos, sin aprobar)

- **Marco de bloque** en Resultados: `Section` podría ser el contenedor común si se parametriza el radio y el padding; hoy Ventas, Origen, Higiene, KPI y esqueletos repiten `rounded-* border border-border-strong bg-card`.
- **Casilla y esquina**: una sola pieza de selección de tarjeta con dos modos semánticos (casilla real para selección múltiple; botón `aria-pressed` para agregar/quitar catálogo) y una ubicación documentada. El código ya usa la derecha; los documentos no coinciden.
- **Radio**: decidir si las tarjetas de lista deben seguir `--radio-tarjeta` o el radio semántico de lista (`rounded-xl`/`rounded-2xl`). Si se quiere propagación por tema, hoy no ocurre; si se quiere fijar, hay que documentarlo para no «arreglarlo» por accidente.
- **Estados de lista**: valorar usar `--sobre-lista` como hover único (Equipo hoy usa `bg-accent`) y `data-abierta` como única señal de detalle abierto (hoy Lista usa `data-seleccionada`).
- **Hueco**: no hay una decisión global de si las rejillas de listas deben seguir `--hueco`; hoy es mixto. Unificarlo afecta tablas y container queries: requiere prueba por pantalla.

### Decidir (preguntas abiertas)

1. ¿La tarjeta de Contactos debe medir 148 px (spec 119) o 164 px (globals.css)? ¿El diseño aprobó el cambio?
2. ¿`data-seleccionada` en la vista Lista de `VistaConmutable` es intencional para «abierta» o debe ser `data-abierta`?
3. ¿Qué contrato manda entre `tarjetas-v1` y `seleccion-esquina`? `seleccion-esquina` dice no tocar el histórico; hay que decidir cómo se versiona.
4. ¿El radio de listas sigue al tema (Alto contraste, Papel, Medianoche) o queda fijo por superficie?
5. ¿Campañas y Envíos comparten solo el contrato de estados o también una anatomía base?
6. ¿Los bloques de Resultados deben converger en `Section` o mantener marcos por bloque por su carga independiente?

## 5. Piloto propuesto (sin decisiones aprobadas)

Objetivo: validar una anatomía componible de tarjeta de lista sin reescribir todos los módulos.

**Candidato de alcance pequeño**: una sola pantalla sin selección múltiple y con detalle, por ejemplo **Contactos** o **Equipo**; o la vista Lista de **Inventario** si se quiere probar `data-seleccionada`/`data-abierta` y selección en la misma superficie. No tocar Pipeline, Citas ni Resultados en el piloto.

**Anatomía propuesta** (a discutir): un componente/estructura con

- raíz con la clase de contrato (`tarjeta-lista` o `fila-lista`) y radio decidido;
- ranura de selección/esquina opcional (casilla real o `aria-pressed` según semántica);
- ranura de media/miniatura;
- ranura de cabecera (título + estados);
- ranura de cuerpo;
- ranura de acción/pie con la regla de áreas táctiles.

No debe incluir lógica de negocio ni de detalle: la apertura, los permisos y el menú siguen en cada pantalla. El CSS de hover/selección/foco sigue viviendo en `globals.css` para no duplicarlo.

**Escenarios de verificación del piloto** (manual, cuando se apruebe): 375, 800 y 1440 px; claro y oscuro; con y sin selección; abierta vs seleccionada; nombres y textos largos (truncado/partido); teclado (Tab, foco visible, Enter/Espacio, Esc si hay menú); reducción de movimiento; zoom «chico» y «grande» y densidad compacta/espaciosa si aplica. Medir áreas táctiles ≥ 44 px en pantalla y comprobar que el hover solo aparece con puntero. Registrar evidencia en `docs/evidencia/` (no versionada) y no declarar conformidad WCAG sin medir.

## 6. Archivos revisados en este capítulo

`src/app/globals.css`, `tailwind.config.ts`, `src/components/ui/card.tsx`, `src/components/results/*`, `src/components/lista/vista-conmutable.tsx`, `src/components/orders/orders-client.tsx`, `src/components/orders/envios-tab.tsx`, `src/components/inventory/inventory-client.tsx`, `src/components/inventory/movimientos.tsx`, `src/components/contacts/contacts-client.tsx`, `src/components/settings/{team-client,team-permisos-client,perfil-panel,filas}`, `src/components/pipeline/pipeline-client.tsx`, `src/components/bookings/*`, `src/components/campanas/{lista-campanas,audiencias,tarjeta-contacto}`, `src/components/inbox/{catalogo-tarjeta,catalogo-articulos}`, `src/components/ui/casilla.tsx`, `docs/contratos/ui/tarjetas-v1.md`, `docs/contratos/issue-14/ramas/seleccion-esquina.md`, `specs/119-contactos-paginados/spec.md`, `tests/unit/tarjeta-lista.test.ts`.
