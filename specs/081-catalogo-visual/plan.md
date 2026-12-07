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

`docs/adr/0001-fotos-de-articulo-en-media-asset.md` (**Propuesto**): las fotos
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

## Efectos colaterales y decisiones

| Área | Decisión |
|---|---|
| CSV exportar (`src/lib/inventario-csv.ts`, `CABECERA_CATALOGO`) | columna `categoria` **al final** (los lectores que cuentan columnas por nombre no se rompen); la foto no viaja |
| CSV importar (preview/apply, `src/app/api/inventory/import/*`) | `categoria` por nombre normalizado; inexistente → se crea (preview: «n categorías nuevas»; P3); vacía = sin cambio en SKU existente; respaldo la incluye; el CSV viejo sin la columna sigue válido |
| `src/lib/inventario*.ts` | otro agente edita `inventario-*.ts` hoy: esta spec **no** los toca; las funciones puras nuevas van en `src/lib/inventario-categorias.ts` e `inventario-imagen.ts` (archivos nuevos), y la integración en `inventario-csv.ts` queda para F4 cuando el otro agente haya terminado |
| Seeds | `pnpm seed:ferreteria` / `:agencia` son `pnpm seed --cliente … --reset`. Ferretería: Herramientas (taladro), Construcción (cemento, mortero, alambre, clavo), Pintura y acabados (barniz, pintura, impermeabilizante, lija), Eléctrico (cable, contacto). Agencia: hoy NO trae inventario (`inventario:` solo en la ferretería, `demo.ts:415`): se añade un catálogo de servicios en USD (Paquetes, Hoteles, Vuelos, Tours y excursiones, Asistencia) con unidades «persona», «noche», «servicio». Categorías con `onConflictDoNothing` por `name_key` → idempotente. Sin fotos binarias |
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
la barrera).

## Interfaz (referencia; la construye otra fase)

Pestaña **Categorías** (`?vista=categorias`, junto a Artículos y Movimientos; el
encabezado conserva solo las acciones que aplican):

```
Inventario   [Artículos] [Movimientos] [Categorías]
┌──────────────────────────────────────────────────────┐
│ Categorías                       [+ Nueva categoría] │
│ ⠿  Herramientas            1 artículo     ⋯          │
│ ⠿  Construcción            4 artículos    ⋯          │
│ ⠿  Pintura y acabados      4 artículos    ⋯          │
│ ⠿  Eléctrico (inactiva)    2 artículos    ⋯          │
│ ─  Sin categoría           0 artículos   (fija)      │
└──────────────────────────────────────────────────────┘
⋯ = Renombrar · Desactivar/Activar · Eliminar…
Eliminar «Construcción»: «Tiene 4 artículos. ¿A dónde van?»
   (•) Sin categoría  ( ) Herramientas ▾   [Cancelar] [Eliminar]
```

Selector de foto (cajón y alta):

```
┌────────┐  Foto del artículo
│  foto  │  [Cambiar foto]  [Quitar]
│ 640 px │  JPG, PNG o WebP · se reduce sola
└────────┘  (sin foto: monograma + [Agregar foto])
```
Estados: subiendo (barra), error con el mensaje del código, foto rota →
monograma. Teclado: botón nativo `<input type=file accept="image/jpeg,image/png,image/webp">`;
alt vacío si es decorativa en tabla (el nombre ya está en la fila), nombre en
tarjetas.

## Orden de entrega

F1 datos + migración + API de categorías → F2 pestaña y filtro → F3 foto → F4
CSV, seeds, docs y e2e. Cada fase deja `pnpm typecheck && pnpm lint && pnpm test`
en verde, y el ciclo de F3 exige la prueba en vivo (constitución IX).

## Riesgos específicos del plan

- Conflicto con el agente de UI que edita `src/components/inventory/**`: F2 y F3
  se integran después de que cierre su fase A; F1 y las piezas puras no chocan.
- `GET /api/inventory` no pagina hoy (devuelve todo): al sumar `LEFT JOIN` el
  costo es mínimo; si se pagina en el futuro, los conteos de categoría salen del
  endpoint de categorías, no del listado.
- `eliminar.ts` y `resetDomain` hay que tocarlos (guarda de referencias y
  limpieza de archivos): pequeñas, pero es donde se pierde un archivo ajeno si
  se hace mal; prueba dedicada.
