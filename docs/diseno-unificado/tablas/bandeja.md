# Bandeja FERRYCHAT: propuesta mix (para aprobar; nada programado)
Maqueta: `bandeja-propuesta.png`

| Zona | Viene de Vocero | Viene de Carlos | Se descarta |
|---|---|---|---|
| Lista de chats | Buscar cliente o chat | Todas / No leídas / Esperando, etapa, fijar, anuncio, tiempo de espera | Lista sin filtros de Vocero |
| Conversación | Acciones: Ofrecer producto, Pedir datos de entrega, Respuestas rápidas | Citas, reacciones, voz, audio, emoji, adjuntos, plantillas (ventana 24 h), reenviar, nota interna, pausar IA, buscar mensajes | Botón "Simular respuesta del cliente" y cambio de arquetipo del Laboratorio |
| Pestaña Ficha | Ficha del cliente, direcciones guardadas, etapa, atajos a Pipeline y Envíos | Notas del cliente, datos de contacto, eliminar conversación | Atajo suelto a Inventario |
| Pestaña Pedido | SKU y familia/subfamilia, IVA y total con IVA, combo, código promo, recordatorio de cobro | Buscar en catálogo, estados, descuento de stock, historial, cambios del pedido | Totales sin desglose de IVA |
| Pestaña Entrega | Formulario de dirección (calle, sector, ciudad, referencia, etiqueta) | Retiro o domicilio, nota del pedido | Caja de texto única como única opción |
| Pestaña Cobro | Estado de pago del cliente | Ya hecho: abonos, saldo, anular, referencia | Archivo de comprobante (no existe todavía) |

## Lo que necesita base de datos nueva (no es solo diseño)
Familia/subfamilia, promo y combo, direcciones guardadas y recordatorio de cobro. Se programarían por partes, con aviso a Carlos. IVA por artículo ya existe en Carlos.

## Orden propuesto de ventanas
1 Bandeja · 2 Inventario y Producto (IVA, familia, promo alimentan el pedido) · 3 Contactos (directorio, historial de compras, histórico de ventas) · 4 Pedidos y Envíos · 5 Pipeline · 6 Ajustes.

## Alerta de saldo pendiente (nuevo, pedido por Christian; marcas 1-4 en la maqueta)
| Dónde | Qué se ve |
|---|---|
| 1. Barra superior (todas las ventanas) | "2 saldos pendientes"; al pulsar, lista de esos pedidos |
| 2. Lista de chats | Chip rojo "Debe $45,30" en el cliente |
| 3. Conversación | Franja roja con pedido y saldo + botón "Registrar abono" |
| 4. Pedido / Cobro | Aviso "Falta cobrar", punto rojo en la pestaña Cobro y "Saldo" en el pie |

Regla propuesta: se activa cuando un pedido **Confirmado, Preparando o Entregado** tiene saldo mayor que cero (incluye los sin ningún abono); Borrador y Cancelado no alertan. Se apaga sola al completar el pago. Es interna: no envía mensajes al cliente.
Origen: el estado de pago viene de Vocero; los abonos y el saldo ya están hechos; la alerta es nueva (no requiere tabla nueva).

## Promociones y origen del cliente (maqueta: `pestanas.png`)
| Zona | Qué se ve | Viene de |
|---|---|---|
| Pedido | Código de descuento + Aplicar/Quitar, promos activas, subtotal · descuento · IVA · total | Vocero |
| Cobro | El mismo desglose del total | Nuevo |
| Ficha | Origen del cliente: Instagram, Facebook, TikTok, WhatsApp, otro | Nuevo (la red social en promos es de Vocero) |
| Pipeline › Promociones | Crear/editar código: % o dólares, red, productos, usos; conteo de clientes por red | Vocero; vigencia y límite de usos son nuevos |

Dónde vive: **Pipeline › Promociones**, como en la demo de Vocero. Necesita base de datos nueva (códigos, descuento en el pedido y origen del contacto). Regla propuesta: un código por pedido y el descuento se resta antes del IVA (confirmar con el contador).
