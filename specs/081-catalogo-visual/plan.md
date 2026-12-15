# Plan — Spec 081 Catálogo visual

## Cumplimiento de la constitución y de AGENTS.md

| Regla | Cómo se cumple |
|---|---|
| `organization_id` + `scoped()` | `inventory_category` lo lleva; todo servicio nuevo usa `scoped()`; asset/categoría/artículo ajenos → 404 |
| Migración aditiva | una migración, columnas NULL, sin backfill, instalaciones viejas actualizan solas |
| Zod en todo input | `.strict()` en todos los cuerpos; la foto se valida por bytes |
| `route.ts` solo handlers | lógica en `src/server/orders/{categorias,imagen}.ts` y `src/lib/inventario-*.ts` |
| Una puerta por invariante | los bytes de imagen entran solo por `saveMediaFile`/`guardarMedia` (no escribir en `MEDIA_DIR` directo); `inventory_item.image_asset_id` solo lo escribe `src/server/orders/imagen.ts`; `category_id` solo `service.ts`/`categorias.ts` |
| Soberanía (II) | sin dependencias nuevas; el bucket sigue siendo conector opcional |
| Módulo opcional tras bandera | todo bajo `PEDIDOS=on` (`pedidosEnabled()`), 404 si está apagada; la migración se aplica igual |
| UI con tokens, español, sin «producto» | miniaturas y selector con tokens de `globals.css`; textos «artículo» |
| Sin secretos nuevos | nada que cifrar |

## Dónde viven las fotos (decisión arquitectónica → ADR propuesto)

`docs/adr/0003-fotos-de-articulo-en-media-asset.md` (**Propuesto**): las fotos
viven en el almacén de medios existente (disco `MEDIA_DIR` o bucket, adaptador
037) y su fila es un `media_asset` `kind='image'` referenciado por
`inventory_item.image_asset_id`. Es difícil de revertir porque fija formato de
llave, ruta de servicio y ciclo de vida del archivo.

## Estrategia de imagen: recomendación

| Opción | Pros | Contras |
|---|---|---|
| (a) Reducir en el navegador (canvas) | sin dependencias; ahorra ancho de banda móvil; quita EXIF por construcción; arregla la orientación | confía en el cliente: un cliente de API puede saltárselo |
| (b) Validar en el servidor (magic bytes, topes) | defensa real, barata, sin dependencias | no redimensiona |
| (c) Servir con caché y cabeceras seguras | ya existe en `/api/media` | — |
| `sharp` en el servidor | redimensiona y quita EXIF siempre | binario nativo, imagen Docker y CI más pesados, una dependencia fuera del núcleo (II) |

**Recomendado: (a) + (b) + (c)**, más limpieza de metadatos sin recodificar en
el servidor para no depender del cliente. Es lo mínimo que es correcto en
producción sin dependencia nueva: los topes del servidor (1 MB, 2 048 px) acotan
el abuso aunque el cliente no reduzca. Un solo tamaño de 640 px (tarjetas a 2×
en pantallas de ~300 px); la miniatura de 160 px queda como plan B aditivo.

## Cadena de vista previa: foto → ícono de categoría → monograma

Decisión 6 de `spec.md`. `MiniaturaArticulo` es el único lugar que la aplica
(T2.8); recibe `imageUrl` y la clave `icono` de la categoría. Los íconos viven en
`src/lib/inventario-iconos.ts` (lista cerrada de 36, clave propia → componente
de `lucide-react`, ya dependencia del repo: sin dependencia nueva). `icon` es
una columna NULL de `inventory_category` en la misma `0036`, validada con Zod
(`z.enum`) y no con `CHECK`, para que ampliar la lista no exija migración. El
ADR 0003 no cambia: la cadena no altera dónde viven las fotos ni su ciclo de vida.

## Efectos colaterales y decisiones

| Área | Decisión |
|---|---|
| CSV exportar (`src/lib/inventario-csv.ts`, `CABECERA_CATALOGO`) | columna `categoria` **al final** (los lectores que cuentan columnas por nombre no se rompen); la foto no viaja |
| CSV importar (preview/apply, `src/app/api/inventory/import/*`) | `categoria` por nombre normalizado; inexistente → se crea (preview: «n categorías nuevas»; P3); vacía = sin cambio en SKU existente; respaldo la incluye; el CSV viejo sin la columna sigue válido |
| `src/lib/inventario*.ts` | otro agente edita `inventario-*.ts` hoy: esta spec **no** los toca; las funciones puras nuevas van en `src/lib/inventario-categorias.ts` e `inventario-imagen.ts` (archivos nuevos), y la integración en `inventario-csv.ts` queda para F4 cuando el otro agente haya terminado |
| Seeds | `pnpm seed:ferreteria` / `:agencia` son `pnpm seed --cliente … --reset`. Ferretería: Herramientas (taladro), Construcción (cemento, mortero, alambre, clavo), Pintura y acabados (barniz, pintura, impermeabilizante, lija), Eléctrico (cable, contacto). Agencia: al escribir esta spec NO traía inventario (`inventario:` solo en la ferretería, `demo.ts:415`), pero otro cambio independiente le añadirá su catálogo de servicios en USD (Paquetes, Hoteles, Vuelos, Tours y excursiones, Asistencia; unidades «persona», «noche», «servicio») **antes** de implementar la 081; la 081 solo le añade categorías e íconos (si ese cambio no hubiera aterrizado, T4.2 lo incluye). Íconos de la lista curada (p. ej. `hammer`, `brick-wall`, `paint-bucket`, `plug-zap`; `luggage`, `bed-double`, `plane`, `mountain`, `shield-check`). Categorías con `onConflictDoNothing` por `name_key` → idempotente. Sin fotos binarias: se ven íconos de categoría |
| `pnpm db:reset` / `resetDomain` | borra artículos → categorías (FK) y los archivos de fotos de artículos |
| API pública v1 / MCP / `/api/bot/*` | **No exponen inventario** (búsqueda en `src/server/api-v1`, `src/server/mcp`, `docs/openapi.json`, `src/server/bot`: sin coincidencias). Sin contrato que versionar; si 069 incorporara inventario, `categoria` e `imageUrl` entran como llaves nuevas |
| Bandera | `PEDIDOS=on` (`src/server/orders/flag.ts`); `GET /api/media/[assetId]` no está tras bandera y no hace falta |
| Navegación | sin entrada nueva en `src/lib/nav.ts` (`/inventory`, línea 72): «Categorías» es pestaña (`?vista=categorias`) |
| Docs | `docs/design/inventario.md` (nuevas secciones), `docs/design/pedidos.md` (selector), `AGENTS.md` (mapa: fila `orders/` + `lib/inventario-*`; no inventar secciones), `specs/README.md` (fila 081), `CHANGELOG.md` si hay release |
| E2E | `tests/e2e/us-pedidos.md` + `scripts/e2e-pedidos.mjs`: D10 categorías (crear/duplicado/reordenar/borrar con reasignación/permiso 403 de member), D11 foto (subir PNG real, rechazar HTML con MIME falso, rechazar 2 MB, reemplazar y quitar, 404 cross-org), D12 CSV con categoría nueva |

## Permisos

Ver `spec.md`. Implementación: `canConfigure(session.role)` (`src/lib/auth/roles.ts`)
en las rutas de estructura de categorías; las de foto y asignación solo exigen
sesión (mismo nivel que `PATCH /api/inventory/[id]`). La UI oculta los controles
de estructura a `member` (sin ellos el servidor igual responde 403: la UI no es
la barrera). Elegir el ícono es parte de la estructura (`canConfigure`).

Fuera de la 081 y dado por supuesto: desactivar, reactivar y eliminar artículos
(individual y en lote) exigen `canConfigure` (cambio en curso); editar precio,
IVA, mínimo, ajustar existencia y crear siguen abiertos a cualquier miembro. La
importación CSV (vista previa y aplicar) es solo de `canConfigure` (owner/admin),
decisión del dueño ya implementada fuera de la 081; ver `spec.md`.

## Interfaz (referencia; la construye otra fase)

Pestaña **Categorías** (`?vista=categorias`, junto a Artículos y Movimientos; el
encabezado conserva solo las acciones que aplican):

```
Inventario   [Artículos] [Movimientos] [Categorías]
┌──────────────────────────────────────────────────────┐
│ Categorías                       [+ Nueva categoría] │
│ ⠿  🔨 Herramientas         1 artículo     ⋯          │
│ ⠿  🧱 Construcción         4 artículos    ⋯          │
│ ⠿  🪣 Pintura y acabados   4 artículos    ⋯          │
│ ⠿  ▫ Eléctrico (inactiva)  2 artículos    ⋯          │   ▫ = sin ícono
│ ─  Sin categoría           0 artículos   (fija)      │
└──────────────────────────────────────────────────────┘
⋯ = Renombrar · Desactivar/Activar · Eliminar…
Eliminar «Construcción»: «Tiene 4 artículos. ¿A dónde van?»
   (•) Sin categoría  ( ) Herramientas ▾   [Cancelar] [Eliminar]
```

(Los emojis del dibujo representan íconos `lucide`; no se usan emojis en la UI.)
Crear/editar categoría: nombre + rejilla de íconos agrupada por rubro
(Ferretería · Comercio · Servicios y viajes · Neutros) con «Sin ícono» como
primera opción; `radiogroup` navegable con flechas.

Al terminar F2 se ve: la pestaña Categorías con su ícono por fila y el filtro;
los artículos sin foto muestran el ícono de su categoría (o monograma si no tiene)
en tabla, lista, tarjetas y buscador del pedido. F3 añade la foto encima de esa cadena.

Selector de foto (cajón y alta):

```
┌────────┐  Foto del artículo
│  foto  │  [Cambiar foto]  [Quitar]
│ 640 px │  JPG, PNG o WebP · se reduce sola
└────────┘  (sin foto: ícono de la categoría o monograma + [Agregar foto])
```
Estados: subiendo (barra), error con el mensaje del código, foto rota →
monograma. Teclado: botón nativo `<input type=file accept="image/jpeg,image/png,image/webp">`;
alt vacío si es decorativa en tabla (el nombre ya está en la fila), nombre en
tarjetas.

## F3b — Apariencia del artículo y cajón con pestañas

Feedback del dueño tras F3, con cambio de modelo de datos (por eso va primero en la
spec). Decisiones: ver `spec.md` («Decisión 7» e H9).

- **Datos**: migración aditiva `0037` con tres columnas en `inventory_item`: `icon` text
  NULL, `image_fit` text NOT NULL default `'cover'`, `image_bg` text NOT NULL default
  `'auto'`. Sin `CHECK` (igual que `inventory_category.icon`): las listas cerradas viven
  en `src/lib/inventario-apariencia.ts` (`AJUSTES_IMAGEN`, `FONDOS_ARTICULO`) y
  `inventario-iconos.ts`, se comparten entre servidor y cliente y se validan en el
  servicio con zod (`aparienciaInvalida`). Los artículos existentes quedan en
  `cover` + `auto` sin backfill: no cambian de aspecto.
- **Fondo = tokens**: `auto` más las seis paletas del monograma (`neutral`, `brand`,
  `info`, `success`, `warning`, `danger`, pares tint/text con contraste medido en claro y
  oscuro por `tests/unit/contraste-temas.test.ts`). `auto` conserva el comportamiento
  previo: color estable del nombre en ícono/monograma y neutro tras la foto.
- **Cadena de vista previa** (`vistaPrevia`, único lugar): foto → ícono del artículo →
  ícono de la categoría → monograma. Un ícono propio desconocido salta al siguiente paso.
- **Una sola miniatura**: `MiniaturaArticulo` recibe `apariencia` (el artículo entero
  sirve) y aplica ajuste y fondo en tarjetas, tabla, lista, selector del pedido y cajón.
- **Selector de ícono único**: `SelectorIcono` se parametriza (`textoSin`,
  `descripcionSin`, `ariaLabel`, `paleta`); en el artículo la opción nula es «Usar el de
  la categoría». No hay segundo selector.
- **Cajón con pestañas** (`src/components/inventory/cajon-articulo.tsx`, `ui/pestanas.tsx`):
  el encabezado conserva nombre y estado y pierde el lápiz. «Resumen» (foto, apariencia
  con vista previa en vivo, datos, ajuste rápido de existencia), «Editar» (formulario
  actual) y «Historial» (trazabilidad). `tablist/tab/tabpanel`, flechas/Inicio/Fin,
  tabulación móvil, pestañas de igual ancho sin cambio de grosor al activarse (sin saltos
  de layout), 375 px. Un panel visitado sigue montado (oculto) para no perder lo escrito;
  «Historial» se monta al abrirlo. El «⋯» de la fila abre «Editar» o lleva al ajuste de
  existencia en «Resumen».
- **Rediseño del cajón (H9b)**: «Resumen» queda solo de lectura + ajuste de existencia;
  toda edición va a «Editar» (`EditarArticulo` + `ControlesImagen`, un único estado en
  `src/lib/inventario-edicion.ts`: `estadoInicial`, `hayCambios`, `cuerpoDeCambios`). Datos y
  apariencia se guardan con un solo PATCH; la foto se aplica al elegirla. El estado base se
  recalcula del artículo en cada render, así que tras guardar el formulario queda limpio sin
  remontarlo. Vista previa y pie son `sticky` dentro del cuerpo con scroll del cajón.
- **Permisos**: apariencia y foto, cualquier miembro (mismo nivel que editar precio);
  desactivar y eliminar siguen siendo owner/admin y viven en el menú de la fila, no en el
  cajón. `rechazoDePatch` solo exige administrador por `active`.
- **Alta**: la API acepta los tres campos; la UI del diálogo de alta NO los ofrece (queda
  solo en el cajón) para no cargarlo: se crea el artículo y se ajusta su apariencia desde
  «Resumen».

## F3c — Nombre y SKU editables, color libre y salida segura

### Impacto de renombrar SKU y nombre (análisis previo a implementar)

| Dónde | Hallazgo | Consecuencia |
|---|---|---|
| `customer_order_line` | Guarda copia (`sku`, `name`, `unit`, precio, IVA). Se copia al crear el borrador y se **vuelve a copiar al confirmar** (`confirmOrder`). | Confirmados / preparando / entregados conservan lo de entonces; un borrador toma el nombre vigente al confirmar. Sin riesgo. |
| `inventory_movement` | **No** guarda copia: el libro y su CSV leen `inventory_item.name/sku` en vivo (`movimientos.ts`). Se liga por `inventory_item_id`. | El historial no se pierde ni se rompe, pero **se muestra con el nombre/SKU vigentes**, no con los de la fecha del movimiento. Proteger de verdad exigiría columnas de copia en el movimiento (migración): fuera de esta subfase; se dice al dueño. |
| Importación CSV | La llave es el SKU comparado con `claveSku` (minúsculas y espacios colapsados), no el id. | Renombrar un SKU y reimportar un CSV viejo **crea un duplicado** (SKU anterior = artículo nuevo). Mitigación: el aviso bajo el campo SKU y el preview de la importación ya anuncia «crear»; no hay tabla de alias. Por eso la unicidad al renombrar usa la misma `claveSku` (`abc` y `ABC` chocan, como en el CSV). |
| API v1, MCP, `/api/bot/*` | No exponen inventario (búsqueda sin coincidencias). | Sin contrato que versionar. |
| Seed demo | `onConflictDoNothing` por SKU. | Un `seed` tras renombrar un artículo de la demo lo duplicaría; es solo demo. |
| Permisos | Importar es owner/admin porque cambia el catálogo en masa; renombrar UN artículo es del mismo nivel que editar su precio. | Cualquier miembro (si el dueño prefiere owner/admin es un cambio de una línea en la ruta). |

- **Contrato**: `PATCH /api/inventory/[id]` acepta `name` y `sku`; choque → 409
  `sku_duplicado`. Pre-chequeo `claveSku` dentro de una transacción y, como defensa final,
  el índice único `(organization_id, sku)` (23505 → el mismo 409). Sin migración.
- **Color libre**: `image_bg` ya es texto. Valores válidos: `auto` | 6 tokens |
  `^#[0-9a-f]{6}$`, validados en servidor (`aparienciaInvalida`) y cliente (`normalizarHex`).
  Texto sobre color libre: función pura `tonoSobreColor` (`src/lib/color-fondo.ts`) con los
  tokens `--on-color-claro/-oscuro` (blanco y negro puros: el peor caso, un gris medio, da
  4.58:1; dos tonos suaves no llegarían a 4.5).
- **Salida segura**: `DialogoModal` genérico (foco atrapado y devuelto, Esc, `role`
  `dialog`/`alertdialog`) para la confirmación y la vista ampliada; el cliente de inventario
  intercepta cerrar/abrir otro/cambiar de pestaña con una acción pendiente. No se intercepta
  el botón «atrás» del navegador.
- **Foto**: `reducirImagen` ya no rellena de blanco; fases `reduciendo`/`subiendo`.

## Orden de entrega

F1 datos + migración + API de categorías → F2 pestaña y filtro → F3 foto → F3b
apariencia del artículo y cajón con pestañas → F3c nombre/SKU, color libre y salida segura → F4 CSV, seeds, docs y e2e. Cada fase deja `pnpm typecheck && pnpm lint && pnpm test`
en verde, y el ciclo de F3 exige la prueba en vivo (constitución IX).

## Riesgos específicos del plan

- F3b renombra la migración prevista: la `0037` (la `0036` ya es F1). Es aditiva y viaja con
  el cambio; no se aplica a mano.
- Conflicto con el agente de UI que edita `src/components/inventory/**`: F2 y F3
  se integran después de que cierre su fase A; F1 y las piezas puras no chocan.
- `GET /api/inventory` no pagina hoy (devuelve todo): al sumar `LEFT JOIN` el
  costo es mínimo; si se pagina en el futuro, los conteos de categoría salen del
  endpoint de categorías, no del listado.
- `eliminar.ts` y `resetDomain` hay que tocarlos (guarda de referencias y
  limpieza de archivos): pequeñas, pero es donde se pierde un archivo ajeno si
  se hace mal; prueba dedicada.
