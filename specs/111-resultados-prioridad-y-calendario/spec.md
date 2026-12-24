# 111 — Resultados: prioridad, cifras, gráfica, embudo y calendario de rango

- **Estado:** implementado en `feat/14-resultados` (issue 14).
- **Alcance:** solo `src/components/results/**`, la página de resultados, `src/lib/resultados-calendario.ts`, pruebas y documentación. Sin cambios de servidor, de cálculo ni de API. Sin Vendido/Cobrado/Por cobrar (otra entrega): la pantalla usa las cifras de tratos (variante «Sin Pedidos»).
- **Diseño:** [docs/design/resultados.md](../../docs/design/resultados.md).
- **Guion:** [tests/e2e/us-resultados.md](../../tests/e2e/us-resultados.md).

## Problema
La pantalla anterior repartía la atención entre seis tarjetas verdes, dos gráficas a medias y un bloque de higiene al final; repetía «sin base previa (0)», no explicaba la diferencia entre «Tratos ganados» y «Ventas» por origen, mostraba una franja de embudo y otra columna de tiempos separadas, y el rango solo se podía cambiar con atajos o campos ISO.

## Decisión
1. **Prioridad primero**: «Para atender hoy» arriba, como mucho tres avisos con su número y lista desplegable de personas con enlace a `/inbox?contact=`. Solo «clientes en silencio» enseña dinero (`silentAmountCents`); los mensajes fallidos no tienen conversación en el DTO y no llevan enlace.
2. **Cuatro cifras** blancas con borde fino y una principal (Dinero ganado). La comparación va en palabras con el valor anterior real; sin base previa no se pinta nada. Cada cifra usa su mitad derecha con la mini serie del periodo si hay ≥ 2 días con datos; Tasa de cierre lleva barra ganados/perdidos.
3. **Una gráfica ancha** con selector (Dinero ganado, Prospectos, Tratos ganados). La serie del periodo anterior se pide aparte a `/api/analytics/sales` con `from`/`to` = `period.previousFrom`/`previousTo` del bloque actual, solo con «Comparar» activo; su fallo no afecta al bloque. Las marcas del eje se reducen según el ancho y respetan `period.granularity`.
4. **Embudo a todo el ancho** con una fila por etapa: Etapa · barra con el número · «Pasan a la siguiente» · «Días aquí». «Mayor caída» es una marca pequeña en la columna de porcentaje de una sola fila (la tasa más baja con `reliable`; sin ninguna fiable, no se marca), con hueco reservado. Días (`timing`), motivos de pérdida y «Del primer contacto al cierre» se integran abajo; vacíos se funden en una línea.
5. **De dónde llegan**: una tabla con origen y anuncio juntos; la fila agregada «Anuncio» de `sources` no se pinta si hay `ads` (evita doble conteo). Filtro Todos / Con anuncio / Sin anuncio. La columna «Ventas» se rotula «Hoy en Ganado» (prospectos del periodo que hoy están en Ganado) con explicación en «ⓘ», sin tocar el cálculo. Las notas largas pasan a «ⓘ».
6. **Periodo con calendario**: píldora que resume el rango; menú con atajos, fechas legibles («24 nov 2026»), calendario de mes en español (semana desde lunes, hoy marcado) y zona horaria. «Desde» fija inicio y pasa a «Hasta»; si el fin queda antes, se intercambian. Límites: no después de `today` del negocio y ≤ 366 días (`MAX_DIAS_RANGO`). Los datos se piden al completar el rango; atajos aplican y cierran. Esc cierra calendario y luego menú devolviendo el foco.
7. **Primera carga** con huecos del alto real por bloque; los datos anteriores se atenúan al recargar; respuestas tardías se descartan con `AbortSignal`.

## Fuera de alcance / límites conocidos
- Vendido, Cobrado y Por cobrar (requieren `PEDIDOS=on` y servidor) no entran.
- La API no da la tasa del periodo anterior (`kpis.winRate` es un `RateDto` sin comparativo), así que Tasa de cierre no lleva texto de comparación.
- Los mensajes que no llegaron no se pueden enlazar a su conversación porque `HygieneBlockDto.failedMessages` solo trae error, conteo y fecha.
- El servidor no acepta `previousFrom`/`previousTo` como parámetros: la serie anterior se obtiene pidiendo `/api/analytics/sales` con el rango anterior ya resuelto por el bloque.
- Los huecos de primera carga viven en `src/components/results/skeleton.tsx` y usan `Skeleton`/`SkeletonRegion` de `src/components/ui/skeleton.tsx` (112).

## Pruebas
- `tests/unit/resultados-ui.test.ts`: comparación en palabras (más/menos, igual, sin base, invertir), mayor caída (fiable, muestra chica, empates), marcas del eje por ancho y granularidad, escalas/formatos, mini gráfica, unión y filtro de origen, rejilla de calendario (lunes, año, bisiesto), elección de extremos, intercambio, tope de 366 días y salto de días no elegibles en teclado.
- `pnpm typecheck && pnpm lint && pnpm test`.
- Recorrido manual en navegador (1440/1024/390, claro/oscuro, con datos y sin base previa, calendario abierto).
