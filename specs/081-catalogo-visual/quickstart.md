# Quickstart — Spec 081 (verificación manual, cuando exista el código)

Con `PEDIDOS=on` en `.env` y la app corriendo (`pnpm dev`), sembrada la demo:

```bash
pnpm seed --cliente ferreteria --reset        # categorías con ícono + 11 artículos asignados
pnpm seed --cliente agencia --reset           # servicios en USD con categorías e íconos
```

Con una sesión de `owner` (cookie en `$COOKIE`) y de `member` (`$COOKIE_M`):

```bash
# 1. Categorías
curl -s -b "$COOKIE" localhost:3000/api/inventory/categories | jq
curl -s -b "$COOKIE" -XPOST localhost:3000/api/inventory/categories \
  -H 'content-type: application/json' -d '{"name":"Jardinería","icon":"sprout"}'  # 422 icono_invalido (no está en la lista)
curl -s -b "$COOKIE" -XPOST localhost:3000/api/inventory/categories \
  -H 'content-type: application/json' -d '{"name":"Jardinería","icon":"wrench"}'   # 201 con icon:"wrench"
curl -s -b "$COOKIE" -XPATCH localhost:3000/api/inventory/categories/<id> \
  -H 'content-type: application/json' -d '{"icon":null}'                    # 200, ícono quitado
curl -s -b "$COOKIE" -XPOST localhost:3000/api/inventory/categories \
  -H 'content-type: application/json' -d '{"name":"jardineria "}'           # 409 categoria_existe
curl -s -b "$COOKIE_M" -XPOST localhost:3000/api/inventory/categories \
  -H 'content-type: application/json' -d '{"name":"X"}'                     # 403 forbidden

# 2. Eliminar con reasignación
curl -s -b "$COOKIE" -XDELETE "localhost:3000/api/inventory/categories/<id>"            # 409 si tiene artículos
curl -s -b "$COOKIE" -XDELETE "localhost:3000/api/inventory/categories/<id>?moveTo=none" # 200 {moved:N}

# 3. Foto
curl -s -b "$COOKIE" -XPUT "localhost:3000/api/inventory/<sku_id>/image" \
  -H 'content-type: image/webp' --data-binary @foto.webp                    # 200 {imageUrl}
curl -s -b "$COOKIE" -XPUT "localhost:3000/api/inventory/<sku_id>/image" \
  -H 'content-type: image/png' --data-binary @pagina.html                   # 422 unsupported
curl -s -b "$COOKIE" -o /dev/null -D- "localhost:3000$IMAGE_URL"             # 200 image/webp, nosniff, CSP sandbox
curl -s -o /dev/null -w '%{http_code}\n' "localhost:3000$IMAGE_URL"          # 401 sin sesión
```

Comprobaciones en la UI (claro/oscuro, 375 px):
1. Pestaña «Categorías»: crear, renombrar, arrastrar, desactivar, eliminar con
   destino; como `member` no aparecen los controles.
2. Cajón de un artículo: elegir categoría; «Agregar foto» con una foto de
   teléfono (≥ 3 MB) → queda ≤ ~150 KB; revisar que no trae EXIF:
   `curl … | exiftool -` no muestra GPS.
3. Tabla, lista y tarjetas muestran la foto; sin foto, el ícono de su categoría;
   romper el archivo en el volumen (`MEDIA_DIR`) → vuelve el ícono.
3b. Cadena de respaldo: crear una categoría con ícono (con teclado: flechas y
   Espacio en la rejilla), asignarle un artículo sin foto → se ve el ícono sobre
   el mosaico en tabla, lista, tarjetas y buscador del pedido (32–48 px, claro y
   oscuro). Quitarle el ícono a la categoría («Sin ícono») → los artículos
   vuelven al monograma. Subir foto → la foto manda sobre el ícono. En SQL,
   poner `icon = 'inexistente'` a una categoría → se ve el monograma, sin error.
   Como `member`, no aparecen los controles del ícono.
4. Panel de filtros → «Categoría»: conteos, «Sin categoría», combinación con la
   búsqueda y el estado de stock.
5. Bandeja → pedido → buscador de artículos: miniatura 32 px.
6. Exportar CSV: columna `categoria`; importarlo en otra organización: se
   crean las categorías.
7. Con `MEDIA_STORE=bucket`, repetir el paso 2: la foto se sirve igual por
   `/api/media/…`.
8. Con `PEDIDOS` apagada, todo lo anterior responde 404.
