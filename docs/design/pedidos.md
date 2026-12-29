# Hoja de diseño — Pedidos (`/orders`, detrás de `PEDIDOS=on`)

> Proceso: leer esta hoja y solo los archivos listados; no reexplorar el repo. Plantilla: `_plantilla.md`.

## Objetivo
Ver, buscar y mover pedidos manuales (borrador → confirmado → preparando → entregado, o cancelado) sin perder el control del stock.

## 3 acciones principales
1. Encontrar un pedido (búsqueda por ID o cliente, filtro por estado).
2. Abrir su detalle (líneas, totales, historial).
3. Avanzar o cancelar el pedido desde el cajón.

## Aprobado (implementado en código)
- Conmutador compacto **Lista | Tabla**: 30 px visibles, área táctil de 44 px (`after:` con inset), `aria-pressed`, foco visible; la preferencia se guarda por pantalla (`pedidos-vista`).
- Búsqueda con debounce de 150 ms; `/` enfoca el campo (salvo al escribir en otro), `Esc` limpia y, con el campo vacío, suelta el foco.
- Filtro por estado (`select`), filtro por fecha (todas, hoy, ayer, 7 días, este mes, mes pasado, este año o personalizado) y contador «n de total»; la fecha se recuerda por pantalla y filtra por `createdAt`.
- «Personalizado» abre un popover anclado con dos datepickers (`Desde`/`Hasta`) topados a **hoy local**: no se pueden elegir fechas futuras. «Aplicar» lo emite, «Limpiar» vuelve a todas; Escape y un clic fuera cierran sin aplicar.
- El estado es un chip compartido (`Chip`: punto de 7px + texto): borrador neutral, **confirmado y entregado en verde `success`** (el texto los distingue), preparando warning y cancelado danger.
- Paginación en el cliente de 20 por página: primero se ordena, después se corta; cualquier cambio de búsqueda, estado o fecha vuelve a la página 1. El pie compartido muestra siempre «n pedidos · Página X de Y», también con una sola página.
- Armazón de alto completo: conmutador y búsqueda fijos, zona de datos con scroll propio, `thead` pegajoso en la tabla y pie de paginación siempre al fondo del contenedor.
- Lista agrupada por día con la etiqueta **fuera** de las tarjetas («HOY · 2» se compone de etiqueta + conteo) y cada fila en tarjeta-botón (hora, ID + cliente, estado, total; borrador muestra «Por confirmar»).
- Tabla: Pedido / Cliente / Fecha y hora / Estado / Total; `scope="col"`, scroll horizontal (mín. 560 px).
- Cajón lateral (420 px en ≥ lg, pantalla completa en móvil) con cliente, dirección, líneas, totales (estimado en borrador), historial y acciones al pie; `Esc`, X y fondo lo cierran.
- Deep link `?pedido=<id>` (y hash `#pedido=`).
- Ordenamiento por columnas en `VistaConmutable`: columnas con `orden` opcional, `aria-sort`, iconos, estado en la URL (`?orden=&dir=`, validado), ciclo asc↔desc, orden por defecto el de siempre; en la lista, ordenado dentro de cada día.
- Foco al cerrar el cajón: vuelve al botón de la fila (`data-detalle-id`); si el nodo disparador ya no está, el cajón busca su gemelo por ese atributo. Desde la tabla, la fila pasa su botón (el `<tr>` no es enfocable).
- Recuperar cancelados: «Reabrir como borrador» solo desde cancelado (no desde entregado), vía `POST /api/orders/[id]/status` con `to: "borrador"` (`reopenOrder`).
- Aviso «Deshacer» de 10 s tras cancelar (`aviso-deshacer.tsx`, `DURACION_DESHACER_MS`).
- Diálogo propio (`confirm-dialog.tsx`) para cancelar y reabrir, en lugar de `window.confirm`.

## Pendiente o límites conocidos
- Sin probar: el descarte automático del aviso «Deshacer» a los 10 s.
- Enlace al mensaje de origen: hoy «Abrir conversación» va a `/inbox?contact=<id>`, no al mensaje.
- Foco al cerrar tras abrir por hash/deep link: no hay disparador, así que el foco no vuelve a una fila (caso conocido).
- Revisión visual en modo oscuro y en las densidades.
- Paginación y orden en el servidor de Pedidos (hoy `GET /api/orders` se carga completo y se pagina en el cliente; ver `docs/dev/recetas.md`).

## Estados UI
| Estado | Hoy |
|---|---|
| Normal / hover / focus | Hecho (tarjeta con borde y sombra al hover; `ring-brand-soft` al foco; fila de tabla `hover:bg-accent`). |
| Disabled | Botones del pie con `disabled={loading}`. |
| Cargando | Esqueleto de la vista activa (Lista y Tabla; el cajón de detalle y el hilo de la Bandeja tienen el suyo) tras ~150 ms, con la forma y el alto reales. En la primera carga únicamente; al cambiar filtro, orden o página se conservan las filas anteriores atenuadas (`aria-busy`, `inert`) y el contador no vuelve a «0 de 0». |
| Vacío | `EmptyState` «Todavía no hay pedidos» + enlace a la bandeja. |
| Sin resultados | `EmptyState` + «Limpiar búsqueda». |
| Error de red | Solo una línea `role="status"` bajo el encabezado; **falta estado de error con «Reintentar»**. |
| Acción en curso | Solo botones deshabilitados; **falta indicador visible** (spinner/texto). |

## Tema, densidad, móvil
Solo tokens (`bg-card`, `text-text-2/3`, `border`, `kicker`, `success/danger/warning` vía `Badge`). Densidad/escala (`--hueco`, `--escala`): la lista usa `gap-2` fijo, **por confirmar** si debe seguir `--hueco`. Móvil 375 px: cajón a pantalla completa; ID, cliente e importe largos truncan en lista (`truncate`); la tabla desplaza en horizontal.

## Archivos implicados
- `src/components/orders/orders-client.tsx` — pantalla
- `src/components/lista/{vista-conmutable,barra-listado,cajon-detalle}.tsx` — piezas compartidas con Inventario
- `src/lib/{listado,pedidos,pedidos-fechas,pedidos-vista}.ts`
- `src/app/(app)/orders/`, `src/app/api/orders/`, `src/server/orders/`
- `specs/080-pedidos-inventario/spec.md`, `tests/e2e/us-pedidos.md`

## Cómo se verifica
`pnpm typecheck && pnpm lint && pnpm test` y `pnpm e2e pedidos`; recorrido manual en claro/oscuro, 375 px y densidades.
