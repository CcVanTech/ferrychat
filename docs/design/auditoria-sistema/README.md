# Auditoría del sistema de diseño de FerryChat

> Auditoría **estática** del árbol en `ae5a32f9` (diciembre 2026). No se ejecutaron recorridos visuales ni pruebas de UI para escribir estos capítulos; todas las afirmaciones de comportamiento visual son lecturas de código, tokens y pruebas existentes. Las propuestas son candidatas a decisión, **no normas nuevas** y no modifican `docs/design/reglas.md`. Ante conflicto manda la autoridad vigente: [reglas de diseño](../reglas.md) y la constitución del repo.

## Índice

| Capítulo | Qué responde |
|---|---|
| [01 — Tarjetas y listados](./01-tarjetas-y-listados.md) | Anatomías reales (Card estática, `results/section`, `.tarjeta`, `.tarjeta-lista`, `.tarjeta-eleccion`, `.fila-lista`, módulos propios), matriz de propagación y contradicciones entre contratos de selección. |
| [02 — Fundamentos](./02-fundamentos.md) | Tokens, acento white-label vs tinta vs anillo, temas 062 y tema propio, tipografía local, tamaño/densidad/zoom, layout y portales, capas z, áreas táctiles y contraste como riesgos. |
| [03 — Formularios y campos](./03-formularios.md) | Piezas compartidas, campos locales de Inventario/Contactos, validación login vs Ajustes, contrato de campo propuesto y riesgos de foco/error/táctil. |
| [04 — Navegación y patrones](./04-navegacion-y-patrones.md) | `lib/nav.ts` como fuente, pintores duplicados de navegación, `CajonDetalle` vs `BookingDrawer`, diálogos compartidos vs propios, `window.confirm`, carga/vacío/error/deshacer/permisos. |

Cómo leer: cada capítulo trae evidencia enlazada al código con líneas, una matriz de dónde se propaga/no lo común, una sección **Conservar / Unificar / Decidir** y **Riesgos a verificar** que no deben interpretarse como fallos confirmados.

## Resumen ejecutivo

1. **Los tokens son sólidos para color y tema; la propagación es parcial en geometría.** El remapeo semántico de Tailwind y la inyección SSR de acento/temas cubren superficies, texto, estados y foco. En cambio, el radio de tema (`--radio-tarjeta`) lo consumen `.tarjeta` y usos directos como el cajón móvil de `AppNav` (`rounded-r-[var(--radio-tarjeta)]`, [app-nav.tsx](../../../src/components/app-nav.tsx#L494)), y Tailwind expone la utilidad `rounded-tarjeta` ([tailwind.config.ts](../../../tailwind.config.ts#L129-L134)); los listados usan `rounded-xl`/`rounded-2xl` (valores por defecto de Tailwind no extendidos) o `rounded-lg` fijo. `--hueco` solo se consume donde hay `var(--hueco)`; muchas rejillas usan gaps fijos. Ver [02](./02-fundamentos.md) y la matriz de [01](./01-tarjetas-y-listados.md).
2. **El contrato de listas está probado, pero su semántica de selección se mezcla con «abierta».** `.tarjeta-lista`/`.fila-lista` tienen un contrato CSS fijado por `tests/unit/tarjeta-lista.test.ts`. Sin embargo, la vista Lista de `VistaConmutable` pinta `data-seleccionada` cuando hay detalle abierto (`vista-conmutable.tsx:519`), mientras Tabla y Tarjetas usan `data-abierta`. Pedidos no tiene selección general; Inventario solo la ofrece en Tabla/Tarjetas y con permiso; Envíos y Campañas comparten estados CSS, no anatomía completa.
3. **Dos documentos de selección de tarjeta no coinciden.** `docs/contratos/ui/tarjetas-v1.md` fija la casilla arriba a la izquierda en una rama no integrada; `docs/contratos/issue-14/ramas/seleccion-esquina.md` registra la integración en `feat/issue-14-tanda-1` con la casilla arriba a la derecha; el código actual implementa la derecha (`SeleccionEnEsquina`). Falta decidir cómo se versiona/actualiza el contrato histórico.
4. **Contactos tiene una discrepancia numérica visible en estática.** `globals.css` fija `.contactos-tarjeta` en 164 px; la spec 119 habla de 148 px. A confirmar con diseño/implementación antes de tocar.
5. **La variedad de anatomías está justificada en varios casos, pero no en todos.** Pipeline (arrastre), Citas (calendario), Equipo (lista de apertura sin selección) y Contactos (densidad con container queries) tienen razones de interacción. En Resultados, en cambio, los marcos `rounded-lg`/`rounded-xl`/`rounded-2xl` conviven porque solo `BotSection` usa `Section`; es un candidato claro de unificación.
6. **Formularios: no existe un campo único ni una regla escrita de validación.** Login valida en cliente con error por campo, `aria-describedby` y foco en el primer inválido. Inventario/edición sí hace error por campo y foco; alta de Inventario y Direcciones usan un error general al pie; Ajustes tiende a «servidor + mensaje general + botón deshabilitado». Hay tres `Campo` locales distintos y alturas de campo diferentes (`h-9`, `h-11`, `h-12`). Se propone un contrato de campo en [03](./03-formularios.md), sin aprobarlo.
7. **Navegación: los datos y permisos están centralizados, el render no.** `lib/nav.ts` decide entradas y filtros por banderas/rol/permisos; `AppNav` los pinta en cajón móvil, riel y barra superior con duplicaciones, y `SettingsNav` lo hace aparte (con `startsWith` en vez de `isNavActive`). Es el mayor riesgo de deriva.
8. **Patrones transversales: hay base compartida y excepciones conviven.** `CajonDetalle`, `DialogoModal`, `ConfirmDialog`, `AvisoDeshacer`, `EmptyState` y `Skeleton` existen y se usan; a la vez hay `BookingDrawer` propio, varios diálogos propios (con portal o sin él), seis `window.confirm` vigentes y estados de carga con texto o `EmptyState` usados como carga. Capas z y zoom con portales son riesgos a verificar, no fallos medidos.
9. **Riesgos de accesibilidad que requieren navegador.** El foco `ring-brand-soft` (que un comentario del `Switch` estima en ~1.3:1), textos de 10.5–11 px, campos `Input` sin 44 px en móvil, el ojo de contraseña de 36 px, avatares con `text-white` sobre colores calculados y la escala `zoom` frente a portales son puntos a verificar en temas claro/oscuro, Alto contraste, tema propio y marca personalizada. No se declara conformidad WCAG.

## Decisiones pendientes (ninguna aprobada)

| # | Decisión | Evidencia | Impacto si no se decide |
|---|---|---|---|
| D1 | Radio de listas: ¿sigue `--radio-tarjeta` por tema o queda fijo por superficie? | [tailwind.config.ts](../../../tailwind.config.ts#L129-L140), [globals.css](../../../src/app/globals.css#L475-L591), [01 §2](./01-tarjetas-y-listados.md) | Cambios de tema (Alto contraste, Papel, Medianoche) no afectan a la mayoría de tarjetas de lista |
| D2 | Contrato de selección en tarjetas: actualizar `tarjetas-v1`, versionar o retirar; fijar lado y semántica | [tarjetas-v1.md](../../contratos/ui/tarjetas-v1.md#L3-L30), [seleccion-esquina.md](../../contratos/issue-14/ramas/seleccion-esquina.md#L5) | Dos fuentes contradictorias para futuros desarrollos |
| D3 | `data-seleccionada` en Lista de `VistaConmutable` para «abierta»: ¿intencional o deuda? | [vista-conmutable.tsx](../../../src/components/lista/vista-conmutable.tsx#L515-L524) | Fila abierta con aspecto de selección múltiple |
| D4 | Contactos: alto 164 px vs 148 px de spec 119 | [globals.css](../../../src/app/globals.css#L822-L833), [spec.md](../../../specs/119-contactos-paginados/spec.md#L25) | Duda de diseño y pruebas visuales |
| D5 | ¿Resultados converge en `Section` o mantiene marcos por bloque? | [section.tsx](../../../src/components/results/section.tsx#L16-L67), [sales-section.tsx](../../../src/components/results/sales-section.tsx#L46-L130), [ads-section.tsx](../../../src/components/results/ads-section.tsx#L50-L86) | Tres radios y paddings distintos en una pantalla |
| D6 | Foco estándar: `ring-ring` con offset vs `ring-brand-soft` como acompañante de campo | [switch.tsx](../../../src/components/ui/switch.tsx#L54-L57), [input.tsx](../../../src/components/ui/input.tsx#L9-L11), [02 §1.3](./02-fundamentos.md) | Foco heterogéneo y contraste no medido |
| D7 | Contrato de campo único y patrón de validación (cliente vs servidor; error por campo vs pie) | [03 §6](./03-formularios.md), [page.tsx](<../../../src/app/(auth)/login/page.tsx#L50-L96>), [crear-articulo-dialog.tsx](../../../src/components/inventory/crear-articulo-dialog.tsx#L92-L125) | Más `Campo` locales y errores no asociados al campo |
| D8 | Navegación: unificar render de ítems/estado activo; ¿se mantiene la barra superior A/B? | [app-nav.tsx](../../../src/components/app-nav.tsx#L663-L689), [settings-nav.tsx](../../../src/components/settings/settings-nav.tsx#L86-L108), [lib/nav.ts](../../../src/lib/nav.ts#L56-L144) | Deriva entre móvil/riel/superior/Ajustes |
| D9 | `BookingDrawer` vs `CajonDetalle`: documentar excepción o migrar foco/Esc/ancho | [booking-drawer.tsx](../../../src/components/bookings/booking-drawer.tsx#L59-L112), [cajon-detalle.tsx](../../../src/components/lista/cajon-detalle.tsx#L43-L52) | Esc anidado y accesibilidad desigual |
| D10 | Diálogos propios y `window.confirm`: clasificar y planificar migración | [reglas.md](../reglas.md#L41-L46), [04 §3](./04-navegacion-y-patrones.md) | Deuda reconocida que crece con diálogos nuevos |
| D11 | Portales y zoom: ¿heredar escala en `DialogoModal`/menús o compensar cada uno? | [dialogo-modal.tsx](../../../src/components/ui/dialogo-modal.tsx#L92-L117), [confirm-dialog.tsx](../../../src/components/ui/confirm-dialog.tsx#L72-L95), [globals.css](../../../src/app/globals.css#L627-L635) | Tamaños y posiciones distintos en «chico»/«grande» |
| D12 | Densidad: ¿`--hueco` debe gobernar listas/rejillas o queda acotado? | [globals.css](../../../src/app/globals.css#L625-L626), [resultados.md](../resultados.md#L44-L45) | «Compacta/espaciosa» afecta solo una parte de la app |
| D13 | Carga/vacío: cuándo esqueleto vs texto; `EmptyState` usando título «Cargando…» | [orders-client.tsx](../../../src/components/orders/orders-client.tsx#L354), [branding-client.tsx](../../../src/components/settings/branding-client.tsx#L111), [04 §4](./04-navegacion-y-patrones.md) | Experiencia de primera carga inconsistente |
| D14 | Permisos: pieza común «sin permiso» o mantener decisiones locales | [inventory-client.tsx](../../../src/components/inventory/inventory-client.tsx#L472), [confirmar-eliminar-dialog.tsx](../../../src/components/inventory/confirmar-eliminar-dialog.tsx#L49-L76), [04 §4.5](./04-navegacion-y-patrones.md) | Mensajes y estados distintos; riesgo de confundir ocultar con autorizar |

## Hoja de ruta por impacto

Orden sugerido solo por impacto/esfuerzo de lectura; nada de esto está aprobado ni entra en esta tanda documental.

1. **Impacto alto, esfuerzo bajo (decidir y documentar)**
   - D2/D3/D4: resolver contradicciones documentales y de semántica que confunden a cualquier cambio posterior.
   - D6: fijar el foco estándar y los casos en que `brand-soft` es aceptable.
   - Añadir pruebas de contrato que hoy no existen: lado de la casilla en tarjetas, capas z, `data-abierta` vs `data-seleccionada` en Lista.
2. **Impacto alto, esfuerzo medio (unificar por familia)**
   - D8: ítem de navegación único y helper de activo; mantener los modos de presentación (riel/superior/móvil).
   - D7: `Campo` compartido; migrar primero alta de Inventario y Direcciones; documentar validación cliente/servidor.
   - D5: converger Resultados en `Section` parametrizable (radio/padding) o justificar excepciones.
3. **Impacto medio (accesibilidad y escala)**
   - D11/D12: decisión de zoom en portales y de densidad; verificar en navegador áreas táctiles, foco y contrastes de §Riesgos de [02](./02-fundamentos.md) y [03](./03-formularios.md).
   - D9/D10: contrato de `BookingDrawer` y plan de migración de diálogos propios/`window.confirm` por lotes pequeños con prueba por pantalla.
4. **Impacto medio/bajo (pulido y prevención)**
   - D1: radio de listas; D13: estados de carga/vacío; D14: patrón de permiso denegado; catálogo vivo y controles de regresión en CI.

## Política propuesta para cambios global, familia y local

No es una norma del repo; es una propuesta operativa para que futuros cambios no se propaguen por accidente. Debe validarla el dueño antes de aplicarla.

| Nivel | Qué es | Cuándo se usa | Evidencia y control mínimo |
|---|---|---|---|
| **Global** | Token de `globals.css`, remapeo de `tailwind.config.ts`, tema en `temas.ts`, acento white-label en `branding.ts`, `AppShell`/navegación, fuentes, z-index base | Afecta a toda la app o a ambos temas; cambia contraste, escala o estructura | Revisar `tests/unit/contraste-temas.test.ts`, `temas.test.ts`, `nav.test.ts`; probar los 8 temas + tema propio + marca propia; declarar si cambia el contrato en `specs/` o `docs/contratos/`; aprobación de diseño antes de tocar aspecto (regla del repo) |
| **Familia** | Componente/clase compartida de un tipo de superficie: `.tarjeta-lista`/`.fila-lista`, `DialogoModal`, `ConfirmDialog`, `CajonDetalle`, `Campo`, `EmptyState`, `Skeleton`, `AvisoDeshacer`, `VistaConmutable`, `ui/card` | Afecta a varias pantallas del mismo primitivo; puede cambiar interacción/foco/anatomía | Extender la prueba de contrato existente o añadir una; inventariar consumidores (`grep`/test de usuarios permitidos); probar una pantalla con selección, una sin selección, una con detalle y una móvil; no crear una segunda implementación sin documentar la excepción |
| **Local** | Estilo o componente de una sola pantalla/módulo (por ejemplo `Contactos`, `Pipeline`, `Citas`, `Resultados` mientras no converjan) | La interacción o densidad no se puede expresar con la familia sin degradarla; o es un experimento acotado | Dejar comentario de por qué difiere y qué pieza común compartió; no copiar utilidades de otra pantalla sin revisar tokens; no introducir hex/radios fijos nuevos; si se repite en una tercera pantalla, evaluar si pasa a familia |

Reglas de convivencia: una necesidad, un componente; tokens antes que valores literales; excepciones de marca/identidad documentadas; todo cambio visual se valida en ambos temas y a 375/800/1440 px cuando el riesgo lo pida; nunca se relaja una prueba de contrato existente para acomodar una copia.

### Prompt reutilizable para la próxima auditoría de pantalla

```text
Actúa como auditor de UI de FerryChat (auditoría estática; no edites código en esta pasada).
Alcance: <rutas o pantalla(s)>. Commit/base: <SHA>.
Lee docs/design/reglas.md, docs/design/auditoria-sistema/README.md y el capítulo que aplique.
Revisa solo los archivos listados o necesarios; no reexplores el repo.
Entrega en docs/design/auditoria-sistema/<NN>-<tema>.md:
1) inventario de anatomías y componentes reales, con enlaces relativos al código y líneas;
2) matriz por módulo de anatomía, interacción y propagación de radio/borde/sombra/hueco/selección/tema/zoom;
3) estados: normal, hover, foco, disabled, cargando, vacío, sin resultados, error, deshacer/permiso si aplica;
4) contraste con contratos/specs/pruebas vigentes y contradicciones encontradas (cita archivo y línea);
5) conservar / unificar / decidir, separando hechos de propuestas;
6) riesgos a verificar en navegador (sin afirmar que se comprobaron), con escenarios 375/800/1440, claro/oscuro/alto contraste/tema propio y zoom chico/grande;
7) archivos revisados y verificación realizada (solo la exigida por la matriz de docs/agents/pruebas.md).
No propongas normas nuevas ni cambies docs/design/reglas.md. No hagas commit.
```

## Catálogo vivo (estado en `ae5a32f9`)

| Pieza | Fuente | Estado observado | Capítulo |
|---|---|---|---|
| Tokens de color y estados | [globals.css](../../../src/app/globals.css#L16-L258), [tailwind.config.ts](../../../tailwind.config.ts#L21-L128) | Base clara/oscura; remapeo semántico; tríadas de estado; pruebas de contraste de tokens | [02](./02-fundamentos.md) |
| Acento white-label | [branding.ts](../../../src/lib/branding.ts#L161-L275), [layout.tsx](../../../src/app/layout.tsx#L108-L117) | Presets + derivación por contraste; SSR sin parpadeo; `.nav-dark` heredado | [02](./02-fundamentos.md) |
| Temas y apariencia 062 | [temas.ts](../../../src/lib/temas.ts#L15-L590) | 8 temas + propio; cookie por persona/negocio; copia de miniatura vigilada por prueba | [02](./02-fundamentos.md) |
| Tipografía | [layout.tsx](../../../src/app/layout.tsx#L15-L65), [globals.css](../../../src/app/globals.css#L20-L29) | Fuentes locales, 4 letras elegibles; tamaños fijos en px en muchas piezas | [02](./02-fundamentos.md) |
| Escala y densidad | [globals.css](../../../src/app/globals.css#L619-L635) | Zoom en `.app-escala`, `--hueco` y `--row-py` de propagación parcial | [02](./02-fundamentos.md) |
| Marco de app `.tarjeta` | [globals.css](../../../src/app/globals.css#L472-L500) | Zona de pantalla/cajón/riel; radio y sombra por tema | [01](./01-tarjetas-y-listados.md) |
| Listas `.tarjeta-lista`/`.fila-lista`/`.tarjeta-eleccion` | [globals.css](../../../src/app/globals.css#L502-L591), [tarjeta-lista.test.ts](../../../tests/unit/tarjeta-lista.test.ts) | Contrato CSS probado; consumidores vigilados; `data-seleccionada` vs `data-abierta` a decidir | [01](./01-tarjetas-y-listados.md) |
| `VistaConmutable` | [vista-conmutable.tsx](../../../src/components/lista/vista-conmutable.tsx) | Lista/Tabla/Tarjetas; Pedidos y Movimientos sin selección; Inventario con permiso | [01](./01-tarjetas-y-listados.md) |
| `Card` estática | [card.tsx](../../../src/components/ui/card.tsx) | Marco pasivo de formularios/paneles | [01](./01-tarjetas-y-listados.md) |
| `results/section` | [section.tsx](../../../src/components/results/section.tsx) | Solo lo usa `BotSection`; marcos locales en el resto de Resultados | [01](./01-tarjetas-y-listados.md) |
| Campos compartidos | [input.tsx](../../../src/components/ui/input.tsx), [select.tsx](../../../src/components/ui/select.tsx), [campo-fecha.tsx](../../../src/components/ui/campo-fecha.tsx), [switch.tsx](../../../src/components/ui/switch.tsx), [casilla.tsx](../../../src/components/ui/casilla.tsx) | `CampoFecha` único con `type=date`; `Switch` único; tres `Campo` locales conviven | [03](./03-formularios.md) |
| Navegación | [nav.ts](../../../src/lib/nav.ts), [app-nav.tsx](../../../src/components/app-nav.tsx), [settings-nav.tsx](../../../src/components/settings/settings-nav.tsx) | Datos/permisos centralizados; 4 pintores; pruebas de nav y nav-escritorio | [04](./04-navegacion-y-patrones.md) |
| Cajón de detalle | [cajon-detalle.tsx](../../../src/components/lista/cajon-detalle.tsx), [booking-drawer.tsx](../../../src/components/bookings/booking-drawer.tsx) | Compartido en listados/Equipo; `BookingDrawer` excepción en Citas | [04](./04-navegacion-y-patrones.md) |
| Diálogos | [dialogo-modal.tsx](../../../src/components/ui/dialogo-modal.tsx), [confirm-dialog.tsx](../../../src/components/ui/confirm-dialog.tsx) | Compartidos con reglas distintas (portal/zoom, foco, capa); conviven propios | [04](./04-navegacion-y-patrones.md) |
| Avisos y estados | [aviso-deshacer.tsx](../../../src/components/ui/aviso-deshacer.tsx), [empty-state.tsx](../../../src/components/ui/empty-state.tsx), [skeleton.tsx](../../../src/components/ui/skeleton.tsx) | Patrones compartidos; usos locales de carga/vacío y errores sin reintento | [04](./04-navegacion-y-patrones.md) |
| Contratos documentales | [tarjetas-v1.md](../../contratos/ui/tarjetas-v1.md), [seleccion-esquina.md](../../contratos/issue-14/ramas/seleccion-esquina.md) | Dos versiones de la casilla de tarjeta sin reconciliar | [01](./01-tarjetas-y-listados.md) |

Mantener este catálogo cuando se apruebe y ejecute un cambio de familia: actualizar fila, enlace y capítulo afectado en el mismo PR.

## Controles de regresión existentes y propuesta operativa

Los controles **existentes** que tocan lo auditado (no se ejecutaron en esta tanda documental salvo la verificación de cierre indicada abajo):

| Control | Qué fija | Dónde |
|---|---|---|
| `tests/unit/tarjeta-lista.test.ts` | Usuarios permitidos de `.tarjeta-lista`, avisos excluidos, que hover/selección/foco no mueven medidas | [tarjeta-lista.test.ts](../../../tests/unit/tarjeta-lista.test.ts) |
| `tests/unit/contraste-temas.test.ts` | Pisos de contraste de tokens Menta/Noche, tarjetas de lista, acento/presets (no cubre todo tema propio/marca ni cada tipografía) | [contraste-temas.test.ts](../../../tests/unit/contraste-temas.test.ts) |
| `tests/unit/temas.test.ts` | Coherencia de `temas.ts`, miniatura vs `globals.css` | ver `tests/unit/temas.test.ts` |
| `tests/unit/switch.test.ts` | Geometría del `Switch` y prohibición de copias | [switch.test.ts](../../../tests/unit/switch.test.ts) |
| `tests/unit/campo-fecha.test.ts` | Máscara/validación de fechas | ver `tests/unit/campo-fecha.test.ts` |
| `tests/unit/nav.test.ts`, `nav-escritorio.test.ts` | Entradas/permisos y preferencia de navegación | ver `tests/unit/` |
| E2E con mocks (`pedidos --solo=cajones|seleccion|barra`, `envios --solo=filtros` u otros) | Escenarios de selección/cajones/envíos cuando se toque comportamiento | [pruebas.md](../../agents/pruebas.md#matriz-de-validaciones) |
| Pruebas de foco/casilla existentes por rama | `casilla-seleccion` y otras citadas en fichas de rama; verificar su presencia antes de asumirlas | [seleccion-esquina.md](../../contratos/issue-14/ramas/seleccion-esquina.md#L5) |

Controles **propuestos** (no creados aquí): prueba que fije el lado y semántica de la casilla de tarjeta; prueba de `data-abierta` vs `data-seleccionada` en `VistaConmutable`; prueba del alto de `.contactos-tarjeta` si se decide; prueba de capas z de diálogos/avisos; prueba de escalas de diálogo portal vs inline si se decide D11; ampliar contraste a tema propio y marca propia cuando exista una matriz de prueba; revisión visual humana registrada en `docs/evidencia/` para cambios de aspecto (no versionada).

## Cierre documental de esta tanda

- **Alcance**: cinco archivos nuevos, todos en `docs/design/auditoria-sistema/`: `README.md`, `01-tarjetas-y-listados.md`, `02-fundamentos.md`, `03-formularios.md`, `04-navegacion-y-patrones.md`. No se editó `docs/design/reglas.md` ni ningún otro archivo; sin commit.
- **Enlaces relativos**: comprobados desde cada capítulo contra la ruta resuelta (incluidos los que contienen paréntesis en `src/app/(auth)/…` y `src/app/(app)/…`, escritos con destino entre ángulos). Si se mueve un archivo citado, actualizar el enlace en el capítulo y en este catálogo.
- **Verificación exigida para solo documentación** según la matriz de [pruebas.md](../../agents/pruebas.md#matriz-de-validaciones): mientras se itera, revisar el diff; al cerrar, una vez `pnpm typecheck && pnpm lint && pnpm test` (sin `build` salvo regla de cierre de AGENTS; esta tanda no toca configuración, dependencias, rutas ni build). Esta es la verificación de cierre que acompaña la entrega; no se ejecutaron E2E ni pruebas de UI, coherente con el alcance estático declarado.
- **Siguiente turno**: este README y el catálogo quedan como índice estable; los cambios de código derivados de las decisiones D1–D14 no forman parte de esta auditoría.
