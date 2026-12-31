# E2E — Promociones (códigos de descuento, 094)

Recorrido de UI sobre una app local con `PEDIDOS=on` y PostgreSQL 16 aislado
(no usar puertos/bases compartidas de la instancia del dueño). La verificación
automatizada de reglas y concurrencia vive en `tests/unit/promociones.test.ts`,
`tests/postgres/promociones.test.ts` y `pnpm test:pedidos:postgres --suite=promociones`.

## Preparación local

- Crear un Postgres 16 desechable (directorio temporal, puerto libre) y aplicar
  `MIGRATIONS_DIR=./drizzle DATABASE_URL=… node scripts/migrate.mjs`.
- Arrancar la app con `DATABASE_URL`, `APP_BASE_URL`, `BETTER_AUTH_SECRET`,
  `ENCRYPTION_KEY`, `META_WEBHOOK_VERIFY_TOKEN`, `META_GRAPH_API_VERSION` y
  `PEDIDOS=on` en un puerto libre; el primer registro crea la organización.
- Con la sesión del dueño, crear por API un árbol de familias de 5–6 niveles
  (`POST /api/inventory/families`), productos en nodos profundos y otro fuera de
  la rama (`POST /api/inventory`), y un contacto (`POST /api/contacts`).

## Guion

1. **Promociones.** Abrir `/promotions` (también desde «Gestión comercial →
   Promociones»; `/pipeline?vista=promociones` redirige ahí). Como
   dueño: «Nuevo código», `obra10` (se normaliza a `OBRA10`), red `Instagram`,
   porcentaje 10 %, desactivar «Todo el catálogo», marcar un nodo intermedio y un
   producto directo; desde/hasta y límite de usos; «Crear código». Verificar la
   fila, el alcance, el estado y que un miembro no ve botones de administración
   (y recibe 403 si llama la API directa). Pausar y reactivar; con canjes, el
   botón de eliminar queda deshabilitado/explica.
2. **Borrador.** Crear un pedido con un artículo de la rama profunda y otro fuera
   (`POST /api/orders`), abrir `/orders?pedido=ID`. En «Código de descuento»
   teclear `obra10` y «Aplicar»: se ve el chip del código, subtotal previo al
   IVA, descuento, IVA y total, y el cupo no cambia. «Quitar» vuelve al cálculo
   sin descuento. Volver a aplicar. Probar un código inexistente, pausado, de
   otra moneda o sin líneas elegibles: explica el motivo y no altera el pedido.
3. **Revisión y confirmación.** Pulsar «Confirmar pedido»: aparece el diálogo
   «Confirmar con el código OBRA10» con el desglose. «Volver» no confirma.
   «Confirmar con este descuento» confirma; el detalle muestra «Canje activo» y
   el total congelado. Repetir la confirmación (reintento) no duplica el canje.
   Si entre la vista previa y la confirmación se cambia el valor o se agota el
   cupo (por API o en otra pestaña), el pedido sigue en borrador, se explica y
   se debe revisar la nueva vista; editar solo la red no bloquea.
4. **Reversión y abonos.** Cancelar el pedido confirmado: se libera el cupo, se
   conserva el desglose histórico y, si hay abonos activos, se advierte el monto
   registrado sin devolverlo. «Volver a borrador» con abonos se rechaza; sin
   abonos vuelve a borrador limpiando totales del borrador y conservando el
   canje liberado. Cancelar un borrador sin canje no libera cupo.
5. **Inventario.** Abrir `/inventory`, vista «Tabla»: la columna «Promo» muestra
   solo los códigos activos, vigentes, con cupo, de moneda compatible y que
   cubren la fila; un artículo con dos códigos muestra ambos (sin elegir uno) y
   uno agotado/pausado/vencido no aparece. Agotar/liberar el último uso actualiza
   la columna. Añadir el producto a un pedido no aplica ningún código.
6. **Bandera.** Con `PEDIDOS` apagada, la sección no existe (ni en el menú, y
   `/promotions` y `/pipeline?vista=promociones` responden 404) y las rutas
   `/api/promos*`, `/api/orders/:id/promo` y el inventario nuevo responden 404.

## Resultado esperado

Sin errores JS; foco visible y operación con teclado en el formulario y el
diálogo; texto legible en tema claro/oscuro; los importes del borrador coinciden
con los congelados al confirmar; ningún rechazo deja stock, pedido, canje, cupo
o abonos a medias.
