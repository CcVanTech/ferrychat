# 102 — Paginación real de Pedidos y Envíos (O2, 3.5a–b)

**Carril:** ligero, documentación de la tanda C (3.5a/3.5b) · Issue #14 · `docs/contratos/issue-14/operacion-v1.md` O2.
Sin cambios de esquema, migraciones, permisos ni índices.

## Alcance

- **Pedidos** (`GET /api/orders` con `pagina`): la búsqueda, el estado, la entrega, la
  fecha, «Con saldo» y el orden de columna se resuelven en SQL **antes** de paginar.
  El servidor devuelve filas, `total` filtrado, `totalGeneral` sin filtros de la
  persona, `pagina`, `paginas`, `desde`/`hasta` y `ref`.
- **Envíos** (`GET /api/orders/shipments` con `pagina`/`limit`): mismo criterio para
  búsqueda por folio/cliente/dirección y «Con saldo». `total` y `totalGeneral` cuentan
  **pedidos**, no cabeceras de día. La agrupación por día se conserva en la página;
  la selección y la barra de lote siguen funcionando sobre la página cargada.
- **Pie compartido** (`PiePaginacion`): con `mostrando`/`totalGeneral` muestra
  «Mostrando 1–25 de 37 · 142 en total · Página 1 de 6»; sin esos props conserva el
  texto anterior de Movimientos. En cero filas: «Mostrando 0 de 0 · N en total · Página 1 de 1».
- **Tamaños:** Pedidos 25; Envíos 24 en Tarjetas y 25 en Tabla. Cambiar tamaño o
  filtros reinicia a la página 1; una página fuera de rango sirve la última.

## Orden estable, saltos y referencia

- Offset numerado (permite saltar a cualquier página) con orden total determinista:
  Pedidos por columna elegida y `id` como desempate (por defecto `created_at DESC, id DESC`);
  Envíos por `coalesce(ship_date, delivery_date) ASC NULLS LAST, created_at ASC, id ASC`.
- La primera página devuelve una `ref` opaca (base64url) con la huella de la consulta
  normalizada (filtros, orden, tamaño) y un instante de corte con microsegundos tomado
  de la base. Las páginas siguientes envían la misma `ref`: filtran `created_at <= corte`,
  así que insertar filas durante el recorrido no duplica ni omite el conjunto inicial y
  no se mezclan consultas distintas. Al cambiar filtros/orden/tamaño no se envía `ref`
  y se crea un recorrido nuevo; volver a una clave anterior arranca en página 1 (no
  resucita la página que tenía). Dentro del mismo recorrido, retroceder a una página
  anterior (incluida la 1) conserva la `ref`; solo `reiniciar` (o el rechazo del
  servidor) la renueva explícitamente.
- El cliente coordina las solicitudes en `src/lib/lista-paginada.ts`: cada petición
  tiene generación; una respuesta de una generación anterior se descarta antes de
  tocar estado. Volver a una página ya servida mientras otra está en vuelo reutiliza
  lo servido, invalida la solicitud anterior y limpia `cargando`/`error`, de modo que
  una respuesta tardía no pisa filas ni totales.
- La referencia vence a los 30 min (`410 referencia_vencida`) o no corresponde a la
  consulta (`422 invalid_ref`); el cliente informa «La consulta se actualizó. Vuelve a
  la página 1.» y reinicia sin `ref`. Limitación asumida: editar/borrar filas existentes
  entre dos páginas puede moverlas con el offset; el corte estable cubre altas nuevas.

## Compatibilidad

- `GET /api/orders` sin `pagina` conserva `limit` por defecto 200/máximo 500, `cursor`/`before`,
  `nextCursor` y la forma de cada pedido; añade `total`/`totalGeneral` aditivos.
- `GET /api/orders/shipments` sin `pagina`/`limit` devuelve todos los envíos elegibles
  como antes (`orders`), con totales aditivos. `PATCH` no cambia.
- `GET /api/orders` con `pagina` y `cursor` a la vez responde 422. Query estricta.

## Pruebas

`tests/unit/paginacion-pedidos-envios.test.ts` (referencia, huella, pie, tamaños);
`tests/unit/lista-paginada.test.ts` (coordinador: A/B fuera de orden, reutilizar A,
filtros sin resucitar página 2, ref al retroceder y renovar al reiniciar, error/reintento
y referencia vencida);
`tests/postgres/pedidos-paginacion.test.ts` (551 pedidos, empates, búsqueda fuera del
primer bloque, filtros combinados, orden por las 7 columnas, inserción con `ref`,
referencias vencidas/inválidas y legado con cursor);
`tests/postgres/paginacion-envios.test.ts` (531 envíos, días y empates, filtros,
compatibilidad sin página, inserción con `ref`). Verificación focalizada en la ficha
de la rama; sin build ni suite global.
