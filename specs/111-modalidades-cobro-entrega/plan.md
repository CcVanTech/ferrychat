# Plan de conexión · C08–C09

## Puerta constitucional previa al diseño

Un negocio por instancia, lecturas `scoped()`, sin canal externo, inventario ni recálculo fiscal. Los datos internos no entran en la forma imprimible. No se despliega ningún control que aparente guardar. Las lecturas usan la organización de la sesión, nunca de un parámetro de la UI.

## Etapa 1 (sobre b180669) — preparación (cumplida)

1. Preparar Zod, modalidad efectiva, regla de despacho y proyección del pendiente interno usando 095. UI controlada, sin fetch ni estado persistido ficticio.
2. Preparar revalidación de la presentación interna: misma transacción que toma el bloqueo del pedido y lee la suma real de abonos activos después de bloquear; rechazo sin devolver cantidades. La etiqueta vigente sigue separada, sin lectura de saldos, y el transporte no permite cachear sus datos personales.

## Etapa 2 (sobre c43636c, 0049 integrada) — persistencia real (cumplida en local)

- **Modelo aditivo**: `business_setting.default_collection_mode` y `customer_order.collection_mode`, con restricciones de valores. `NULL` en el negocio significa sin configurar, `NULL` en un pedido significa legado (sin nuevas restricciones, no herencia dinámica). Guardar la modalidad efectiva al crear un pedido nuevo si el negocio ya configuró una; el `PATCH` sustituye explícitamente la copia y solo antes del despacho. Cambiar el valor predeterminado no rellena pedidos existentes. Decisión conservadora: un negocio nuevo sin configurar queda en `NULL`.
- **Responsabilidad**: `customer_order.collection_responsible_member_id` nullable, con FK que borra el enlace al salir el miembro (`ON DELETE SET NULL`) e índice por organización. Cualquier escritura/lectura valida membresía activa de la misma organización con `scoped()`. No se infiere del autor del abono ni del contacto. Listado interno derivado en `GET /api/orders/collection-alerts`, sin duplicar 095 ni crear cola, sin emitir si falta un responsable efectivo y sin añadir datos a SSE.
- **Conexión**: `PEDIDOS` y puertas vigentes de Ajustes/Pedidos/Envíos; sin modificar perfiles ni 098. Selector de negocio junto a Ajustes › Pagos (`/api/settings/payments/collection-mode`, `canConfigure` servidor) y selector de pedido en Cobro con persistencia real. `crearBorradorDePedido` copia la modalidad; la edición bloquea el pedido y admite cambios solo antes del despacho. `cambiarEnvios` integra la guarda dentro de su bloqueo estable (`FOR UPDATE`) y la consulta posterior de `totalAbonado`; un fallo aborta el lote con 409 `pago_anticipado_pendiente`. No se altera la ruta que marca «Entregado» ni se tocan stock, precios, impuestos o abonos.
- **Aviso interno de crédito**: `PATCH /api/orders/[id]/collection-responsible` valida miembro de la misma organización; el pendiente reutiliza la fecha civil de 095, el estado con cobro, el saldo real y la zona del negocio. Desaparece al liquidar, cancelar, reprogramar o salir de crédito. Sin responsable válido no se emite a otra persona.
- **Emisión futura** (fuera de esta activación): mantener `/api/orders/labels` logístico. Tras aprobación P8/PROV-03, definir operación separada, permiso, formato y auditoría; mantener en servidor una vista previa opaca de vida corta, ligada a organización, actor, pedido, modalidad, moneda y saldo. La emisión verifica acceso/consentimiento explícito y la huella vigente bajo bloqueo antes de producir el documento; un 409 no devuelve importes ni actualiza silenciosamente la vista previa. El diálogo del navegador, atrás/reintentos, caché y accesos directos no deben saltarse esa emisión. No se puede revocar papel que ya salió; mostrar ese límite.
- **Actualización y reversión**: `0050_busy_alex_wilder.sql` es aditiva sobre `0049`; probada alta limpia y upgrade `0049→0050` con pedidos, abonos previos y ajustes intactos. Para revertir, desactivar nuevos consumidores y conservar columnas; no borrar decisiones, abonos ni auditoría de operadores.

## Puerta constitucional tras la conexión

La persistencia local cumple aislamiento por negocio y cambios aditivos. El componente no actúa como autorización; las rutas nuevas usan las puertas vigentes (sesión, `PEDIDOS`, `canConfigure` solo para el ajuste del negocio). Pendientes de producto / siguientes etapas: E2E vivo con mocks y navegador, permisos efectivos de 098 sobre asignación y ajustes, auditoría de cambio de responsable, restringir o aclarar la relación contraentrega/retiro y formato/controles de impresión tras aprobar PROV-03.
