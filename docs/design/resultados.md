# Hoja de diseño — Resultados (`/results`)

> Plantilla: `_plantilla.md`. Entregable de la issue 14 (rama `feat/14-resultados`). Solo UI y lógica pura de cliente: sin cambios de servidor ni de cálculo.

## Objetivo
Que el dueño entienda en diez segundos cómo va el negocio y qué atender hoy: primero lo urgente, luego cuatro cifras, una gráfica ancha, el embudo y de dónde llegan. Sin depender de la bandera `PEDIDOS` (Vendido/Cobrado/Por cobrar llegan en otra entrega).

## 3 acciones principales
1. Leer lo que hay que atender hoy y abrir a la persona en la bandeja (`/inbox?contact=`).
2. Cambiar el periodo con la píldora (atajos, o rango con calendario) y decidir si comparar con el periodo anterior.
3. Recorrer la serie (puntero o teclado; «Ver tabla»), el embudo y la tabla de origen/anuncios con su filtro.

## Lo que cambió respecto de la pantalla anterior
- **Cabecera en una línea**: «Resultados» + un único control de periodo. La píldora resume («Últimos 30 días · 24 nov – 23 dic») y abre un menú con atajos, fechas legibles («24 nov 2026»), calendario de rango y zona horaria. «Comparar periodo anterior» vive en las opciones de la gráfica, que es lo único que cambia.
- **Periodo con calendario**: «Desde» y «Hasta» abren un calendario de mes en español (semana desde lunes, flechas de mes, hoy marcado). Tocar «Desde» edita el inicio y pasa solo a «Hasta»; si el fin queda antes del inicio se intercambian. No se puede elegir después de `today` del negocio ni más de 366 días (`MAX_DIAS_RANGO`, el tope del servidor). Los datos se piden al completar el rango; los atajos aplican y cierran. Esc cierra primero el calendario y luego el menú, devolviendo el foco. Lógica pura en `src/lib/resultados-calendario.ts`; sin `type="date"` (spec 097), sin dependencias nuevas.
- **Para atender hoy** arriba (antes «Qué se está cayendo», al final). Como mucho tres avisos con su número y lista desplegable de personas con enlace real: ventanas por cerrarse, clientes en silencio más de una semana (único aviso con dinero: `silentAmountCents`), mensajes que no llegaron (solo error y conteos; sin enlace ni «Reintentar envío» porque la API no da conversación). Sin pendientes: una línea verde y delgada.
- **Tarjetas de cifras, estilo «Lienzo»** (`Marco` en `kpis.tsx`, igual para Pedidos y Pipeline): nombre e icono en círculo tintado, importe con los decimales más chicos, píldora de variación («+12 %») y la serie del periodo como fondo, desvanecida hacia la izquierda (`aria-hidden`; solo con al menos dos días con datos). El valor anterior real va en el `title` y en el texto para lector de pantalla; sin base previa no se pinta nada. Los saldos (Por cobrar, Por devolver) dicen «Saldo actual». Los desgloses quedan entre la cifra y el pie. Tasa de cierre lleva la barra ganados/perdidos. El tono nunca es solo color (flecha + signo).
- **Gráfica ancha**: título, serie y rango («Vendido · 9–15 dic»), total con «+20 % vs. anterior» y «Anterior $…», y selector de serie. El botón de opciones abre un panel con tipo (línea, área, barras), curva (recta, suave; no aplica a barras) y «Comparar periodo anterior». Por defecto, área suave y comparando; no se guarda entre visitas. La curva es monótona: nunca rebasa los datos. La serie anterior es discontinua (barra gris en barras), pedida aparte a `/api/analytics/sales` con `previousFrom`/`previousTo`; si falla o no hay base no se muestra nada. Puntero y teclado (`← →`, Inicio, Fin, Esc), anuncio `aria-live` y «Ver tabla» al pie. Tres líneas de escala; las marcas del eje se reducen en móvil (`indicesDeMarcas`) y respetan `period.granularity`.
- **Embudo a todo el ancho** («Dónde se quedan los prospectos»): una fila por etapa con rejilla fija de cuatro columnas (Etapa · barra con el número · «Pasan a la siguiente» · «Días aquí»). El nombre trunca con `title` y texto completo en `sr-only`; los números no se parten; aguanta 8 etapas, nombres de 40 caracteres y cifras de 5 dígitos. «Mayor caída» es una marca pequeña en la columna de porcentaje de UNA fila (la tasa más baja con `reliable`; sin muestra fiable, ninguna), con el hueco reservado en todas. Las tasas llevan su muestra (`RateDto`) accesible y las de muestra chica se atenúan. Los días por etapa (`timing`) se integran en la fila. En móvil: dos líneas por etapa (nombre y número; barra y debajo «77 % pasa · 0,5 días»). Debajo, compactos: motivos de pérdida y «Del primer contacto al cierre: N días»; sin datos, una sola línea («Aún no hay tratos perdidos ni tiempos que medir»). «Hoy en el embudo» (tratos abiertos, sin monto, otra moneda, historial incompleto) queda en su tarjeta.
- **De dónde llegan**: una sola tabla con origen y anuncio juntos (una fila por origen sin anuncio y una por anuncio; la fila agregada «Anuncio» solo se usa si no hay anuncios detallados, para no contar dos veces), filtro Todos / Con anuncio / Sin anuncio con contadores, barras dentro de la celda y notas largas en un «ⓘ» junto al encabezado. La columna antes «Ventas» se rotula «Hoy en Ganado» (prospectos del periodo que hoy están en Ganado), con explicación en «ⓘ»: es una medida distinta de «Tratos ganados» (cierres del periodo). El cálculo no cambia.
- **Se conserva**: bloque del agente (y citas con `AGENDA`), tratos abiertos hoy, tratos sin monto, avisos de otra moneda y de historial incompleto, error por bloque, datos anteriores atenuados al recargar, descarte de respuestas tardías por `AbortSignal` y zona del negocio.
- **Primera carga**: huecos con el alto real de cada bloque (`skeleton.tsx` de Resultados sobre `Skeleton`/`SkeletonRegion` de `src/components/ui/skeleton.tsx`, con `animate-pulse` apagado en `prefers-reduced-motion`).
- **Tema y color**: solo tokens; blanco/borde fino; azul solo para enlaces accionables y la serie principal. Claro y oscuro.

## Estados obligatorios
| Estado | Qué se ve / cómo se comporta |
|---|---|
| Normal | Avisos → cifras → gráfica → embudo → Hoy en el embudo → origen y anuncios → agente (si aplica). |
| Hover | Enlaces subrayados; botones/píldoras con `hover:bg-accent`; gráfica muestra el punto bajo el puntero. |
| Focus (visible, teclado) | `focus-visible:ring-2 ring-ring` en píldora, atajos, fechas, días del calendario, selector de serie, svg de la gráfica, filtros, «ⓘ» y botones de aviso. Anillo desplazado donde hay fondo. |
| Disabled | Días del calendario no elegibles (después de hoy o que exceden 366 días) atenuados y `disabled`; mes siguiente deshabilitado si su día 1 es posterior a hoy. |
| Cargando (skeleton) | Primera carga por bloque: `HoySkeleton`, `VentasSkeleton`, `OrigenSkeleton`, `AgenteSkeleton`; al recargar con datos, la sección anterior se queda atenuada (`opacity-60`, `aria-busy`). |
| Vacío (sin datos) | Ventas: «No hay prospectos ni cierres en este periodo. Prueba con un rango más amplio.»; Origen: «No empezó ninguna conversación en este periodo.»; embudo sin movimientos: línea propia; higiene limpia: línea verde. |
| Sin resultados (filtro) | Filtro de origen sin filas: «Sin conversaciones con ese filtro en el periodo.» |
| Error (red, 422…) | Error por bloque con el mensaje del servidor o «No se pudo cargar. Revisa tu conexión.»; los demás bloques siguen. El fallo de la serie anterior es silencioso. |
| Calendario abierto | Menú de 360 px máx. que cabe en 390 px y hace scroll si hace falta; rejilla 7×6 con `role="grid"`, días `role="gridcell"` con `aria-selected`, `aria-current="date"` en hoy y etiqueta completa; anuncio `aria-live` del rango. |

## Teclado del calendario
Flechas mueven día (salta los no elegibles), Inicio/Fin van al lunes/domingo de la semana, RePág/AvPág cambian de mes, Intro elige, Esc cierra primero el calendario (foco al botón «Desde»/«Hasta») y luego el menú (foco a la píldora).

## Tema claro y oscuro
Solo tokens de `globals.css`: `bg-card`, `bg-background`, `bg-subtle`, `text-foreground`, `text-text-2/3`, `border`, `border-strong`, `brand`/`brand-tint`/`brand-ink`, `success-text`, `danger-text`, `warning-tint/soft/text`. El día seleccionado del calendario usa `bg-brand text-brand-fg`; los intermedios `bg-brand-tint`. Barras y cifras con `tabular-nums`.

## Densidad y escala (062)
Los espacios internos de tarjetas usan utilidades fijas (`p-4`, `gap-3`) para no romper la rejilla fija del embudo ni las columnas de la tabla; `--hueco` y `--escala` siguen afectando al resto de la app. Pendiente: revisar a 0.93 y 1.1 si la rejilla del embudo necesita más aire.

## Móvil 375–390 px y textos largos
- Cifras: la principal a todo el ancho y las demás también apiladas; Todas las cifras `whitespace-nowrap`; el tamaño baja por longitud (`$1,234,567.89` cabe).
- Embudo: dos líneas por etapa, nombre truncado con texto completo accesible; número, % y días sin partirse.
- Tabla de origen: 5 columnas con `table-fixed`; cabeceras cortas en móvil («Conv.», «Prosp.») salvo «Hoy en Ganado» que se conserva; sin scroll horizontal.
- Calendario: días de 40 px de alto (44 con el hueco), menú con scroll interno; nunca ensancha la página.
- Áreas táctiles: ≥ 40 px en controles del calendario y ≥ 44 px equivalentes con `min-h-10` en píldora/toggle.

## Archivos que toca
- `src/components/results/results-client.tsx` — estado, carga por bloques, serie anterior, cabecera.
- `src/components/results/range-picker.tsx` — píldora, menú de atajos, fechas y calendario; exporta `shortcuts`/`defaultRange`.
- `src/components/results/calendario-rango.tsx` — calendario de mes reutilizable (solo aquí por ahora).
- `src/lib/resultados-calendario.ts` — rejilla, meses, elegibilidad, intercambio y tope de 366 días.
- `src/components/results/resultados.ts` — lógica pura: comparación en palabras, mayor caída, marcas del eje, mini gráfica, unión origen/anuncio, escalas.
- `src/components/results/kpis.tsx`, `serie.tsx`, `funnel.tsx`, `hygiene-section.tsx`, `ads-section.tsx`, `sales-section.tsx`, `skeleton.tsx`.
- `tests/unit/resultados-ui.test.ts` — pruebas de la lógica pura; `tests/e2e/us-resultados.md` — guion actualizado.
- `specs/111-resultados-prioridad-y-calendario/spec.md` — spec ligera.

## Cómo se verifica
`pnpm typecheck && pnpm lint && pnpm test` y recorrido manual con `pnpm dev`: `/results` en claro y oscuro a 1440, 1024 y 390 px con datos cargados (8 etapas, nombres de 40 caracteres, 5 dígitos), con y sin «Comparar», con calendario abierto (inicio → fin → intercambio → tope 366 → después de hoy), y en una base recién sembrada (sin base previa: no aparece comparación ni línea anterior).
