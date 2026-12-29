# 128 — IVA del artículo y cobro en la etiqueta

**Carril:** ligero (sin migración ni contrato publicado; `/api/inventory` y `/api/orders/labels` son API internas de la UI).

## Problema

El IVA era un texto libre que confundía «sin definir» con «sin IVA», y el precio
que paga el cliente quedaba escondido. Quien entrega un pedido contraentrega no
tenía en la etiqueta qué cobrar.

## IVA del artículo

- Un desplegable: **Sin definir** (inicial, `null`, no suma IVA), 15, 8, 5,
  0 % explícito y **Personalizado**. Solo este último muestra el campo: 0 a 100,
  hasta 2 decimales, con coma o punto.
- Reabrir no pierde datos. «Sin definir» no es exento ni 0 %.
- Alta y edición muestran precio base, IVA y precio final en vivo. El cálculo es
  el de siempre (`precioConIva`); pedidos, motor fiscal y datos no cambian.
- Lista y Tarjetas destacan el precio final, con base y tarifa debajo. Las
  columnas de la Tabla no cambian (se eligen ahí; Lista ya no ofrece columnas).
- Filtro: 15, 8, 5, 0 % explícito, sin definir y otra tarifa. La API acepta
  `iva=1500,800,500,0,sin,otro` (sustituye a `con`/`sin`).
- Visibilidad: sin permiso de precios, todo sigue oculto como antes.
- CSV: la cabecera dice la unidad. `iva_puntos_base` / `iva_bps` van en **puntos
  base** (15 % = 1500; es lo que se exporta). `iva` / `impuesto` van en
  **porcentaje** (`15`, `15 %`, `12,5`; 0 a 100, hasta 2 decimales); fuera de eso
  la fila se rechaza. Un archivo con las dos unidades se rechaza entero. `0` se
  conserva. Celda vacía: sin definir al crear; al actualizar no toca el valor, así
  que no puede volver a «sin definir». La vista previa muestra la tarifa en %.

## Cobro en la etiqueta (cierra PROV-03)

- Al imprimir, «Incluir instrucciones de cobro», apagada de inicio. En el
  navegador solo se guarda ese sí/no.
- Solo contraentrega con saldo > 0, descontando los abonos no anulados (el mismo
  saldo que Pedidos; las devoluciones solo existen en cancelados).
- Con **«Ver saldo en etiquetas de contraentrega»** (`etiquetas.ver_saldo`,
  requiere «Operar envíos»): «Cobrar al entregar · USD 75.00». Sin él:
  «Contraentrega · confirmar el cobro antes de entregar», y el importe no sale
  del servidor. Pagado, anticipado, crédito, sin modalidad o casilla apagada: nada.
- Decidido con el responsable (27/12/2026): lo traen Admin, Supervisor, Vendedor
  y Bodega; se retira por excepción. No abre importes en ningún otro sitio. En
  una instalación sin perfiles aplicados el saldo sale, como hoy los precios.
- Los perfiles personalizados y «Equipo (transitorio)» ya guardados no se
  modifican: hay que concederlo.
- Con la casilla encendida solo imprime el botón: relee los datos y, si
  cambiaron, los enseña y pide repetir. La impresión nativa saca el aviso
  genérico. No se puede revocar el papel ya impreso.

## No se hace

- Columnas nuevas, ajuste paralelo en Ajustes › Impresión ni auditoría de cada
  impresión.
- La vista previa opaca bajo bloqueo del plan de 111: releer antes de imprimir
  basta para el alcance aprobado.

## Constitution Check

Aislamiento: consultas con `scoped()`. Seguridad: el permiso se evalúa en el
servidor; sin logs de importes. Soberanía: sin dependencias. Idempotencia: solo
lecturas.

## Pruebas

`tests/unit/inventario-iva.test.ts`, `tests/unit/etiquetas-cobro.test.ts`,
`tests/postgres/envios.test.ts`, `tests/postgres/inventario-paginacion.test.ts`,
`pnpm e2e inventario-reposicion` y `pnpm e2e envios`.
