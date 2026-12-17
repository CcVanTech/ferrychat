# Inventario y Producto: propuesta mix (para aprobar; nada programado)
Maqueta: `inventario.png`

| Zona | De Vocero | De Carlos | Se descarta |
|---|---|---|---|
| Artículos | Filtros familia/subfamilia/categoría, solo stock bajo, PVP c/IVA | Importar/exportar CSV, vista tabla/tarjetas, activos/inactivos, selección múltiple, filtro IVA | Riel de filtros lateral (pasa a chips arriba) |
| Editar producto | SKU, unidad, familia/subfamilia/categoría, IVA sí/no + tarifa + PVP, descripción | Foto/icono, activar/desactivar, eliminar, stock mínimo; stock se cambia solo por ajuste | Editar el stock directo en el formulario (🔒) |
| Organización | Familias y subfamilias | Categorías con orden, icono y reasignación al borrar | Listas sueltas sin conteo |
| Movimientos | Entrada / salida / ajuste, búsqueda | Saldo por movimiento, motivo, pedido ligado, exportar, ajuste sin duplicar | — |
| Alertas | Pestaña de stock bajo y agotados, reponer con fecha | Disponibilidad (stock bajo/agotado) | — |
| Promoción en el producto | Promos por producto (SKUs) | — | — |

## Necesita base de datos nueva (tocar lo de Carlos; avisarle)
- Familia y subfamilia (hoy Carlos solo tiene categorías planas).
- Descripción del artículo.
- Promociones y su relación con productos (la misma tabla que la Bandeja).
- Fecha de reposición.
Ya existen en Carlos: SKU, unidad, precio en centavos, IVA por artículo, stock, mínimo, categoría, movimientos, fotos. El PVP se calcula, no se guarda.

## Por confirmar
Stock solo por ajuste (recomendado) · precio se escribe sin IVA (Vocero) · quién ve y edita costos.
