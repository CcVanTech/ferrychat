# Pedidos y Envíos: propuesta mix (para aprobar; nada programado)
Maqueta: `pedidos.png`

| Zona | De Vocero | De Carlos | Se descarta |
|---|---|---|---|
| Lista | Estado de pago (sin pagar / abono / completo), por enviar | Estados reales, filtros de fecha y estado, lista/tabla, repetir pedido | — |
| Detalle | Recordatorio de cobro, fecha de envío | Pasos Borrador→Entregado, stock, cambios, cancelar/deshacer, ver chat | — |
| Totales y cobro | IVA, código de descuento | Abonos y saldo (Fase 3b) | — |
| Envíos | Despacho por día, "en camino", etiquetas hoja A4 / sobre, frágil, vista previa | Retiro o domicilio, dirección del pedido | Buscar impresoras Bluetooth/USB dentro de la app (un navegador no puede: se usa el diálogo de impresión) |
| Alerta | — | Saldo pendiente | — |
Nuevo: tarjetas resumen, filtro "Con saldo", aviso al despachar un pedido que debe.

## Necesita base de datos nueva (tocar lo de Carlos; avisarle)
- Fecha de envío y estado "En camino".
- Dirección estructurada (misma tabla que Contactos).
- Descuento guardado en el pedido y códigos de promo (misma tabla que Bandeja).
- Recordatorio de cobro.
Ya existen en Carlos: pedidos, estados, líneas, IVA, retiro/domicilio, nota, historial; abonos hechos en la Fase 3b. Etiquetas no requieren tabla nueva.

## Por confirmar
¿"En camino" como estado del pedido o solo del envío (recomiendo solo del envío, para no romper los estados de Carlos)?
