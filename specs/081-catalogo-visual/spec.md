# Spec 081 — Catálogo visual: foto de artículo y categorías

## Estado

**Propuesta** (solo documentación; no hay código). Cuelga de la 080 (inventario
y pedidos manuales): todo vive tras `PEDIDOS=on` (`src/server/orders/flag.ts`),
apagado por defecto y con superficie en 404. Migración aditiva `0036`
(la última hoy es `0035_messy_hannibal_king.sql`). Es para pruebas y demo, pero
el diseño se escribe para producción.

## Problema

El catálogo de la 080 es solo texto: SKU, nombre, unidad y números. Quien
atiende un chat de WhatsApp reconoce un artículo por su aspecto (y el cliente
lo pide por su aspecto), y con 200 artículos no hay cómo agruparlos más que
buscando. Faltan dos cosas:

1. **Una foto principal por artículo** (opcional), visible en tabla, lista,
   tarjetas y en el buscador de artículos del pedido.
2. **Categorías** como entidad administrable (no texto libre), con una pestaña
   «Categorías» junto a «Artículos» y «Movimientos», y una sección de filtro con
   conteos.

La demo de agencia de viajes (Comarca Travel, USD) usa «artículos» que son
servicios: foto y categoría son opcionales y la UI no debe decir «producto».

## Decisiones ya tomadas (del dueño; no se re-discuten)

1. Foto: una principal por artículo, opcional.
2. Categorías: entidad administrable, pestaña propia, filtro con conteos.
3. Vista previa en las tres vistas; la foto REEMPLAZA al monograma
   (`MiniaturaArticulo`, fase A de otro agente) y este queda de respaldo.
4. Aplica a la demo de agencia; sin supuestos de producto físico.
5. Pruebas/demo ahora; correcto para producción.

## Historias y criterios de aceptación

**H1 — Administrar categorías** (pestaña «Categorías»)
- Crear: nombre 1–60 caracteres. Dos nombres que solo difieren en
  mayúsculas, acentos o espacios repetidos son el mismo («Eléctrico» = «electrico»
  → 409 `categoria_existe`). Gana la posición última.
- Renombrar conserva el id; los artículos siguen asignados.
- Ordenar: arrastrar o subir/bajar; el orden persiste y lo respetan el
  selector, la pestaña y el filtro.
- Desactivar: deja de ofrecerse al asignar, pero los artículos que ya la tienen
  la conservan (y el filtro la muestra como «(inactiva)»). Reactivar la revierte.
- Eliminar: con 0 artículos, directo. Con N > 0 el diálogo dice cuántos son y
  exige elegir destino (otra categoría o «Sin categoría»); sin destino la API
  responde 409 `categoria_con_articulos`. Reasignar y borrar ocurren en una
  sola transacción.
- Cada fila muestra su conteo de artículos; «Sin categoría» aparece como fila
  fija no editable.

**H2 — Asignar categoría a un artículo**
- En el alta y en la edición del cajón hay un selector (solo categorías activas
  + la actual aunque esté inactiva + «Sin categoría»).
- Una categoría de otra organización o inexistente → 422 `categoria_invalida`;
  inactiva → 422 `categoria_inactiva`.

**H3 — Foto del artículo**
- Subir: JPEG, PNG o WebP; el navegador la reduce a ≤ 640 px por el lado largo y
  la recodifica a WebP (JPEG si el navegador no codifica WebP) antes de subir.
- Reemplazar: la foto nueva sustituye a la anterior; la anterior se borra del
  disco/bucket después del commit.
- Quitar: el artículo vuelve a su monograma.
- La API rechaza lo que no sea imagen real (magic bytes, no el MIME del
  cliente), > 1 MB, > 2 048 px o con SVG/GIF: nunca se confía en el navegador.
- La foto subida no conserva metadatos (EXIF/GPS): ver «Privacidad».
- Quién: ver «Permisos».

**H4 — Filtrar por categoría**
- El panel de filtros tiene una sección «Categoría» con conteos por categoría y
  «Sin categoría»; selección múltiple; se combina con búsqueda y estado de stock;
  vive en la URL (`?categoria=id,id` o `sin`).

**H5 — Vista previa en todas las vistas**
- Tabla: columna con imagen de 40 px. Lista: miniatura de 48 px. Tarjetas: imagen
  de 4:3 arriba. Buscador de artículos del pedido (`SelectorArticulo`):
  miniatura de 32 px. Sin foto → monograma; foto rota/404 → monograma (`onError`).
- Tarjeta sin foto muestra «Agregar foto» solo a quien tiene permiso.
- Un artículo inactivo conserva su foto.

**H6 — CSV**
- Exportar: columna `categoria` (nombre). Importar: `categoria` por nombre
  (comparación normalizada); si no existe, se crea (la vista previa lo
  anuncia: «2 categorías nuevas»). Celda vacía en un SKU existente = sin
  cambio; en uno nuevo = sin categoría. La foto NO viaja en CSV.
- El respaldo previo a importar incluye la categoría.

**H7 — Demos sembradas**
- `pnpm seed --cliente ferreteria --reset` crea sus categorías y asigna los 11
  artículos. `pnpm seed --cliente agencia --reset` crea un catálogo de servicios
  en USD con sus categorías (hoy la agencia no trae inventario). Idempotente.
  Sin fotos binarias (monogramas) salvo que el dueño decida otra cosa.

**H8 — Permisos y aislamiento**
- Toda consulta pasa por `scoped()`; un id de categoría, artículo o asset de
  otra organización responde 404 y no se puede asignar.
- Con `PEDIDOS` apagado, categorías y foto responden 404.

## Permisos (propuesta; verificada contra el código)

Hoy `/api/inventory/*` no distingue rol (cualquier miembro autenticado edita
precio y existencia: `src/app/api/inventory/[id]/route.ts`). `canConfigure`
(`src/lib/auth/roles.ts`: `owner` o `admin`) rige Ajustes; el icono de marca
exige `owner` (`src/app/api/settings/branding/favicon/route.ts`).

| Acción | Quién |
|---|---|
| Ver categorías y fotos | cualquier miembro |
| Asignar categoría a un artículo; subir/reemplazar/quitar su foto | cualquier miembro (mismo nivel que editar precio hoy) |
| Crear/renombrar/ordenar/desactivar/eliminar categorías | `canConfigure` (owner/admin) → 403 `forbidden` |

Razón: la estructura del catálogo (categorías) cambia la vista de todos y
conviene que la decida quien configura; poner una foto es operación diaria.
Ver «Preguntas abiertas» P1.

## Fuera de alcance

Varias fotos o galería; subcategorías; foto en pedidos históricos (el renglón
no la congela; muestra la foto actual del artículo); edición/recorte de foto;
foto por URL externa; categorías en la API pública v1, MCP o `/api/bot/*`
(verificado: no exponen inventario, ver plan); stock de servicios sin límite
(cupos); etiquetas múltiples por artículo.

## Privacidad y cumplimiento — [CRITERIO A VALIDAR]

No es asesoría legal; puntos a validar por el dueño:
- La foto de un producto no es dato personal, pero un teléfono la entrega con
  EXIF (GPS, fecha, modelo) y a veces con personas al fondo. Se recodifica en el
  navegador (canvas no conserva EXIF) **y** el servidor quita metadatos sin
  recodificar, para no depender del navegador (un cliente de API podría saltarse
  el canvas). [CRITERIO A VALIDAR: si basta con rechazar archivos con
  metadatos en vez de limpiarlos.]
- Las fotos se sirven solo con sesión (`/api/media/[assetId]`), con CSP
  `sandbox` y `nosniff`; no se exponen a terceros. Si el negocio las quisiera
  públicas (catálogo web) sería otra decisión.
- Cuando un negocio use fotos de proveedores o de internet, los derechos de
  imagen son de quien las sube. [CRITERIO A VALIDAR] si hace falta aviso en la UI.
- Las fotos de demo versionadas en el repo (si se decide tenerlas) deben ser
  propias o de licencia libre verificada.

## Riesgos

- **Sin librería de imágenes en el servidor** (`package.json` no tiene `sharp`
  ni parser multipart): la reducción es del navegador; el servidor valida y
  limpia metadatos pero no redimensiona. Un cliente de API puede subir una
  imagen de 1 MB a 2 048 px (acotada por los topes), no una de 20 MB.
- Una imagen de 640 px en una tabla de 20 filas son ~20 × 40–100 KB la primera
  vez. Mitigación: `loading="lazy"`, caché del navegador (el id del asset cambia
  al reemplazar, así que es inmutable). Plan B aditivo si hace falta: miniatura
  de 160 px en un segundo asset (`thumb_asset_id`).
- Huérfanos en disco/bucket si falla el borrado posterior al commit: inofensivos
  y acotados (un archivo por reemplazo fallido); ver plan.
- Carrera al eliminar una categoría mientras otra persona asigna artículos a
  ella: la FK `NO ACTION` hace fallar a quien llegue segundo con 409 en vez de
  perder la asignación en silencio; probar contra Postgres real.
- El stock de servicios (agencia) no encaja del todo: una excursión no tiene
  «existencia». Se usa como cupos; no se resuelve aquí (P5).

## Alternativas descartadas

- **Categoría como texto libre en el artículo**: «Eléctrico»/«electrico»
  divide el filtro, no se puede ordenar ni renombrar de una vez, no hay conteo
  fiable. Descartada.
- **Foto como URL externa**: caduca, expone IPs de los operadores a terceros,
  rompe la soberanía (constitución II) y el aislamiento por sesión. Descartada.
- **Foto en `bytea` dentro de Postgres**: infla respaldos y no usa el adaptador
  disco/bucket ya hecho (037). Descartada.
- **Tabla `inventory_image` propia**: duplica archivo, lectura, borrado y
  cabeceras de servicio que `media_asset` ya resuelve (ver `data-model.md`).
- **Multipart + `sharp`** en el servidor: dependencia nativa pesada para una
  imagen por artículo; contradice la tendencia sin dependencias del repo
  (SigV4 a mano, `objetos.ts`). Se reevaluaría solo si se necesitan miniaturas
  del lado del servidor.

## Preguntas abiertas (dueño)

- **P1** ¿Quién crea/renombra/borra categorías: solo owner/admin (propuesto) o
  cualquier miembro?
- **P2** ¿Cualquier miembro puede subir fotos (propuesto) o solo owner/admin?
- **P3** Importar un CSV con una categoría que no existe: ¿crearla sola
  (propuesto, con aviso en la vista previa) o marcar la fila como error?
- **P4** Demos: ¿sin fotos (monogramas, propuesto) o con 11 + N imágenes
  pequeñas versionadas en el repo (propias o de licencia libre)?
- **P5** Servicios de la agencia: ¿«existencia» como cupos está bien para la
  demo, o hace falta un artículo «sin control de stock» (otra spec)?
- **P6** ¿Una sola foto de 640 px basta o se quiere ya miniatura aparte
  (más rápida en tablas largas)?

## Qué no pude verificar

- No ejecuté nada (spec solo documental): ni la migración, ni la FK `NO ACTION`
  durante el borrado en cascada de una organización, ni la codificación WebP del
  canvas en Safari/iOS (hay respaldo a JPEG), ni el peso real de fotos.
- No leí `inventory-client.tsx` ni `MiniaturaArticulo` (los edita otro agente en
  paralelo): las referencias de UI son a su descripción en
  `docs/design/inventario.md`.
- `grep` de «inventory|inventario» en `src/server/api-v1`, `src/server/mcp`,
  `docs/openapi.json`, `src/server/bot` y `src/app/api/bot` no dio resultados;
  confirmar al implementar.
- No hay flujo de borrado de organización en la app; el comportamiento de los
  archivos huérfanos ahí es teórico.
- La UI de Next para cuerpos binarios de `PUT` sin límite explícito: confirmar
  el tope del proxy/hosting (`next.config.*` no define límite de cuerpo para
  route handlers).
