# Spec 081 — Catálogo visual: foto de artículo y categorías

## Estado

**Aprobada — en implementación por fases (F1–F3 hechas; F3b —apariencia y cajón con pestañas— tras feedback del dueño; F4 pendiente)**. Cuelga de la 080 (inventario
y pedidos manuales): todo vive tras `PEDIDOS=on` (`src/server/orders/flag.ts`),
apagado por defecto y con superficie en 404. Migraciones aditivas `0036` (F1) y
`0037` (F3b). Es para pruebas y demo, pero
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
   (`MiniaturaArticulo`, fase A de otro agente). El respaldo cuando no hay foto
   es la cadena de la decisión 6.
4. Aplica a la demo de agencia; sin supuestos de producto físico.
5. Pruebas/demo ahora; correcto para producción.
6. **Ícono de categoría como respaldo visual.** La vista previa de un artículo
   sigue esta cadena: (1) foto del artículo si existe; (2) ícono de su
   categoría si la categoría tiene uno; (3) monograma de iniciales
   (`MiniaturaArticulo`, `src/lib/monograma.ts`) como último recurso. El ícono
   se escoge de una lista cerrada y curada (ver `data-model.md`). Era «por categoría,
   no por artículo»; **la decisión 7 (F3b) añade el ícono por artículo** y la cadena
   queda foto → ícono del artículo → ícono de la categoría → monograma.

7. **(F3b, feedback del dueño) Apariencia por artículo.** Se puede elegir el ícono POR
   ARTÍCULO además de por categoría, y por artículo el ajuste de la imagen (`cover` |
   `contain`) y el fondo. La cadena pasa a: foto → ícono del artículo → ícono de la
   categoría → monograma. El fondo es una paleta de TOKENS del tema (automático, neutro,
   primario suave y cuatro tonos suaves), nunca un color libre. Por defecto `cover` +
   `auto`, así que los artículos existentes no cambian. Esto revierte la parte de la
   decisión 6 que decía «el ícono es por categoría, no por artículo» (la alternativa
   «Ícono por artículo» de «Alternativas descartadas» queda superada; el ícono de
   categoría sigue siendo el respaldo y no se elimina).
8. **(F3b) Cajón de inventario en pestañas** «Resumen», «Editar» e «Historial» bajo el
   encabezado, que conserva nombre y estado y ya no lleva el botón lápiz; el formulario
   de edición vive en su pestaña, no como bloque debajo.

9. **(F3c, feedback del dueño) Subfase «nombre y SKU editables, color libre y salida
   segura».** Ver H10. Cambia el contrato del PATCH (entran `name` y `sku`) y amplía los
   valores válidos de `image_bg` (un color `#rrggbb`).

## Historias y criterios de aceptación

**H1 — Administrar categorías** (pestaña «Categorías»)
- Crear y editar: además del nombre, se puede elegir un **ícono** opcional de la
  lista curada (rejilla con nombre accesible; «Sin ícono» es una opción). Sin
  ícono = los artículos sin foto de esa categoría muestran el monograma. Cambiar
  o quitar el ícono no toca los artículos. Una clave fuera de la lista → 422
  `icono_invalido`.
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
- Quitar: el artículo vuelve al respaldo de la cadena (ícono de su categoría o,
  si no hay, monograma).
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
  miniatura de 32 px.
- **Cadena de respaldo, igual en las cuatro superficies**: foto → ícono de la
  categoría → monograma (F3b antepone el ícono propio del artículo; ver H9).

  | Situación del artículo | Qué se ve |
  |---|---|
  | Tiene foto que carga | la foto |
  | Sin foto, categoría con ícono | el ícono sobre el mosaico de color estable |
  | Sin foto y (sin categoría o categoría sin ícono) | el monograma |
  | Foto rota/404 (`onError`) | cae un paso: ícono de la categoría si lo hay, si no monograma |
  | Categoría con clave de ícono desconocida | monograma (no se rompe) |

- El ícono se dibuja sobre el mosaico de color estable del monograma (mismo
  color derivado del nombre del artículo), con trazo simple y legible a 32–48 px
  (se prefiere ~55 % del lado del mosaico, `strokeWidth` 2). `aria-hidden`: el
  nombre del artículo ya está en la fila.
- `MiniaturaArticulo` recibe `imageUrl` e `icono` (clave de la categoría) y aplica
  la cadena; no la reimplementa cada pantalla.
- Tarjeta sin foto muestra «Agregar foto» solo a quien tiene permiso.
- Un artículo inactivo conserva su foto.

**H9 — Apariencia por artículo y cajón con pestañas (F3b)**
- **Ícono por artículo**: en «Resumen» hay un selector de ícono (el MISMO componente que usa
  la categoría, parametrizado: no se duplica) con la lista curada de 36 claves y la opción
  «Usar el de la categoría» que lo quita (`icon: null`). Clave fuera de lista → 422
  `icono_invalido`. Cambiar el ícono del artículo no toca la categoría.
- **Ajuste de la imagen**: «Llenar el recuadro» (`cover`, predeterminado) o «Mostrar
  completa» (`contain`, la foto entera sobre el fondo). Valor fuera de lista → 422
  `ajuste_invalido`. Sin foto no se nota y la UI lo dice.
- **Fondo**: muestras de tokens del tema (Automático, Neutro, Primario suave, Azul suave,
  Verde suave, Ámbar suave, Rojo suave), cada una con nombre accesible; se ve igual de
  legible en claro y oscuro. Valor fuera de lista → 422 `fondo_invalido`. «Automático» =
  comportamiento previo. El fondo se pinta detrás de la foto y como color del mosaico del
  ícono o del monograma.
- **Vista previa en vivo**: lo elegido se ve de inmediato en la miniatura del cajón sin
  guardar; «Guardar apariencia» persiste y «Descartar» deshace. Solo se envían los campos
  que cambiaron.
- **Se aplica en todo lo que dibuja `MiniaturaArticulo`**: tarjetas, tabla, lista, selector
  de artículos del pedido y cajón. Predeterminado: `cover` + automático.
- **Cadena** (tabla de H5, ampliada): foto → ícono del artículo → ícono de la categoría →
  monograma; un ícono propio desconocido salta al siguiente paso sin romper.
- **Pestañas del cajón**: «Resumen» = foto + apariencia (ícono, ajuste, fondo, vista previa
  en vivo) + datos + ajuste rápido de existencia; «Editar» = el formulario actual
  (precio, IVA, mínimo, categoría) en esa pestaña; «Historial» = trazabilidad. Sin botón
  lápiz. Accesibles: `role` `tablist`/`tab`/`tabpanel`, `aria-selected`, `aria-controls`,
  tabulación móvil y ← → Inicio Fin para mover; ancho fijo (pestañas de igual ancho, sin
  salto al activarse); usable a 375 px. Lo escrito en «Editar» no se pierde al cambiar de
  pestaña. El «⋯» de la fila abre «Editar» o lleva al ajuste de existencia.
- **Permisos** (sin cambio de lo decidido): editar precio/IVA/mínimo, ajustar existencia,
  foto y apariencia = cualquier miembro; desactivar y eliminar = owner/admin (menú de la
  fila, no el cajón).
- **Alta**: la API acepta los tres campos; el diálogo de alta no los muestra (se ajustan
  desde el cajón tras crear) para no cargarlo.
- **Aislamiento**: un artículo de otra organización no se puede modificar (404 / `null`).

**H9b — Rediseño del cajón (F3b, aprobado por el dueño tras revisar H9)**
- **Resumen = leer y operar, sin edición**: cabecera con miniatura + nombre/SKU/estado;
  datos solo lectura en cuadrícula (Precio, Existencia, IVA, Mínimo; debajo Categoría y
  Actualizado); y «Ajustar existencia», su única acción. Ya no hay foto, selector de ícono,
  ajuste, fondo ni «Guardar apariencia» en Resumen.
- **Editar = todo lo que cambia el artículo, con UN guardado**: vista previa en vivo fija
  arriba (miniatura con ícono/ajuste/fondo/foto en edición); sección «Datos» (precio, IVA,
  stock mínimo, categoría; el nombre NO se edita porque el PATCH no lo soporta); sección
  «Imagen» (foto, ícono, ajuste, fondo); un único pie fijo con «Guardar» y «Descartar»,
  habilitados solo si hay cambios. Datos y apariencia viajan en UNA llamada PATCH (éxito o
  fracaso único; un dato inválido impide guardar todo).
- **La foto se aplica al elegirla** (por su ruta, sin esperar a «Guardar») y así se rotula.
  «Descartar» no la deshace.
- El selector de íconos se cierra al elegir con clic, Enter o Espacio (no al moverse con
  las flechas) y devuelve el foco a su botón.
- El estado de «Editar» sobrevive al cambio de pestaña. Cerrar el cajón con cambios sin
  guardar los descarta (no existía un patrón de confirmación; se mantiene el comportamiento
  actual).
- El «⋯» de la fila abre «Editar»; el botón de cámara de la tarjeta sigue como atajo de foto.

**H10 — Nombre y SKU editables, color libre y salida segura (F3c)**
- **Nombre y SKU en «Editar»**: mismos formato y límites que el alta (recortados, nombre
  1–160, SKU 1–80). El SKU es único por organización sin distinguir mayúsculas ni espacios
  repetidos (igual que la importación CSV): un choque es 409 `sku_duplicado`, con el mensaje
  junto al campo y sin guardar NADA del resto. Cualquier miembro puede (decisión del
  análisis; ver `plan.md`, «Impacto de renombrar»).
- **Los pedidos confirmados conservan su copia** del SKU y del nombre; un borrador toma los
  vigentes al confirmarse. El libro de movimientos muestra el nombre y SKU VIGENTES (se lee
  en vivo): el historial no se rompe porque se liga por id.
- **Confirmar al salir**: al cerrar el cajón (X, Esc, clic fuera), pasar a otro artículo o
  cambiar de pestaña de la pantalla con cambios sin guardar aparece un `alertdialog`
  «Hay cambios sin guardar» con «Seguir editando» (Esc) y «Descartar cambios».
- **Carga de la foto visible**: «Reduciendo…» y «Subiendo…» con spinner sobre la vista
  previa, controles bloqueados, `aria-busy`, error visible si falla.
- **Imagen**: primero ÍCONO (rotulado «se ve cuando no hay foto»), luego FOTO y sus ajustes.
  El ajuste son dos botones de ícono compactos junto al fondo. La vista previa de «Editar» es
  más grande y abre una vista ampliada (diálogo con Esc/clic fuera) con ajuste y fondo
  elegidos.
- **Fondo = atajos + color libre**: `auto`, 6 tokens y `#rrggbb` (minúsculas). Selector
  `input type=color` y campo hex validado. Texto/ícono sobre un color libre: blanco o negro
  (tokens `--on-color-claro/-oscuro`) según el mayor contraste WCAG, siempre ≥ 4.5:1.
- **El fondo llena el recuadro** en tarjetas, lista, tabla, selector, vista previa y vista
  ampliada. Causa del «blanco» encontrada: el navegador rellenaba de BLANCO la transparencia al
  reducir la foto (`reducirImagen`); ahora conserva la transparencia (solo el respaldo JPEG
  pinta blanco detrás). Fotos ya subidas con blanco incluido no se corrigen solas: hay que
  volver a subirlas; si la foto tiene fondo blanco propio, el blanco es de la foto.
- **Guardar con éxito cierra el cajón** y la pantalla muestra el aviso; si falla, no cierra y
  muestra el error. Subir una foto no cierra.
- **Secciones**: «DATOS ───» e «IMAGEN ───» con divisor y más espacio.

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
  Sin fotos binarias (se ven los íconos de categoría o, sin ícono, monogramas)
  salvo que el dueño decida otra cosa.
- **Orden de cambios**: el seed de la demo de AGENCIA (USD) recibirá su catálogo
  de servicios con inventario **antes** de implementar la 081 (cambio
  independiente ya en curso); la 081 solo le añade categorías e íconos.
- Los íconos de categoría de la ferretería y de la agencia se eligen de la lista
  curada (p. ej. ferretería: Herramientas `hammer`, Construcción `brick-wall`,
  Pintura y acabados `paint-bucket`, Eléctrico `plug-zap`; agencia: Paquetes
  `luggage`, Hoteles `bed-double`, Vuelos `plane`, Tours y excursiones `mountain`,
  Asistencia `shield-check`). El seed no puede usar una clave fuera de la lista
  (una prueba lo verifica).

**H8 — Permisos y aislamiento**
- Toda consulta pasa por `scoped()`; un id de categoría, artículo o asset de
  otra organización responde 404 y no se puede asignar.
- Con `PEDIDOS` apagado, categorías, ícono y foto responden 404.
- El ícono es una clave de una lista fija validada en servidor: no hay texto
  libre que renderizar ni archivo que servir; una clave de otra organización no
  existe como concepto (la lista es global y la categoría sí está en `scoped()`).

## Permisos (propuesta; verificada contra el código)

Hoy `/api/inventory/*` no distingue rol (cualquier miembro autenticado edita
precio y existencia: `src/app/api/inventory/[id]/route.ts`). `canConfigure`
(`src/lib/auth/roles.ts`: `owner` o `admin`) rige Ajustes; el icono de marca
exige `owner` (`src/app/api/settings/branding/favicon/route.ts`).

| Acción | Quién |
|---|---|
| Ver categorías y fotos | cualquier miembro |
| Asignar categoría a un artículo; subir/reemplazar/quitar su foto | cualquier miembro (mismo nivel que editar precio hoy) |
| Crear/renombrar/ordenar/desactivar/eliminar categorías y elegir su ícono | `canConfigure` (owner/admin) → 403 `forbidden` |

Razón: la estructura del catálogo (categorías) cambia la vista de todos y
conviene que la decida quien configura; poner una foto es operación diaria.
Ver «Preguntas» P1 (respondida).

### Seguridad de roles (hallazgo verificado y decisión del dueño)

- **Hallazgo verificado**: hasta ahora las rutas `/api/inventory/**` no
  comprobaban el rol (solo sesión). El dueño decidió que **desactivar,
  reactivar y eliminar** artículos (individual y en lote) sean solo
  `canConfigure` (owner/admin), y que **editar precio/IVA/mínimo, ajustar
  existencia y crear** sigan abiertos a cualquier miembro. Esto se implementa
  **fuera de la 081** (otro cambio ya en curso); la 081 lo da por supuesto y no
  lo reimplementa (la tabla de arriba solo cubre lo que la 081 añade).
- **Importación CSV**: la **importación CSV** (vista previa y aplicar) puede
  modificar el catálogo en masa (crear artículos, cambiar precios, escribir
  `activo` y, con la 081, crear categorías). Es solo `canConfigure`
  (owner/admin), decisión del dueño, implementada fuera de la 081.

## Fuera de alcance

Varias fotos o galería; subcategorías; foto en pedidos históricos (el renglón
no la congela; muestra la foto actual del artículo); edición/recorte de foto;
foto por URL externa; categorías en la API pública v1, MCP o `/api/bot/*`
(verificado: no exponen inventario, ver plan); stock de servicios sin límite
(cupos); etiquetas múltiples por artículo; **sugerencia automática de ícono** (inferirlo
de palabras del nombre de la categoría: frágil en español; opcional para una
versión posterior); íconos subidos por la persona o por artículo.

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
- **Íconos a 32–40 px**: un ícono detallado se vuelve mancha y puede perder
  contraste sobre el mosaico de color. Mitigación: lista curada de íconos de
  trazo simple, un solo `strokeWidth` (2), tamaño ~55 % del mosaico, color de
  texto del token que ya garantiza contraste en `tests/unit/contraste-temas.test.ts`
  (la prueba de mosaicos debe cubrir el ícono, no solo las iniciales). Revisar
  claro/oscuro a 32 px antes de dar por buena la lista.
- **Renombre de un ícono en una versión futura de `lucide-react`**: lo persistido
  es una clave propia estable (`"plane"`), no el nombre del export; la tabla
  local `src/lib/inventario-iconos.ts` la traduce al componente. Si lucide
  renombra, se cambia una línea de la tabla y ningún dato. Una prueba comprueba
  que cada clave resuelve a un componente existente (falla en CI al actualizar
  lucide, no en producción).
- **Clave desconocida** (lista que cambió, dato viejo o API cruda): el render la
  trata como «sin ícono» y cae al monograma, sin lanzar; la API de escritura sí
  la rechaza con 422 `icono_invalido`.
- Un ícono por categoría hace que todos los artículos sin foto de la categoría se
  vean idénticos entre sí (cambia solo el color del mosaico, que sale del
  nombre). Es aceptable (reconoce el rubro) y el nombre sigue en la fila.
- El stock de servicios (agencia) no encaja del todo: una excursión no tiene
  «existencia». Se usa como cupos; no se resuelve aquí (P5).

## Alternativas descartadas

- **Categoría como texto libre en el artículo**: «Eléctrico»/«electrico»
  divide el filtro, no se puede ordenar ni renombrar de una vez, no hay conteo
  fiable. Descartada.
- **Foto como URL externa**: caduca, expone IPs de los operadores a terceros,
  rompe la soberanía (constitución II) y el aislamiento por sesión. Descartada.
- **Ícono por artículo**: se descartó en la decisión 6 («nadie lo elegiría para 200
  artículos»). **Superada por la decisión 7 (F3b)**: el dueño lo pidió; sigue siendo
  opcional (NULL = el de la categoría), así que quien no lo usa no paga nada.
- **Nombre libre del ícono** (cualquier nombre de lucide): impide validar con
  `z.enum`, obliga a empaquetar todos los íconos (cientos de KB) y ata los datos
  a los nombres de una librería. Descartada: lista cerrada con clave propia.
- **Sugerir el ícono por palabras clave del nombre**: frágil en español
  («Eléctrico», «Vuelos», «Tours y excursiones»), sorprende a la persona.
  Descartada por ahora; ver «Fuera de alcance».
- **Foto en `bytea` dentro de Postgres**: infla respaldos y no usa el adaptador
  disco/bucket ya hecho (037). Descartada.
- **Tabla `inventory_image` propia**: duplica archivo, lectura, borrado y
  cabeceras de servicio que `media_asset` ya resuelve (ver `data-model.md`).
- **Multipart + `sharp`** en el servidor: dependencia nativa pesada para una
  imagen por artículo; contradice la tendencia sin dependencias del repo
  (SigV4 a mano, `objetos.ts`). Se reevaluaría solo si se necesitan miniaturas
  del lado del servidor.

## Preguntas al dueño (respondidas)

- **P1** ¿Quién crea/renombra/borra categorías: solo owner/admin (propuesto) o
  cualquier miembro?
- **P2** ¿Cualquier miembro puede subir fotos (propuesto) o solo owner/admin?
- **P3** Importar un CSV con una categoría que no existe: ¿crearla sola
  (propuesto, con aviso en la vista previa) o marcar la fila como error?
- **P4** Demos: ¿sin fotos (monogramas e íconos de categoría, propuesto) o con
  11 + N imágenes pequeñas versionadas en el repo (propias o de licencia libre)?
- **P5** Servicios de la agencia: ¿«existencia» como cupos está bien para la
  demo, o hace falta un artículo «sin control de stock» (otra spec)?
- **P6** ¿Una sola foto de 640 px basta o se quiere ya miniatura aparte
  (más rápida en tablas largas)?

### Respuesta recomendada

| # | Respuesta recomendada | Respuesta del dueño |
|---|---|---|
| P1 | Solo owner/admin crean, renombran, ordenan, desactivan y eliminan categorías (incluye elegir el ícono) | Solo owner/admin (acordado) |
| P2 | Cualquier miembro puede subir, reemplazar y quitar fotos | Cualquier miembro (acordado) |
| P3 | Crear la categoría sola al importar, con aviso en la vista previa | Crear la categoría sola, con aviso en la vista previa (acordado) |
| P4 | Demos sin fotos: monogramas e íconos de categoría | Sin fotos en las demos: monogramas e íconos de categoría (acordado) |
| P5 | Existencia como cupos para la demo; «sin control de stock» queda para otra spec | Existencia como cupos; el artículo "sin control de stock" queda para otra spec (acordado) |
| P6 | Una sola foto de 640 px; la miniatura aparte (plan B) solo si hace falta | Una sola foto de 640 px (acordado) |

## Qué no pude verificar

- Que cada ícono de la lista se vea legible a 32 px en ambos temas: solo verifiqué
  que los exports existen en `lucide-react@0.469.0` (leyendo `node_modules`, no
  renderizando).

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
