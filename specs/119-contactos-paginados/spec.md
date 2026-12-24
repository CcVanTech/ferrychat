# 119 — Contactos paginados (tabla, tarjetas y filtros)

Ligero. Sin migración. `GET /api/contacts` estrena modo página aditivo
(`page`, 25 por página, `total`, `totalGeneral`, `pagina`, `paginas`, `desde`,
`hasta`); sin `page` la respuesta conserva exactamente `{ contacts, currency }`
para la API v1, el MCP y los usos anteriores. Filtros en SQL antes de paginar:
`q`, `stage`, `priority` (Alta/Media/Baja/sin prioridad), `conSaldo` (misma
regla que Pedidos: `pedidoConSaldo`) y `archived`. Orden único en SQL sobre
todos los contactos: Alta, Media, Baja, sin prioridad; después `updatedAt`
descendente e `id` ascendente. Un contacto con varios leads sale una vez: gana
el lead de `updatedAt` más reciente y `id` mayor (hoy el esquema garantiza uno
por `lead_contact_uq`). Los archivados se filtran en SQL también en el modo
antiguo (antes se quitaban después del tope de 200). El filtro y el importe de
saldo requieren `pedidos.ver`: sin permiso el filtro responde 403 y
`saldoMinor` (opcional) no viaja. Con política aplicada `pedidos.ver` decide
igual para sesión, API v1 y MCP (ninguna llave lo obtiene: el catálogo no le
declara alcance); sin política aplicada se conserva la respuesta histórica. `totalGeneral` sigue la misma regla de archivados que la
lista (excluye archivados salvo `archived=true`) y no depende de los demás
filtros.

Pantalla: barra en dos filas (buscador a todo el ancho; Filtros + Con saldo a
la izquierda, contador y conmutador Tarjetas | Tabla a la derecha; chips
removibles y Limpiar solo con filtros activos), tabla con columnas Contacto,
Teléfono, Etapa, Prioridad, Pedidos, Saldo y acciones (abrir conversación con
tooltip y menú ⋮ con teclado), tarjetas de alto fijo (148 px) con la misma
altura y columnas `1fr` que llenan el ancho. En contenido estrecho (< 760 px
del área) solo hay tarjetas y se oculta el conmutador; la vista se recuerda por
navegador. Página, búsqueda y filtros viven en la URL; cambiar filtros vuelve
a la página 1, una página inexistente cae a la última; respuestas viejas se
descartan, las filas anteriores quedan atenuadas e inertes y el esqueleto solo
se pinta en la primera carga. Tras crear, editar, importar o archivar se
refrescan página y totales sin cerrar la ficha abierta si su contacto cambia de
página. Menú ⋮: Ver detalle, Editar, Pedidos del cliente, Enviar plantilla y
Archivar/Desarchivar, cada uno bajo su permiso y bandera.

Medición con 2.000 contactos (SQL, 15 corridas tibias): modo antiguo 52.231
bytes y 8,5 ms de mediana; página 1 de 25 6.634 bytes y 8,6 ms. `EXPLAIN
(ANALYZE, BUFFERS)` de la página usa `contact_org_channel_identity_uq` con
sort top-N (0,67 ms); si el directorio crece, índice candidato
`(organization_id, archived_at, updated_at)` (no se crea en esta entrega).

Pruebas: `tests/unit/contactos-paginacion.test.ts`; Postgres real con 450
contactos en `tests/postgres/contactos-paginas.test.ts` (suite
`contactos-paginas`); guion `scripts/e2e-contactos-paginas.mjs` y ajuste de
`contactos` y `saldo-contactos`; capturas locales en
`docs/evidencia/contactos-paginas/`.

## Cajón de detalle ajustable (componente compartido)

`CajonDetalle` mide desde 1024 px un ancho inicial de 480 px, ajustable por
divisor en el borde izquierdo entre 400 y 760 px, dejando siempre al menos
480 px de contenido detrás (máximo efectivo `min(760, ventana - 24 - 480)`).
Por debajo de 1024 px queda como antes (hasta 420 px, sin divisor). El ancho
vive en `--cajon-ancho` (fuente única), se recuerda por navegador en
`ferrychat.cajon.ancho`, se corrige al cambiar la ventana y lo consumen
Contactos, Pedidos e Inventario con `lg:pr-[calc(var(--cajon-ancho)+24px)]`.
Divisor accesible (`role=separator`, `aria-orientation=vertical`,
`aria-label="Ancho del panel"`, `aria-valuenow/min/max`), flechas de 16 px,
Inicio/Fin, doble clic a 480, Pointer Events con captura, sin seleccionar
texto ni re-renderizar la lista por movimiento, respetando
`prefers-reduced-motion` y cancelando limpio con cancelación, Escape o cierre.
Se conservan foco inicial/retorno, trampa de foco <1024, `sinCabecera`,
`sinDesplazamiento` y pie; el cuerpo de Contactos pasa a dos columnas con
`@container cajon (min-width: 560px)`. Lógica pura en `src/lib/cajon-ancho.ts`
y `tests/unit/cajon-ancho.test.ts`; recorrido y capturas en
`e2e-contactos-paginas` (400/480/760 a 1440 y 1024, claro y oscuro).
