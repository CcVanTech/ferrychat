# Tareas — Spec 081 Catálogo visual

Supuesto previo (fuera de la 081): las rutas `/api/inventory/**` ya exigen
`canConfigure` para desactivar, reactivar y eliminar (otro cambio en curso), y
la demo de agencia ya trae su inventario de servicios; ver `spec.md`.

F1–F3 y F3b están implementadas; F4 sigue pendiente. «Hecho» = el criterio de la última
columna se cumple y `pnpm typecheck && pnpm lint && pnpm test` pasa.

## F1 — Datos, migración y API de categorías

| # | Tarea | Archivos probables | Hecho cuando |
|---|---|---|---|
| T1.1 | Prefijo `inventoryCategory: "icat"` | `src/lib/db/ids.ts` | `newId("inventoryCategory")` empieza con `icat_` |
| T1.2 | Tabla `inventory_category` (con `icon` text NULL, sin `CHECK`) + columnas `category_id`, `image_asset_id` + índices | `src/lib/db/schema.ts` | typecheck verde; `pnpm db:generate` produce un solo `0036_*.sql` |
| T1.3 | Revisar el SQL: solo `CREATE TABLE`, `ADD COLUMN` NULL, índices, FKs; sin `DROP` | `drizzle/0036_*.sql`, `drizzle/meta/*` | `pnpm db:migrate` sobre una base con datos de 080 no pierde filas |
| T1.4 | Prueba Postgres: borrar una organización en cascada con categorías y artículos asignados NO falla; borrar categoría con artículos sin reasignar falla (23503) | `scripts/test-pedidos-postgres.mjs` (suite nueva `categorias`) | `pnpm test:pedidos:postgres --suite=categorias` verde |
| T1.5 | Pura: `normalizarNombreCategoria`, validación de nombre | `src/lib/inventario-categorias.ts`, `tests/unit/inventario-categorias.test.ts` | «Eléctrico»/«electrico »/«ELÉCTRICO» dan la misma llave |
| T1.6 | Servicio: listar con conteos, crear, renombrar, activar, ordenar, eliminar con `moveTo` (transacción, `FOR UPDATE`) | `src/server/orders/categorias.ts` | prueba Postgres: reasignar+borrar atómico; carrera con asignación → 409 |
| T1.7 | Rutas con Zod `.strict()`, `canConfigure`, bandera | `src/app/api/inventory/categories/**` | 403 a `member` en POST/PATCH/PUT/DELETE; 404 con `PEDIDOS` apagada; 404 cross-org |
| T1.8 | `POST/PATCH /api/inventory` aceptan `categoryId`; `GET` devuelve `categoryId`, `category`, `imageAssetId`, `imageUrl` | `src/app/api/inventory/route.ts`, `[id]/route.ts`, `src/server/orders/articulo-patch.ts`, `service.ts` | `categoria_invalida`/`categoria_inactiva` probados; el listado sigue devolviendo `items` y sus campos viejos |
| T1.9 | Guarda de aislamiento por unidad | `tests/unit/inventario-categorias-scoping.test.ts` (patrón de las que escanean `src/`) | falla si una consulta de categorías no usa `scoped()` |
| T1.10 | Módulo de íconos: `CLAVES_ICONO` (36, `as const`), tabla clave → componente `lucide-react` con imports nombrados, `iconoDeCategoria(clave)` que devuelve `null` si es NULL o desconocida | `src/lib/inventario-iconos.ts`, `tests/unit/inventario-iconos.test.ts` | la prueba comprueba que **cada clave** resuelve a un componente definido (falla si lucide renombra), que no hay claves repetidas ni en mayúsculas/espacios, y que una clave desconocida o `null` devuelve `null` sin lanzar |
| T1.11 | `icon` en el servicio y las rutas de categorías: `z.enum(CLAVES_ICONO)` en POST/PATCH (`null` quita), `icon` en `CategoriaDto`; `category.icon` en el listado de artículos | `src/server/orders/categorias.ts`, `src/app/api/inventory/categories/**`, `src/app/api/inventory/route.ts` | clave fuera de la lista → 422 `icono_invalido`; PATCH con `icon:null` lo quita y omitirlo lo conserva; `member` recibe 403; `GET /api/inventory` trae `category.icon` |

## F2 — Pestaña «Categorías» y filtro

(Se integra tras la fase A del otro agente en `src/components/inventory/**`.)

| # | Tarea | Archivos probables | Hecho cuando |
|---|---|---|---|
| T2.1 | Pestaña `?vista=categorias`: lista ordenable (arrastrar + botones subir/bajar accesibles), conteos, estados vacío/carga/error | `src/components/inventory/categorias.tsx`, `inventory-client.tsx` | recorrido manual claro/oscuro/375 px; orden persiste tras recargar |
| T2.2 | Crear/renombrar/desactivar con mensajes de 409; eliminar con diálogo de destino | mismo + `confirmar-eliminar-dialog.tsx` | eliminar con N>0 sin destino es imposible desde la UI y 409 en la API |
| T2.3 | Selector de categoría en alta y cajón | `crear-articulo-dialog.tsx`, `editar-articulo-inline.tsx` | asignar, cambiar y quitar persiste; inactiva solo si ya estaba |
| T2.4 | Sección «Categoría» del panel de filtros con conteos y «Sin categoría»; estado en URL | `inventory-client.tsx`, `src/lib/inventario-columnas.ts`/filtros | filtra junto con búsqueda y stock; conteos coinciden con la lista |
| T2.5 | Controles de estructura ocultos a `member` | pestaña | un `member` ve la lista sin menú `⋯` ni «Nueva» (ni selector de ícono) |
| T2.6 | Selector de ícono en el diálogo de crear/editar categoría: rejilla agrupada por rubro, accesible (`role="radiogroup"`, cada ícono un `radio` con nombre en español, foco visible, flechas para moverse, Espacio/Enter para elegir), opción «Sin ícono», vista previa sobre el mosaico | `src/components/inventory/selector-icono.tsx`, `categorias.tsx` | se elige, cambia y quita solo con teclado; el lector de pantalla anuncia el nombre; persiste tras recargar |
| T2.7 | La pestaña Categorías muestra el ícono de cada fila (o el hueco neutro si no tiene) | `src/components/inventory/categorias.tsx` | recorrido claro/oscuro/375 px; ícono legible |
| T2.8 | `MiniaturaArticulo` recibe `icono` (clave de la categoría) y aplica la cadena foto → ícono → monograma; los cuatro llamadores (tabla, lista, tarjetas, `SelectorArticulo`) le pasan `category.icon` | `src/components/inventory/*` (donde viva `MiniaturaArticulo`), `src/lib/monograma.ts` (sin cambiar), `src/components/inbox/selector-articulo.tsx` | sin foto y con ícono se ve el ícono a 32/40/48 px; sin ícono, el monograma; clave desconocida → monograma sin error; contraste del ícono cubierto por la prueba de temas |

## F3 — Foto

| # | Tarea | Archivos probables | Hecho cuando |
|---|---|---|---|
| T3.1 | Puro: `sniffImagen`, `dimensionesDeImagen`, `limpiarMetadatos` (JPEG/PNG/WebP) con fixtures reales (una con GPS EXIF) | `src/lib/inventario-imagen.ts`, `tests/unit/inventario-imagen.test.ts` | la salida no contiene `Exif`/`GPS`; imagen sigue decodificable; HTML con MIME falso → `unsupported` |
| T3.2 | Servicio `guardarImagen`/`quitarImagen`: asset `kind='image'`, `fetch_status='available'`, `guardarMedia`, transacción, borrado del viejo tras commit | `src/server/orders/imagen.ts` | reemplazar deja un solo asset; quitar deja `NULL`; falla del bucket cae a disco |
| T3.3 | Ruta `PUT/DELETE /api/inventory/[id]/image` con tope 1 MB, 2 048 px, límite de tasa, bandera | `src/app/api/inventory/[id]/image/route.ts` | códigos 404/413/422/429 probados; 404 cross-org |
| T3.4 | Reducción en el navegador (canvas, WebP→JPEG) + componente de subida | `src/lib/inventario-imagen.ts` (cliente), `src/components/inventory/foto-articulo.tsx` | foto de teléfono de 4 MB sube y queda ≤ 150 KB; EXIF ausente (verificado con `exiftool` o inspección de bytes) |
| T3.5 | `MiniaturaArticulo` (ya con la cadena de T2.8) usa `imageUrl` con `loading="lazy"`, `decoding="async"` y, en `onError`, cae un paso (ícono de la categoría o monograma); tabla/lista/tarjetas/`SelectorArticulo` | `src/components/inventory/*`, `src/components/inbox/selector-articulo.tsx`, `contact-panel.tsx` | visible en las cuatro superficies; foto 404 → ícono de la categoría o, sin él, monograma; «Agregar foto» solo con permiso |
| T3.6 | Guarda en `eliminar.ts`: no borrar un asset referenciado por `inventory_item.image_asset_id`; borrar la foto al eliminar un artículo sin historial | `src/server/inbox/eliminar.ts`, `src/server/orders/service.ts` | prueba: eliminar una conversación nunca borra una foto de artículo |

## F3b — Apariencia del artículo y cajón con pestañas

| # | Tarea | Archivos | Hecho cuando |
|---|---|---|---|
| T3b.1 | Spec/contratos alineados (códigos `imagen_*`, respuesta `{ item: … }` de la foto, línea de importar CSV) | `specs/081-catalogo-visual/*` | los contratos coinciden con `src/app/api/inventory/[id]/image/route.ts` |
| T3b.2 | Columnas `icon`, `image_fit`, `image_bg` (migración aditiva `0037`) | `src/lib/db/schema.ts`, `drizzle/0037_*.sql` | el SQL solo tiene `ADD COLUMN`; los artículos existentes quedan `cover` + `auto` |
| T3b.3 | Listas cerradas y validación compartidas | `src/lib/inventario-apariencia.ts` | `aparienciaInvalida` devuelve `icono_invalido` / `ajuste_invalido` / `fondo_invalido` |
| T3b.4 | Servicio, `POST/PATCH /api/inventory` y DTO | `src/server/orders/{service,articulo-patch}.ts`, `src/app/api/inventory/{route.ts,[id]/route.ts}` | 422 tipados; `icon:null` quita; omitir conserva; cualquier miembro puede |
| T3b.5 | Cadena y miniatura con ajuste y fondo | `src/lib/vista-previa-articulo.ts`, `miniatura-articulo.tsx`, `selector-articulo.tsx`, `contact-panel.tsx` | tarjetas, tabla, lista, selector del pedido y cajón respetan `contain` y el fondo |
| T3b.6 | Selector de ícono reutilizado (parametrizado) y controles de ajuste/fondo con vista previa en vivo | `selector-icono.tsx`, `apariencia-articulo.tsx`, `ui/grupo-opciones.tsx`, `foto-articulo.tsx` | no hay segundo selector; «Usar el de la categoría» lo quita |
| T3b.7 | Cajón en pestañas Resumen / Editar / Historial, sin lápiz | `cajon-articulo.tsx`, `ui/pestanas.tsx`, `editar-articulo-inline.tsx`, `ajuste-existencia.tsx`, `inventory-client.tsx` | `tablist/tab/tabpanel`, flechas, sin saltos, 375 px; permisos intactos |
| T3b.8 | Pruebas | `tests/unit/inventario-apariencia.test.ts`, suite `apariencia` de `scripts/test-pedidos-postgres.mjs` | defaults, valores válidos/ inválidos y aislamiento por organización en verde |
| T3b.9 | Recorrido en navegador (claro/oscuro, 375 px, teclado) | — | pendiente de quien valida la UI |

| T3b.10 | Rediseño H9b: Resumen solo lectura; Editar con vista previa fija, secciones Datos/Imagen y un pie «Guardar/Descartar»; selector de íconos que se cierra al elegir | `cajon-articulo.tsx`, `editar-articulo-inline.tsx`, `apariencia-articulo.tsx` (`ControlesImagen`), `selector-icono.tsx` (`onElegir`), `foto-articulo.tsx` (`conVista`), `src/lib/inventario-edicion.ts`, `tests/unit/inventario-edicion.test.ts` | un solo PATCH combinado; dato inválido no guarda nada; recorrido en navegador pendiente |

## F3c — Nombre y SKU editables, color libre y salida segura

| # | Tarea | Archivos | Hecho cuando |
|---|---|---|---|
| T3c.1 | Análisis de impacto del renombrado + spec/contrato | `specs/081-catalogo-visual/*` | hallazgos en `plan.md` |
| T3c.2 | `name`/`sku` en el PATCH; 409 `sku_duplicado` (pre-chequeo `claveSku` + índice único), aislado por organización | `articulo-patch.ts`, `service.ts`, `src/app/api/inventory/[id]/route.ts` | suite Postgres `renombrar` en verde |
| T3c.3 | Color libre `#rrggbb` y texto legible ≥ 4.5:1 | `inventario-apariencia.ts`, `color-fondo.ts`, `globals.css`, `miniatura-articulo.tsx` | `tests/unit/color-fondo.test.ts` |
| T3c.4 | Editar: nombre/SKU, secciones con divisor, vista previa grande + vista ampliada, ícono antes que foto, ajuste compacto, carga de foto visible, un guardado que cierra | `editar-articulo-inline.tsx`, `apariencia-articulo.tsx`, `foto-articulo.tsx`, `vista-ampliada.tsx`, `cajon-articulo.tsx`, `inventory-client.tsx` | recorrido en navegador pendiente |
| T3c.5 | «Hay cambios sin guardar» (alertdialog) al cerrar / otro artículo / otra pestaña | `ui/dialogo-modal.tsx`, `confirmar-descartar-dialog.tsx`, `inventory-client.tsx` | recorrido en navegador pendiente |
| T3c.6 | La reducción conserva la transparencia | `inventario-imagen-cliente.ts` | pendiente de probar con un PNG transparente en navegador |
| T3c.7 | Ajustes de maquetación de «Editar»: vista previa y pie `sticky` pegados a los bordes (el cajón ofrece `sinRellenoVertical`), vista previa 112 px sin borde interno, ícono como opción de la fila de foto (solo sin foto), ajuste en píldora, pie compacto con `safe-area`, y la confirmación pendiente se desmonta al cerrar o cambiar de artículo | `cajon-detalle.tsx`, `cajon-articulo.tsx`, `editar-articulo-inline.tsx`, `apariencia-articulo.tsx`, `foto-articulo.tsx`, `miniatura-articulo.tsx` (`xl`), `ui/pestanas.tsx`, `inventory-client.tsx` | recorrido en navegador pendiente |

## F4 — CSV, seeds, docs y e2e

| # | Tarea | Archivos probables | Hecho cuando |
|---|---|---|---|
| T4.1 | CSV: columna `categoria` al exportar; importar por nombre con preview «categorías nuevas»; respaldo la incluye | `src/lib/inventario-csv.ts`, `src/app/api/inventory/{export.csv,import/*}`, `importar-inventario-dialog.tsx` | ida y vuelta conserva categorías; CSV viejo sin la columna sigue importando |
| T4.2 | Seeds: categorías **con ícono de la lista curada** para ferretería; para la agencia, las categorías con ícono sobre el catálogo de servicios USD que otro cambio (independiente, previo a la 081) ya habrá sembrado | `src/server/seed/demo.ts` | `pnpm seed --cliente ferreteria --reset` y `agencia --reset` dos veces seguidas dejan el mismo estado; toda clave de ícono sembrada está en `CLAVES_ICONO` (prueba) |
| T4.3 | `resetDomain`: borrar artículos → categorías y archivos de fotos | `src/server/seed/demo.ts` | tras `--reset` no quedan filas ni archivos |
| T4.4 | E2E D10–D12 | `tests/e2e/us-pedidos.md`, `scripts/e2e-pedidos.mjs` | `pnpm e2e pedidos` verde |
| T4.5 | Docs: diseño inventario/pedidos, `AGENTS.md` (mapa), `specs/README.md`, `CHANGELOG.md` | los listados | revisión de que no cita rutas inexistentes |
| T4.6 | Gates completos y prueba en vivo (constitución IX): subir una foto real desde el navegador, ver las tres vistas y el selector | — | `pnpm typecheck && pnpm lint && pnpm test && pnpm build` verde + recorrido anotado |
