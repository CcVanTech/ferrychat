# FERRYCHAT: diseño unificado aplicado sobre la base de Carlos (detalle por ventana)

Resumen del trabajo del PR #11 (rama `ada/ferrychat-unificado`). Todo es adición sobre tu código; no se tocó `main`. Las capturas usan **datos ficticios** (base aparte, nombres y teléfonos inventados). Maquetas y tablas por ventana: `docs/diseno-unificado/`.

**Nuevo (aprobado por Christian):** Laboratorio de segmentos y mensajes personalizados, en modo SIMULADO (sección 7).

Base común: `AGENTE` off por defecto (UI del agente oculta, sin borrar código), tema slate + verde azulado, Public Sans, letra mínima 12 px. Modo de prueba con `scripts/simulador-whatsapp.mjs` (nada llega a WhatsApp real).

## 1. Bandeja
![Bandeja](IMG/01-bandeja.jpg)
- **Qué cambió:** barra superior con pestañas y menú «Más»; alerta de saldo pendiente con «Registrar abono»; panel del cliente con pestañas Ficha, Pedido, Entrega y Cobro; origen del cliente (Instagram, Facebook, TikTok, WhatsApp, otro); varias direcciones por cliente; recordatorio de cobro (interno, no envía); filtros Todas / No leídas / Esperando; fijar chats, citar, reaccionar, emojis.
- **Decisiones:** el recordatorio de cobro no envía nada (enviarlo por WhatsApp exigiría plantilla aprobada). La ventana de 24 h y las plantillas siguen siendo tuyas.
- **Base de datos:** `contact.origin`, `contact_address` (0041), `order_payment` (0040), recordatorio en `customer_order`.

## 2. Inventario y Organización
![Inventario](IMG/02-inventario.jpg)
![Organización](IMG/03-inventario-organizacion.jpg)
- **Qué cambió:** pestañas Inventario | Organización | Movimiento | Alerta. Tabla con familia › subfamilia, stock/mín., precio sin IVA y con IVA, promo y estado; filtros y buscador. **Organización en 4 columnas** (Familias, Subfamilias, Categorías, Ítems): elegir una filtra las siguientes y los ítems; se crea, edita y elimina desde ahí.
- **Decisiones:** familias de dos niveles aparte de las categorías (que ya existían: `inventory_category`, sin cambios). Eliminar una familia pide a dónde mover los productos; nunca borra productos.
- **Base de datos:** `inventory_family`, `inventory_item.family_id`, `description`, `restock_date` (0042).

## 3. Contactos
![Contactos](IMG/04-contactos.jpg)
- **Qué cambió:** directorio con cédula/RUC, teléfono, ciudad, origen, pedidos y saldo; ficha con direcciones; Historial de compras; Histórico de ventas; filtros y exportar.
- **Base de datos:** datos de ficha en `contact` y `contact_address` (0043).

## 4. Pedidos y Envíos
![Pedidos](IMG/05-pedidos.jpg)
![Envíos y etiquetas](IMG/06-envios-etiquetas.jpg)
- **Qué cambió:** lista con estado, entrega y pago (abonos y saldo); despacho por día; estado de envío «En camino»; etiquetas imprimibles A4 (4 a 16 por hoja) o térmicas 10×15, con «Cobrar al entregar» si hay saldo.
- **Decisiones:** el estado de envío es aparte de tus estados del pedido (no los cambia). El remitente de la etiqueta sale de Ajustes › Empresa.
- **Base de datos:** `customer_order.ship_date`, `shipment_state` (0044).

## 5. Pipeline, Promociones y Resultados
![Pipeline](IMG/07-pipeline.jpg)
![Promociones](IMG/08-promociones.jpg)
![Promoción por familia](IMG/09-promocion-por-familia.jpg)
![Resultados](IMG/10-resultados.jpg)
- **Qué cambió:** tablero con filtros (prioridad, origen, pago, «con saldo»), totales, «Nuevo trato» y color por columna; Promociones: códigos de descuento por red social, % o monto, vigencia y límite de usos, «Aplica a»: todo el catálogo, productos (con buscador) o familia/subfamilia; Resultados con origen por red y canjes por código.
- **Decisiones:** un código por pedido, un solo valor; el descuento se resta antes del IVA. Marcar una familia incluye sus subfamilias al calcular (no se guardan expandidas). Los colores de columna salen de la posición y el tipo de etapa (sin columna nueva).
- **Base de datos:** `promo_code`, `promo_code_item` y campos en `customer_order` (0045); `promo_code_family` (0047).

## 6. Ajustes
![Empresa y marca](IMG/11-ajustes-empresa-marca.jpg)
![Usuarios y permisos](IMG/12-ajustes-usuarios-permisos.jpg)
![Etapas](IMG/13-ajustes-etapas.jpg)
![Pagos](IMG/14-ajustes-pagos.jpg)
![Impresión](IMG/15-ajustes-impresion.jpg)
- **Qué cambió:** organización Negocio / Canales / Mensajes; Empresa y marca; Usuarios y permisos del Miembro; Etapas del pipeline editables; Pagos e impuestos (formas de pago, IVA por defecto, datos de transferencia, días de recordatorio); Impresión y etiquetas.
- **Base de datos:** `business_setting` (0046).

## 7. Laboratorio (menú «Más»)
![Laboratorio](IMG/16-laboratorio.jpg)
- **Qué hace:** segmentos de clientes (ej. «Comprador decidido») con color y descripción (crear, editar, eliminar); al elegir un segmento aparece la lista de sus clientes (buscador, marcar todos/ninguno, cambiar el segmento de cada uno) y un recuadro para escribir UN mensaje con `{nombre}`, `{primer_nombre}`, `{ciudad}`, `{segmento}`, con vista previa por cliente. Muestra cuántos están dentro de las 24 h (texto libre) y cuántos fuera (solo plantilla aprobada por Meta) y deja elegir la plantilla.
- **SIMULADO:** el botón «Enviar» solo registra el envío y el texto ya personalizado de cada cliente (historial). **No llama a Meta**; el envío real queda pendiente de que Christian y Carlos lo activen.
- **Decisiones:** (a) este es el «Laboratorio» del menú «Más»; el de Carlos (`/lab`, pruebas del agente de IA) pasa a «Agente › Pruebas» y sigue oculto tras `AGENTE`, sin borrar código. (b) Fuera de 24 h sin plantilla elegida el cliente queda «omitido» (no recibiría nada). (c) La ventana se calcula con el último mensaje entrante de sus conversaciones de WhatsApp.
- **Base de datos (migración 0048):** tablas `contact_segment`, `bulk_message`, `bulk_message_recipient`; columna `contact.segment_id` (FK, al borrar el segmento queda NULL; no se borra ningún cliente).
- **Sin permiso especial:** cualquier miembro puede usarlo (decisión abierta si debe ser permiso del Miembro, como Anular abonos).
- **No probado:** envío real por WhatsApp (no existe aún), plantillas reales sincronizadas con Meta, y clientes de Instagram/Messenger/TikTok (la lista usa la ventana de WhatsApp).

## Permisos del Miembro (aplicados en el servidor)
Anular abonos, cambiar precios e inventario, crear códigos, ver resultados/ventas y entrar a Ajustes. Owner y admin siempre pueden; el Miembro solo si se activa en Ajustes › Usuarios y permisos. Probado con una cuenta Miembro: 403 sin permiso, 200 con él.

## Migraciones 0040 a 0048 (requieren tu revisión)
0040 `order_payment` · 0041 `contact_address`, `contact.origin`, recordatorio · 0042 familias y datos de producto · 0043 ficha del contacto · 0044 envío · 0045 códigos de descuento · 0046 `business_setting` · **0047 `promo_code_family`** · **0048 Laboratorio** (`contact_segment`, `bulk_message`, `bulk_message_recipient`, `contact.segment_id`).

## Banderas
`AGENTE` (off por defecto; `AGENTE=on` devuelve toda la UI del agente: menús, Ajustes › IA, `/agent`, `/lab`, `/onboarding`). `PEDIDOS` sigue como estaba.

## Qué no está probado
- Adjuntar archivo en la Bandeja y notas de voz.
- Impresión real de etiquetas (solo la vista previa a tamaño real).
- Guardar los formularios de Pagos y Etiquetas desde su botón; datos de transferencia en el cobro.
- Anular un abono con el permiso activado; Resultados › Exportar y rangos; editar un código existente desde la interfaz.
- Editar o eliminar una categoría desde la nueva pantalla de Organización.
- Ningún WhatsApp real conectado.

## Pendiente
Envío real de mensajes masivos (hoy simulado): requiere decidir el proveedor de WhatsApp y plantillas aprobadas.

## Pregunta abierta
¿Quién será el proveedor de WhatsApp (coexistencia con el teléfono)? Detalle en `docs/diseno-unificado/PARA-CONECTAR-WHATSAPP.md`.

Relacionado: PR #11 (no mergear hasta que Christian y Carlos lo acuerden).
