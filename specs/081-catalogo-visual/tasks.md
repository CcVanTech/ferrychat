# Tareas — Spec 081 Catálogo visual

Ninguna está hecha (spec solo documental). «Hecho» = el criterio de la última
columna se cumple y `pnpm typecheck && pnpm lint && pnpm test` pasa.

## F1 — Datos, migración y API de categorías

| # | Tarea | Archivos probables | Hecho cuando |
|---|---|---|---|
| T1.1 | Prefijo `inventoryCategory: "icat"` | `src/lib/db/ids.ts` | `newId("inventoryCategory")` empieza con `icat_` |
| T1.2 | Tabla `inventory_category` + columnas `category_id`, `image_asset_id` + índices | `src/lib/db/schema.ts` | typecheck verde; `pnpm db:generate` produce un solo `0036_*.sql` |
| T1.3 | Revisar el SQL: solo `CREATE TABLE`, `ADD COLUMN` NULL, índices, FKs; sin `DROP` | `drizzle/0036_*.sql`, `drizzle/meta/*` | `pnpm db:migrate` sobre una base con datos de 080 no pierde filas |
| T1.4 | Prueba Postgres: borrar una organización en cascada con categorías y artículos asignados NO falla; borrar categoría con artículos sin reasignar falla (23503) | `scripts/test-pedidos-postgres.mjs` (suite nueva `categorias`) | `pnpm test:pedidos:postgres --suite=categorias` verde |
| T1.5 | Pura: `normalizarNombreCategoria`, validación de nombre | `src/lib/inventario-categorias.ts`, `tests/unit/inventario-categorias.test.ts` | «Eléctrico»/«electrico »/«ELÉCTRICO» dan la misma llave |
| T1.6 | Servicio: listar con conteos, crear, renombrar, activar, ordenar, eliminar con `moveTo` (transacción, `FOR UPDATE`) | `src/server/orders/categorias.ts` | prueba Postgres: reasignar+borrar atómico; carrera con asignación → 409 |
| T1.7 | Rutas con Zod `.strict()`, `canConfigure`, bandera | `src/app/api/inventory/categories/**` | 403 a `member` en POST/PATCH/PUT/DELETE; 404 con `PEDIDOS` apagada; 404 cross-org |
| T1.8 | `POST/PATCH /api/inventory` aceptan `categoryId`; `GET` devuelve `categoryId`, `category`, `imageAssetId`, `imageUrl` | `src/app/api/inventory/route.ts`, `[id]/route.ts`, `src/server/orders/articulo-patch.ts`, `service.ts` | `categoria_invalida`/`categoria_inactiva` probados; el listado sigue devolviendo `items` y sus campos viejos |
| T1.9 | Guarda de aislamiento por unidad | `tests/unit/inventario-categorias-scoping.test.ts` (patrón de las que escanean `src/`) | falla si una consulta de categorías no usa `scoped()` |

## F2 — Pestaña «Categorías» y filtro

(Se integra tras la fase A del otro agente en `src/components/inventory/**`.)

| # | Tarea | Archivos probables | Hecho cuando |
|---|---|---|---|
| T2.1 | Pestaña `?vista=categorias`: lista ordenable (arrastrar + botones subir/bajar accesibles), conteos, estados vacío/carga/error | `src/components/inventory/categorias.tsx`, `inventory-client.tsx` | recorrido manual claro/oscuro/375 px; orden persiste tras recargar |
| T2.2 | Crear/renombrar/desactivar con mensajes de 409; eliminar con diálogo de destino | mismo + `confirmar-eliminar-dialog.tsx` | eliminar con N>0 sin destino es imposible desde la UI y 409 en la API |
| T2.3 | Selector de categoría en alta y cajón | `crear-articulo-dialog.tsx`, `editar-articulo-inline.tsx` | asignar, cambiar y quitar persiste; inactiva solo si ya estaba |
| T2.4 | Sección «Categoría» del panel de filtros con conteos y «Sin categoría»; estado en URL | `inventory-client.tsx`, `src/lib/inventario-columnas.ts`/filtros | filtra junto con búsqueda y stock; conteos coinciden con la lista |
| T2.5 | Controles de estructura ocultos a `member` | pestaña | un `member` ve la lista sin menú `⋯` ni «Nueva» |

## F3 — Foto

| # | Tarea | Archivos probables | Hecho cuando |
|---|---|---|---|
| T3.1 | Puro: `sniffImagen`, `dimensionesDeImagen`, `limpiarMetadatos` (JPEG/PNG/WebP) con fixtures reales (una con GPS EXIF) | `src/lib/inventario-imagen.ts`, `tests/unit/inventario-imagen.test.ts` | la salida no contiene `Exif`/`GPS`; imagen sigue decodificable; HTML con MIME falso → `unsupported` |
| T3.2 | Servicio `guardarImagen`/`quitarImagen`: asset `kind='image'`, `fetch_status='available'`, `guardarMedia`, transacción, borrado del viejo tras commit | `src/server/orders/imagen.ts` | reemplazar deja un solo asset; quitar deja `NULL`; falla del bucket cae a disco |
| T3.3 | Ruta `PUT/DELETE /api/inventory/[id]/image` con tope 1 MB, 2 048 px, límite de tasa, bandera | `src/app/api/inventory/[id]/image/route.ts` | códigos 404/413/422/429 probados; 404 cross-org |
| T3.4 | Reducción en el navegador (canvas, WebP→JPEG) + componente de subida | `src/lib/inventario-imagen.ts` (cliente), `src/components/inventory/foto-articulo.tsx` | foto de teléfono de 4 MB sube y queda ≤ 150 KB; EXIF ausente (verificado con `exiftool` o inspección de bytes) |
| T3.5 | `MiniaturaArticulo` usa `imageUrl` con `loading="lazy"`, `decoding="async"` y respaldo a monograma en `onError`; tabla/lista/tarjetas/`SelectorArticulo` | `src/components/inventory/*`, `src/components/inbox/selector-articulo.tsx`, `contact-panel.tsx` | visible en las cuatro superficies; foto 404 → monograma; «Agregar foto» solo con permiso |
| T3.6 | Guarda en `eliminar.ts`: no borrar un asset referenciado por `inventory_item.image_asset_id`; borrar la foto al eliminar un artículo sin historial | `src/server/inbox/eliminar.ts`, `src/server/orders/service.ts` | prueba: eliminar una conversación nunca borra una foto de artículo |

## F4 — CSV, seeds, docs y e2e

| # | Tarea | Archivos probables | Hecho cuando |
|---|---|---|---|
| T4.1 | CSV: columna `categoria` al exportar; importar por nombre con preview «categorías nuevas»; respaldo la incluye | `src/lib/inventario-csv.ts`, `src/app/api/inventory/{export.csv,import/*}`, `importar-inventario-dialog.tsx` | ida y vuelta conserva categorías; CSV viejo sin la columna sigue importando |
| T4.2 | Seeds: categorías de ferretería; catálogo de servicios USD con categorías para la agencia | `src/server/seed/demo.ts` | `pnpm seed --cliente ferreteria --reset` y `agencia --reset` dos veces seguidas dejan el mismo estado |
| T4.3 | `resetDomain`: borrar artículos → categorías y archivos de fotos | `src/server/seed/demo.ts` | tras `--reset` no quedan filas ni archivos |
| T4.4 | E2E D10–D12 | `tests/e2e/us-pedidos.md`, `scripts/e2e-pedidos.mjs` | `pnpm e2e pedidos` verde |
| T4.5 | Docs: diseño inventario/pedidos, `AGENTS.md` (mapa), `specs/README.md`, `CHANGELOG.md` | los listados | revisión de que no cita rutas inexistentes |
| T4.6 | Gates completos y prueba en vivo (constitución IX): subir una foto real desde el navegador, ver las tres vistas y el selector | — | `pnpm typecheck && pnpm lint && pnpm test && pnpm build` verde + recorrido anotado |
