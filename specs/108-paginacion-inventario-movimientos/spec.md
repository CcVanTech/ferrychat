# 108 — Paginación real de Inventario y Movimientos (3.5c–d)

**Carril:** ligero, documentación de la tanda C (3.5c/3.5d) · Issue #14 · `docs/contratos/issue-14/operacion-v1.md` O2.
Sin cambios de esquema, migraciones, permisos ni índices. Reutiliza el patrón de
[102](../102-paginacion-pedidos-y-envios/spec.md) y su referencia estable.

## Alcance

- **Movimientos** (`GET /api/inventory/movements`): conserva el contrato histórico
  (`items`, `total`, `pagina`, `paginas`, 20 por página, máximo 100, `400` en query
  ilegible y página fuera de rango a la última) y añade `totalGeneral`, `desde`,
  `hasta` y `ref`. Filtros `tipo`, `itemId`, `q`, `desde`/`hasta` se resuelven en
  SQL antes de contar y paginar; el orden estable es `created_at DESC, id DESC`.
  El artículo (`itemId`) es el alcance de la trazabilidad; el total general cuenta
  ese alcance sin filtros de la persona.
- **Inventario** (`GET /api/inventory`): sin parámetros de página conserva el
  contrato legado (`{ items }` con todo el catálogo serializado como antes). Con
  `pagina`/`limit`/`ref` devuelve `items`, `total`, `totalGeneral`, `pagina`,
  `paginas`, `desde`, `hasta`, `ref` y `facetas`.
  - Tamaños: 24 en Tarjetas, 25 en Lista/Tabla; máximo 500.
  - Filtros en SQL antes de contar/paginar: búsqueda sin acentos en SKU/nombre,
    disponibilidad (`normal|bajo|agotado`), estado (`activos|inactivos|todos`),
    IVA (`con|sin`), precio mínimo/máximo, rango de `updated_at`, fecha de
    reposición, categorías / sin categoría y rama de familia (incluye
    descendientes).
  - `totalGeneral` cuenta el catálogo de la organización con el corte, sin filtros
    de la persona. `facetas` (disponibilidad, estado, IVA, categoría y sin
    categoría) omite el filtro de su propia faceta y respeta el resto, igual que
    `contarFacetas` en memoria.
  - Orden en servidor para `nombre`, `producto`, `sku`, `categoria`, `promo`,
    `existencia`, `minimo`, `estado`, `precio`, `precioConIva`, `iva` y
    `actualizado`, con `id` como desempate total.

## Referencia estable y carreras

- La primera página de cada consulta devuelve una `ref` opaca (base64url) con la
  huella normalizada de filtros, orden y tamaño, y un corte tomado de la base
  (`clock_timestamp()` con microsegundos). Las páginas siguientes envían la misma
  `ref`: filtran `created_at <= corte`, así que las altas posteriores no duplican
  ni mueven el conjunto inicial. Cambiar filtros/orden/tamaño o volver a una clave
  anterior arranca en página 1 sin `ref`.
- Referencia vencida a los 30 min (`410 referencia_vencida`) o de otra consulta /
  inválida (`422 invalid_ref`): la UI avisa («La consulta se actualizó. Vuelve a
  la página 1.») y reinicia en página 1 sin `ref`.
- El cliente reutiliza `CoordinadorDeLista` con la opción compatible
  `campo: "items"` (`src/lib/lista-paginada.ts`): cada solicitud tiene generación,
  una respuesta anterior se descarta, volver a una página ya servida la reutiliza
  sin red e invalida la solicitud en vuelo. `useListaPaginadaInventario` envuelve
  el coordinador para Inventario y Movimientos.
- Editar o borrar filas existentes entre dos páginas puede moverlas con el offset;
  el corte cubre altas nuevas, igual que en 102.

## Inventario en la UI y selección

- La pantalla carga solo la página vigente; filtros, orden, categorías, facetas,
  totales y rango vienen del servidor. El pie compartido usa `mostrando` y
  `totalGeneral`; el contador de la barra muestra filtrados de total general.
- La selección se conserva al cambiar de página. La casilla maestra selecciona
  solo las filas de la página actual; la barra indica cuántos seleccionados quedan
  fuera de la página o que la selección es solo de esta página frente al total de
  resultados. Cambiar filtro, búsqueda, fecha, orden o vista limpia la selección
  (como antes). Exportar selección, desactivar y eliminar usan las copias de los
  artículos seleccionados en todas las páginas visitadas; nunca amplían solas el
  alcance a todos los resultados filtrados.
- Los movimientos usan el mismo coordinador y conservan el texto histórico del pie
  («N movimientos · Página X de Y»); el total general llega en la misma respuesta
  (se eliminó la segunda petición `limit=1`). Tras un ajuste o reposición se
  renueva el corte para ver el movimiento recién creado.

## Compatibilidad

- `GET /api/inventory` sin `pagina`/`limit`/`ref` conserva `items` completo y la
  forma de cada artículo (`category`, `imageUrl`, `promoCodes`), usado por el
  catálogo de Pedidos, la caché y los clientes legados.
- `GET /api/inventory/movements` conserva `items`, `total`, `pagina`, `paginas`,
  tamaño 20, máximo 100, `400` en query inválida y página fuera de rango a la
  última; los campos nuevos son aditivos. La exportación CSV y su tope no cambian.
- No cambian `PATCH`, `POST`, permisos, bandera `PEDIDOS` ni eventos.

## Pruebas

- `tests/unit/paginacion-inventario-movimientos.test.ts` (consulta normalizada,
  tamaños, coordinador con `items`, reutilización y referencia vencida).
- `tests/postgres/inventario-paginacion.test.ts` (531 artículos, empates,
  búsqueda sin acentos fuera del primer bloque, filtros combinados, paridad de
  facetas, fechas/reposición/familia, orden de columnas, inserción con `ref`,
  referencias inválidas/vencidas, legado y aislamiento).
- `tests/postgres/movimientos-paginacion.test.ts` (531 movimientos, 20 por página,
  empates, filtros y `totalGeneral`, inserción con `ref`, referencias, contrato
  histórico, query inválida y aislamiento).
- Compatibilidad 080: `pnpm test:pedidos:postgres --suite=movimientos` sigue en ✓.
