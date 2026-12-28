# 04 — Navegación y patrones transversales

> Auditoría estática de `ae5a32f9`. Sin pruebas ni recorridos visuales en este capítulo. Referencias: [reglas de diseño](../reglas.md), [fundamentos](./02-fundamentos.md), [formularios](./03-formularios.md), [README](./README.md).

## 1. Modelo de navegación: una fuente, varios pintores

### 1.1 `lib/nav.ts` centraliza datos y permisos

- `appNavGroups` decide qué entradas existen y en qué grupos, a partir de banderas de servidor (`agenda`, `pedidos`, `campanas`, `agente`), rol y `permisos` ([nav.ts](../../../src/lib/nav.ts#L56-L144)). Un grupo sin entradas no existe (L132-L136); «Ajustes» siempre cierra Administración y nunca se duplica (L44-L49, L125-L126). La Guía de inicio solo existe con IA activa y permiso `negocio.configurar` (L122-L124). Con `permisos`, filtra con `paginaPermitida(i.href, permisos)` y quita el contador de saldos si no hay `pedidos.ver` (L137-L143).
- `argumentosDeAjustes` y `settingsSections` centralizan los enlaces de Ajustes y su visibilidad por módulos, rol y permisos ([nav.ts](../../../src/lib/nav.ts#L171-L312)); al final filtra por `paginaPermitida` (L309-L311).
- `isNavActive` define la entrada activa como ruta exacta o prefijo con barra (`/inbox` y `/inbox/cv_123`) ([nav.ts](../../../src/lib/nav.ts#L314-L317)).
- El layout de la app obtiene rol y permisos efectivos y los pasa a `AppShell` → `AppNav` ([app-layout-server.tsx](../../../src/components/app-layout-server.tsx#L57-L83)); el layout de Ajustes arma los argumentos con `argumentosDeAjustes` y monta `SettingsNav` ([settings/layout.tsx](<../../../src/app/(app)/settings/layout.tsx#L18-L35>)).

La regla de autorización real es del servidor; la navegación **oculta** enlaces. La spec 119, por ejemplo, describe el menú de Contactos «cada uno bajo su permiso y bandera» ([spec.md](../../../specs/119-contactos-paginados/spec.md#L25)). No se encontró un helper único para decidir «pintar o deshabilitar» en componentes: cada pantalla recibe props como `puedeAdministrar`, `puedeEditar`, `puedeVer…` y decide.

### 1.2 Cuatro pintores para los mismos datos

| Superficie | Archivo | Qué pinta | Estado activo | Particularidades |
|---|---|---|---|---|
| Cajón móvil (`< lg`) | [app-nav.tsx](../../../src/components/app-nav.tsx#L346-L434), [L481-L499](../../../src/components/app-nav.tsx#L481-L499) | `panel()`: marca, cierre, grupos, pie con usuario, campana, tema, versión | `navItemClass(active)` (`bg-brand-tint text-brand-text`) | Mismo `panel` que el riel expandido; se cierra al navegar y con Esc |
| Riel de iconos de escritorio (`lateral`) | [app-nav.tsx](../../../src/components/app-nav.tsx#L843-L1027) | Botones redondos con icono, contador, tooltip `Tip`, expandible a panel | `bg-riel-activo text-riel-activo-texto` (tinta, no acento) ([L903-L910](../../../src/components/app-nav.tsx#L903-L910)) | `inert` en el panel colapsado y viceversa (L934, L944); tooltip `fixed` compensa zoom ([L1044-L1052](../../../src/components/app-nav.tsx#L1044-L1052)) |
| Barra superior de escritorio (`superior`) | [app-nav.tsx](../../../src/components/app-nav.tsx#L511-L836) | Enlaces planos con `navItemClass`, «Más» con lo que no cabe, menú de cuenta | `navItemClass(active)` | Mide anchos con `ResizeObserver`/`useLayoutEffect` (L557-L611); reimplementa el render de ítems (L663-L689) y el popover de cuenta (L780-L831) |
| `SettingsNav` | [settings-nav.tsx](../../../src/components/settings/settings-nav.tsx#L54-L130) | Por debajo de `sm`, un `<Select>` de secciones; desde `sm`, columna con grupos e iconos | `pathname.startsWith(t.href)` ([L86](../../../src/components/settings/settings-nav.tsx#L86), [L108](../../../src/components/settings/settings-nav.tsx#L108)) | `ICONOS_DE_GRUPO` se indexa por el título en texto ([L21-L31](../../../src/components/settings/settings-nav.tsx#L21-L31)); si un título cambia en `lib/nav.ts` y no aquí, el grupo queda sin icono (el componente lo tolera) |

**Duplicaciones reales**:

- La lista de ítems se renderiza cuatro veces con clases propias (`renderItem` en el panel, `boton` en el riel, `itemBarra`/`itemMenu` en la barra superior, `Link` en Ajustes), y los contadores se repiten en `contenidoItem` ([L95-L102](../../../src/components/app-nav.tsx#L95-L102)), riel ([L913-L917](../../../src/components/app-nav.tsx#L913-L917)) y barra superior. Es el principal riesgo de deriva: un cambio de anatomía de ítem exige tocar varios sitios, y la barra superior ya tiene su propia medición y su propio popover de cuenta.
- El estado activo de Ajustes usa `startsWith` directo en dos lugares ([L86](../../../src/components/settings/settings-nav.tsx#L86) y [L108](../../../src/components/settings/settings-nav.tsx#L108)); `AppNav` usa `isNavActive`. En los href actuales no se encontró un falso positivo obvio, pero son reglas distintas para «activo».
- La barra superior y el riel comparten `panel` y `navItemClass`, pero no los ítems de escritorio ni el menú de cuenta. Si se cambia una interacción del riel (tooltip, foco, contador), hay que replicarla en la barra superior.

**Lo justificado**: el riel usa tinta (`--riel-activo`) en vez de acento porque la referencia y la decisión 061 lo piden ([globals.css](../../../src/app/globals.css#L142-L147)); el móvil y la barra superior usan acento suave para el activo. La barra superior es un prototipo A/B con preferencia local (`nav-escritorio`), no la navegación por defecto. El `<Select>` de Ajustes en móvil evita empujar el contenido y no necesita iconos.

## 2. Cajón de detalle: `CajonDetalle` vs `BookingDrawer`

`CajonDetalle` ([cajon-detalle.tsx](../../../src/components/lista/cajon-detalle.tsx#L43-L52)) es el patrón oficial para ver/ajustar algo existente ([reglas.md](../reglas.md#L9)). Cumple:

- escritorio `≥ 1024 px`: tarjeta hermana en la ranura del `AppShell`, sin velo, con divisor arrastrable/teclable y ancho ajustable persistido; `aria-modal` ausente;
- tableta/móvil: panel fijo a la derecha con velo, `aria-modal`, `max-w 420 px` en tableta y pantalla completa por debajo de 640, con foco atrapado y Esc; cierra con fondo; `rol dialog`;
- hash opcional para compartir el detalle (`useDetalleHash`, L502-L533) y devolución de foco al disparador (L324-L342).
- Usuarios (búsqueda literal en el árbol): Pedidos ([orders-client.tsx](../../../src/components/orders/orders-client.tsx#L463-L503)), Inventario ([inventory-client.tsx](../../../src/components/inventory/inventory-client.tsx#L840-L878)), Contactos ([contacto-panel.tsx](../../../src/components/contacts/contacto-panel.tsx#L110-L139)), Equipo ([perfil-panel.tsx](../../../src/components/settings/perfil-panel.tsx#L129-L151), [persona-panel.tsx](../../../src/components/settings/persona-panel.tsx)), Pipeline ([lead-drawer.tsx](../../../src/components/pipeline/lead-drawer.tsx#L123-L302)) y Actividad ([linea-actividad.tsx](../../../src/components/actividad/linea-actividad.tsx#L271-L292)).

`BookingDrawer` ([booking-drawer.tsx](../../../src/components/bookings/booking-drawer.tsx#L21-L112)) es un `aside` propio:

- velo solo en móvil (`md:hidden`) y panel `fixed` a la derecha hasta `md`; desde `lg` es una columna estática de 360 px dentro del calendario (L100);
- no usa portal ni ranura; no atrapa el foco ni lo devuelve explícitamente (el botón cerrar recibe `autoFocus`, L105); Esc se escucha en `window` sin comprobar si hay otro diálogo encima (L59-L66), a diferencia de `CajonDetalle`, que ignora Esc si hay un `[role=dialog][aria-modal=true]` ajeno (L344-L352);
- no tiene ancho ajustable ni hash; sí tiene `role="dialog"` y cierre por velo en móvil.

**Diferencia justificada**: la cita se abre sin salir del calendario y en escritorio convive con la rejilla (no es una ranura hermana del `AppShell`); su contenido y acciones (reprogramar, retirada) son específicos. **Riesgo/decisión**: no cumple el mismo contrato de foco, Esc y anchos que `CajonDetalle`; si se abre un `ConfirmDialog` o `DialogoModal` encima, el Esc de `BookingDrawer` puede cerrarlo también (el modal consume el evento en captura o `stopPropagation`, pero el orden depende del montaje). A verificar en Citas con un diálogo anidado. Decidir si se documenta como excepción o se migra a `CajonDetalle`/una variante del mismo.

## 3. Diálogos: `DialogoModal`, `ConfirmDialog` y propios

### 3.1 `DialogoModal`

Portal a `document.body`, `role` configurable (`dialog` o `alertdialog`), etiqueta por id preferida, foco inicial, trampa de Tab, devolución de foco, bloqueo de scroll del body (con anidados), consume todas las teclas (`stopPropagation`) para que un cajón debajo no reaccione a Esc, cierre por fondo opcional, variantes `pantallaCompleta` y `pantallaCompletaMovil` ([dialogo-modal.tsx](../../../src/components/ui/dialogo-modal.tsx#L7-L13), [L33-L117](../../../src/components/ui/dialogo-modal.tsx#L33-L117)). z-index `80` (L93). Es el contenedor de "crear" y de confirmaciones con contenido rico; por ejemplo `DialogoEquipo` lo envuelve con cabecera y pie fijos ([dialogo-equipo.tsx](../../../src/components/settings/dialogo-equipo.tsx#L9-L57)), y direcciones lo usa para editar y para `alertdialog` de borrado ([direcciones-contacto.tsx](../../../src/components/contacts/direcciones-contacto.tsx#L230-L269)).

### 3.2 `ConfirmDialog`

No usa portal; se renderiza donde se invoca. Escucha Esc/Tab en `document` en captura, enfoca `[data-inicial]` (cancelar), atrapa Tab, cierra con Esc salvo `ocupado`, no cierra por fondo si está ocupado, capa por defecto `z-[70]` y prop `capa` para subirla sobre otro modal ([confirm-dialog.tsx](../../../src/components/ui/confirm-dialog.tsx#L7-L13), [L16-L33](../../../src/components/ui/confirm-dialog.tsx#L16-L33), [L40-L95](../../../src/components/ui/confirm-dialog.tsx#L40-L95)). Exporta también desde `orders/confirm-dialog.tsx` por compatibilidad ([orders/confirm-dialog.tsx](../../../src/components/orders/confirm-dialog.tsx#L1-L2)). Usuarios: Equipo/permisos, perfil, promoción, pedidos, campañas, devoluciones ([búsqueda literal en el árbol]).

Diferencias a tener presentes:

- `ConfirmDialog` bloquea el cierre mientras `ocupado`; `DialogoModal` cierra con Esc/fondo siempre salvo que el consumidor pase `onCerrar` condicionado (como `DialogoEquipo`, L37).
- `ConfirmDialog` no usa portal, por lo que hereda el `zoom` de `.app-escala`; `DialogoModal` sí es portal y queda fuera del zoom (ver [02-fundamentos.md](./02-fundamentos.md), sección 4).
- `ConfirmDialog` solo hace enfocables a botones (`FOCALIZABLES`), `DialogoModal` incluye enlaces, inputs, selects, textareas, summary y tabindex.
- Al anidarse, `ConfirmDialog` dentro de `DialogoModal` necesita `capa="z-[90]"` o superior; hoy Equipo lo hace con `capa="z-[90]"` ([team-permisos-client.tsx](../../../src/components/settings/team-permisos-client.tsx#L85-L95)).

### 3.3 Diálogos propios

Hay implementaciones que no usan ninguno de los dos. Ejemplos verificados (no exhaustivos):

- **Con portal propio**: alta de artículo ([crear-articulo-dialog.tsx](../../../src/components/inventory/crear-articulo-dialog.tsx#L144-L161), z-50, Esc propio L84-L90, sin trampa de Tab), confirmación de eliminar artículo ([confirmar-eliminar-dialog.tsx](../../../src/components/inventory/confirmar-eliminar-dialog.tsx#L78-L95), z-[70], Esc con `stopPropagation`, solo algunos botones enfocables), diálogos de categoría ([dialogos-categoria.tsx](../../../src/components/inventory/dialogos-categoria.tsx#L40-L47)), `selector-articulo` ([L146](../../../src/components/inbox/selector-articulo.tsx#L146)), `reacciones` ([L188](../../../src/components/inbox/reacciones.tsx#L188)), `panel-filtros` ([L317](../../../src/components/inventory/panel-filtros.tsx#L317)), `menu-flotante` ([L112](../../../src/components/inventory/menu-flotante.tsx#L112)), `envio-partes` ([L145](../../../src/components/orders/envio-partes.tsx#L145)).
- **Sin portal**: `BlockDialog` de Citas ([block-dialog.tsx](../../../src/components/bookings/block-dialog.tsx#L84-L95), z-50, Esc en `window` L45-L50), `loss-reason-dialog` ([L34](../../../src/components/pipeline/loss-reason-dialog.tsx#L34)), `amount-dialog` ([L46-L47](../../../src/components/pipeline/amount-dialog.tsx#L46-L47), `aria-modal`), `delete-conversation-dialog` ([L57-L58](../../../src/components/inbox/delete-conversation-dialog.tsx#L57-L58)), `forward-dialog` ([L145](../../../src/components/inbox/forward-dialog.tsx#L145)), `new-contact-dialog` ([L104](../../../src/components/contacts/new-contact-dialog.tsx#L104)), `import-contacts-dialog` ([L80](../../../src/components/contacts/import-contacts-dialog.tsx#L80)), `contacts-client` «Escribir primero» ([L722](../../../src/components/contacts/contacts-client.tsx#L722)), `importar-inventario-dialog` ([L115](../../../src/components/inventory/importar-inventario-dialog.tsx#L115)), `barra-pedidos` ([L137](../../../src/components/orders/barra-pedidos.tsx#L137)), atajos globales ([L182](../../../src/components/atajos-globales.tsx#L182), [L278](../../../src/components/atajos-globales.tsx#L278)).
- Algunos de estos son popovers/menús más que diálogos modales (`aria-modal` ausente, foco no atrapado); la deuda de «diálogos modales propios» está reconocida en [reglas.md](../reglas.md#L46). No se afirma que todos incumplan el mismo contrato: cada uno puede tener una razón (arrastre, selector de emojis, filtros anclados), pero conviene clasificarlos (modal vs popover) antes de unificar.

### 3.4 `window.confirm`

Siguen apareciendo seis usos directos: llaves API ([llaves-api-client.tsx](../../../src/components/settings/llaves-api-client.tsx#L113)), respuestas rápidas ([quick-replies-client.tsx](../../../src/components/settings/quick-replies-client.tsx#L72)), apps OAuth ([oauth-apps.tsx](../../../src/components/settings/oauth-apps.tsx#L53)), asistente de WhatsApp ([whatsapp-wizard.tsx](../../../src/components/settings/whatsapp-wizard.tsx#L581)), borrar nota interna en Bandeja ([inbox-client.tsx](../../../src/components/inbox/inbox-client.tsx#L964)) y Agente ([agent-client.tsx](../../../src/components/agent/agent-client.tsx#L103)). Está declarado como deuda en [reglas.md](../reglas.md#L43) y contradice la tabla «Confirmar algo delicado → `ConfirmDialog`, no `window.confirm`» ([reglas.md](../reglas.md#L11)). Riesgos: sin foco visible/atrapado, sin `role`, bloquea el hilo y no se puede estilizar; a verificar en móvil/PWA si el diálogo nativo se comporta igual.

## 4. Patrones de estado y respuesta

### 4.1 Carga

- `Skeleton`, `SkeletonRegion`, `SkeletonDato` y `useDiferido` (retraso de 150 ms) son el patrón compartido ([skeleton.tsx](../../../src/components/ui/skeleton.tsx#L6-L77)); `VistaConmutable` los usa para primera carga, conserva lo anterior atenuado y `inert` si hay recarga (`obsoleto`) y pinta esqueletos por vista ([vista-conmutable.tsx](../../../src/components/lista/vista-conmutable.tsx#L270-L297)); `lista/esqueletos.tsx` arma esqueletos de tabla/lista/tarjetas ([L3-L58](../../../src/components/lista/esqueletos.tsx#L3-L58)).
- También se usan cargas con texto: «Cargando…» en Marca ([branding-client.tsx](../../../src/components/settings/branding-client.tsx#L111)), «Cargando direcciones…» ([direcciones-contacto.tsx](../../../src/components/contacts/direcciones-contacto.tsx#L136-L138)), «Buscando huecos libres…» en `BookingDrawer` ([booking-drawer.tsx](../../../src/components/bookings/booking-drawer.tsx#L361)), «Calculando…» en `Section` de Resultados ([section.tsx](../../../src/components/results/section.tsx#L57-L58)). La diferencia puede estar justificada por el espacio disponible, pero no hay una regla de cuándo usar esqueleto vs texto.
- En `EmptyState` de Pedidos/Inventario se usan títulos «Cargando…» cuando aún no hay datos ([orders-client.tsx](../../../src/components/orders/orders-client.tsx#L354), [inventory-client.tsx](../../../src/components/inventory/inventory-client.tsx#L500)); es un estado mixto (vacío usado como carga) a revisar frente a `Skeleton`.

### 4.2 Vacío

- `EmptyState` ([empty-state.tsx](../../../src/components/ui/empty-state.tsx#L5-L43)) es el patrón compartido: icono en círculo `bg-brand-tint text-brand`, título, descripción y acción opcional. Aparece en plantillas, promociones, pedidos, contactos, laboratorio, campañas, inventario y actividad (17 archivos por búsqueda literal).
- También hay vacíos locales con borde punteado, por ejemplo Direcciones de Contactos ([direcciones-contacto.tsx](../../../src/components/contacts/direcciones-contacto.tsx#L161-L172)), y textos sueltos en Resultados (vacío por bloque, [sales-section.tsx](../../../src/components/results/sales-section.tsx#L63-L69)). En Contactos/Direcciones la pieza local puede estar justificada por el espacio estrecho y la acción doble; a decidir si debe converger.

### 4.3 Error

- Patrón dominante: `role="alert"` con `text-danger-text`, a menudo dentro de un bloque `bg-danger-tint border-danger-soft`. Ejemplos: error por campo en edición de Inventario ([editar-articulo-inline.tsx](../../../src/components/inventory/editar-articulo-inline.tsx#L143)), campo fecha ([campo-fecha.tsx](../../../src/components/ui/campo-fecha.tsx#L234-L238)), direcciones ([direcciones-contacto.tsx](../../../src/components/contacts/direcciones-contacto.tsx#L153), [L259](../../../src/components/contacts/direcciones-contacto.tsx#L259), [L314](../../../src/components/contacts/direcciones-contacto.tsx#L314)), login ([page.tsx](<../../../src/app/(auth)/login/page.tsx#L157-L165>)).
- Excepciones: algunos errores de bloque usan `role="status"` (por ejemplo Ventas/Origen en Resultados, [sales-section.tsx](../../../src/components/results/sales-section.tsx#L48-L53)); errores de red suelen ser un texto «No se pudo cargar…» sin botón de reintento visible, salvo `PaginaServidor.onReintentar` en `VistaConmutable` (L69-L77); `fallo` de `Cargar` en direcciones no ofrece reintento ([direcciones-contacto.tsx](../../../src/components/contacts/direcciones-contacto.tsx#L58-L65)).
- En diálogos, el error debe quedar dentro y no cerrar (direcciones L84; alta de artículo L262-L263). En general se cumple en los ejemplos revisados; a verificar diálogos propios.

### 4.4 Deshacer

- `AvisoDeshacer` es el patrón compartido: 10 s, `role="status"` cortés, no bloquea la UI, se descarta con X o al vencer, y con `pausable` pausa el plazo con puntero/foco y da botones de 44 px ([aviso-deshacer.tsx](../../../src/components/ui/aviso-deshacer.tsx#L8-L80)). `orders/aviso-deshacer.tsx` solo reexporta ([orders/aviso-deshacer.tsx](../../../src/components/orders/aviso-deshacer.tsx#L1-L2)); `useDeshacer` de Ajustes lo envuelve para revertir guardados ([deshacer.tsx](../../../src/components/settings/deshacer.tsx#L1-L24)).
- Usuarios: catálogo ([catalogo-articulos.tsx](../../../src/components/inbox/catalogo-articulos.tsx#L265)), campañas demo ([demo-campanas.tsx](../../../src/components/campanas/demo-campanas.tsx#L257)), pedidos/cajón, Equipo/perfiles. Es un aviso flotante fijo centrado; si otro aviso o diálogo se superpone, hay que revisar capas (hoy `z-[65]`, [aviso-deshacer.tsx](../../../src/components/ui/aviso-deshacer.tsx#L55)). En Pipeline hay un aviso flotante propio a `z-[75]` ([pipeline-client.tsx](../../../src/components/pipeline/pipeline-client.tsx#L1202)).
- No todas las acciones destructivas ofrecen deshacer: la deuda de `window.confirm` y los borrados con confirmación simple permanecen. Decidir cuándo «confirmar» vs «deshacer» (patrón: acciones reversibles con aviso; irreversibles con `ConfirmDialog`).

### 4.5 Permisos

- La navegación filtra por `permisos` y banderas ([nav.ts](../../../src/lib/nav.ts#L137-L143), [L309-L311)); el rol y los permisos bajan del servidor ([app-layout-server.tsx](../../../src/components/app-layout-server.tsx#L57-L70), [settings/layout.tsx](<../../../src/app/(app)/settings/layout.tsx#L18-L35>)).
- Las pantallas usan props de permiso: en Inventario la selección múltiple requiere `puedeAdministrar` ([inventory-client.tsx](../../../src/components/inventory/inventory-client.tsx#L472)); las acciones de eliminar/desactivar traducen «prohibido» del servidor a un mensaje visible ([confirmar-eliminar-dialog.tsx](../../../src/components/inventory/confirmar-eliminar-dialog.tsx#L49), [L59](../../../src/components/inventory/confirmar-eliminar-dialog.tsx#L59), [L65-L76](../../../src/components/inventory/confirmar-eliminar-dialog.tsx#L65-L76)); en Equipo la gestión de permisos se decide por `puedeGestionarPermisos` y `estado` ([team-client.tsx](../../../src/components/settings/team-client.tsx#L53-L79)); Costos se muestra según `puedeEditarCosto` ([crear-articulo-dialog.tsx](../../../src/components/inventory/crear-articulo-dialog.tsx#L64-L68), [editar-articulo-inline.tsx](../../../src/components/inventory/editar-articulo-inline.tsx#L155-L163)). La spec 119 exige que cada acción del menú de Contactos esté bajo su permiso y bandera ([spec.md](../../../specs/119-contactos-paginados/spec.md#L25)).
- Riesgo: no hay una pieza compartida de «sin permiso» (403/404): cada componente decide ocultar, deshabilitar o mostrar mensaje. Hay que evitar que ocultar en UI se confunda con autorización; el servidor sigue siendo la autoridad (constitución/AGENTS). A verificar pantallas donde un componente recibe datos y decide con flags de permiso sin pasar por el servidor.

## 5. Conservar, unificar, decidir

- **Conservar**: `lib/nav.ts` como fuente de datos/permisos y sus pruebas unitarias (`nav.test.ts`, `nav-escritorio.test.ts`); el riel con tinta y el móvil/barra superior con acento; `CajonDetalle` como patrón de detalle; `DialogoModal` y `ConfirmDialog` con sus responsabilidades; `AvisoDeshacer`; `EmptyState`/`Skeleton`; `DialogoEquipo` como envoltorio de `DialogoModal` para crear en Equipo.
- **Unificar (candidato)**: un único componente de ítem de navegación (clase activa, contador, icono, `aria-current`) usado por panel, riel y barra superior; un helper de «activo en Ajustes» con `isNavActive`; una capa z documentada y usada por diálogos propios; migrar los `window.confirm` a `ConfirmDialog` (trabajo reconocido en reglas); unificar el contrato de foco/Esc de `BookingDrawer` con `CajonDetalle` o documentar la excepción; un componente de permiso/estado «sin permiso» si se repite.
- **Decidir**: cuántos pintores de navegación se mantienen (¿la barra superior A/B sigue?); si `SettingsNav` usa `isNavActive`; si los diálogos propios se migran por lotes o se clasifican como popover/dialog modal; si `window.confirm` se sustituye ya o se deja como deuda congelada; si las cargas de Ajustes usan esqueleto o texto; si los vacíos de Contactos/Inventario convergen en `EmptyState`.

## 6. Riesgos a verificar

1. **Deriva de navegación**: cambiar un ítem/contador en un pintor y olvidar los otros (panel, riel, barra superior, Ajustes); probar los tres modos y móvil con permisos distintos.
2. **Activo en Ajustes**: `startsWith` vs `isNavActive`; rutas anidadas como `/settings/api/docs` y `/settings/api` ([settings-nav.tsx](../../../src/components/settings/settings-nav.tsx#L86), [L108](../../../src/components/settings/settings-nav.tsx#L108)).
3. **Doble Esc**: `BookingDrawer` con un `ConfirmDialog`/`DialogoModal` abierto encima; y cajones con diálogos propios `z-50`/`z-[70]`.
4. **Foco en diálogos propios**: `crear-articulo-dialog`, `confirmar-eliminar-dialog`, `BlockDialog` y otros no garantizan trampa de Tab/devolución de foco como los componentes compartidos; probar teclado y lector.
5. **Capas z**: `AvisoDeshacer` (65), `CajonDetalle` (60), `ConfirmDialog` (70), `DialogoModal` (80), tooltip (90), avisos propios (75), diálogos propios (50). Comprobar combinaciones reales.
6. **Errores no reintentables**: pantallas que muestran «No se pudo cargar» sin botón; comprobar si el usuario puede recuperarse sin recargar.
7. **Permisos solo en UI**: revisar que ocultar un botón no sea la única protección y que los mensajes de prohibido sean claros.
8. **Carga con `EmptyState`**: títulos «Cargando…» dentro de estados vacíos y esqueletos conviviendo; verificar parpadeo y semántica.
9. **Portal y zoom**: menús/tooltips/diálogos portados fuera de `.app-escala`; ver [02-fundamentos.md](./02-fundamentos.md).

## 7. Archivos revisados

`src/lib/nav.ts`, `src/components/app-nav.tsx`, `src/components/app-shell.tsx`, `src/components/app-layout-server.tsx`, [src/app/(app)/settings/layout.tsx](<../../../src/app/(app)/settings/layout.tsx>), `src/components/settings/settings-nav.tsx`, `src/components/lista/{cajon-detalle,vista-conmutable,esqueletos}.tsx`, `src/components/bookings/booking-drawer.tsx`, `src/components/ui/{dialogo-modal,confirm-dialog,aviso-deshacer,empty-state,skeleton}.tsx`, `src/components/orders/{confirm-dialog,aviso-deshacer,orders-client}.tsx`, `src/components/contacts/direcciones-contacto.tsx`, `src/components/inventory/{crear-articulo-dialog,editar-articulo-inline,confirmar-eliminar-dialog,inventory-client,movimientos}.tsx`, `src/components/settings/{deshacer,team-client,team-permisos-client}.tsx`, `src/components/campanas/demo-campanas.tsx`, `src/components/inbox/{catalogo-articulos,inbox-client}.tsx`, `src/components/agent/agent-client.tsx`, `src/components/bookings/block-dialog.tsx`, `src/components/pipeline/{pipeline-client,loss-reason-dialog,amount-dialog}.tsx`, `src/components/results/{section,sales-section}.tsx`, `src/components/orders/orders-client.tsx`, `docs/design/reglas.md`, `specs/119-contactos-paginados/spec.md`, y los archivos de `window.confirm` y diálogos propios citados en el texto.
