# Para Carlos: cambios de base de datos que vienen (FERRYCHAT)

Carlos: aprobé los diseños nuevos y los vamos a programar ventana por ventana, en la rama `ada/ferrychat-unificado` (solo local, nada subido todavía). Estos son los cambios en la base que van a hacer falta. Si alguno choca con algo tuyo, avísame antes.

Los nombres son tentativos; los definitivos irán en las migraciones.

| Ventana | Tabla | Campos | Para qué |
|---|---|---|---|
| Cobro (ya hecho) | `order_payment` (nueva) | pedido, monto, método, referencia, anulado | Abonos y saldo |
| Bandeja | `contact` | `origin` | De qué red social llegó |
| Bandeja / Contactos | `contact_address` (nueva) | contacto, etiqueta, calle, calle secundaria, número, sector, ciudad, referencia | Varias direcciones por cliente |
| Bandeja / Pedidos | `customer_order` | `payment_reminder_at`, `payment_reminder_note` | Recordatorio de cobro (interno, no envía nada) |
| Contactos | `contact` | cédula/RUC, correo, ciudad | Datos del cliente |
| Inventario | familia y subfamilia (nuevas) | nombre, padre, orden | Organizar el catálogo |
| Inventario | `product` | descripción, fecha de reposición | Ficha del artículo |
| Pipeline | `promo_code` (nueva) y sus productos | código, red, tipo, valor, vigencia, límite, estado | Códigos de descuento |
| Pipeline / Pedidos | `customer_order` | código aplicado, descuento | Un código por pedido, antes del IVA |
| Pedidos | `customer_order` | fecha de envío, estado de envío («en camino») | Despacho por día; no cambia tus estados del pedido |
| Ajustes | datos de la empresa | RUC, teléfono, ciudad, dirección | Remitente de etiquetas |
| Ajustes | permisos del miembro (nuevo) | permiso, permitido | Qué puede hacer un vendedor (hay que aplicarlo también en el servidor) |
| Ajustes | ajustes del negocio | formato de etiqueta, IVA por defecto, datos de transferencia, días para recordar cobro | Impresión y cobros |
| Laboratorio | `contact_segment` (nueva) | nombre, descripción, color, orden | Segmentos para clasificar clientes |
| Laboratorio | `contact` | `segment_id` (FK, al borrar el segmento queda NULL) | Segmento del cliente (migración 0048) |
| Laboratorio | `bulk_message` y `bulk_message_recipient` (nuevas) | título, texto, plantilla, simulado; por cliente: modo (texto_libre / plantilla / omitido) y texto ya personalizado | Historial de envíos masivos. En esta versión SIEMPRE simulado: no se llama a Meta |

Todo nuevo lleva `organization_id` y pasa por `scoped()`, como el resto de tu código.

Laboratorio: decisión de Christian (2026-12-17): lo puede usar cualquier Miembro, sin permiso aparte en Ajustes › Usuarios y permisos.
