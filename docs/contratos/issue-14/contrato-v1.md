# Issue #14 · Contrato funcional v1

**Borrador verificable, 23/12/2026.** Define resultados esperados, no describe API ya publicada. [Decisiones](decisiones.md) · [Ramas](plan.md). Los detalles marcados como propuesta requieren revisión antes de implementar.

## C06 · Política de promociones para el vendedor

> Aplicamos el beneficio más alto disponible para cada artículo. Los descuentos no se suman sobre el mismo artículo. Una oferta de familia incluye sus subfamilias. Si el código no mejora el precio, conservamos la oferta actual y no consumimos el código.

Mostrar esta política al configurar promociones y junto a la vista previa del pedido. Explicar qué promoción ganó, cuánto ahorra y, si procede, por qué se descartó el código. No mostrar costos al cliente.

1. Evaluar vigencia en la zona del negocio, cupos, cliente, artículos, familias descendientes y categorías. La unión de inclusiones no duplica descuentos; una exclusión prevalece dentro de esa promoción. Inicio y fin obligatorios para nuevas campañas de precio. El último día está incluido.
2. Comparar importes efectivos, no porcentajes nominales. Puede ganar una oferta distinta por línea. **Propuesta de desempate:** conservar la automática si el código empata; luego producto directo, subfamilia más cercana, familia superior, categoría, catálogo e ID estable. No depender del orden de consulta.
3. Un código manual por pedido inicialmente. Para un descuento global, comparar alternativas completas válidas, respetando mínimos, límites y exclusiones, sin rebajar dos veces la misma base. No repartir un monto fijo entero a cada línea. El algoritmo de reparto y los casos de empate deben quedar fijados en la spec antes de programar.
4. Propuesta: un uso por cliente por defecto para códigos, configurable; automáticas repetibles salvo límite. Borrador no reserva. Revalidar al confirmar y consumir solo los beneficios aplicados, atómicamente. Cancelar libera el uso una vez; un reintento no duplica canjes. Si cambia el precio, pedir nueva confirmación.

| Prueba | Entrada | Resultado esperado antes de impuestos |
|---|---|---|
| P-01 | Artículo 100; familia 30 %, subfamilia 15 %, producto 10 % | 70; gana familia, no se acumula. |
| P-02 | Artículo 100; misma oferta 20 % por familia y categoría | 80, un solo descuento. |
| P-03 | Artículo 40; automática 20 %, código fijo 10 | 30; gana el código si cumple sus condiciones. |
| P-04 | Artículo 100; automática 25 %, código 20 % | 75; «El código no mejora la promoción actual. Ya ahorras 25». Sin canje manual. |
| P-05 | Dos pedidos compiten por el último cupo | Solo uno consume el cupo; el otro exige revisión. |
| P-06 | Dos líneas de 100 y 50 con ofertas distintas de 20 % y 10 % | 80 + 45 = 125. Ambas ofertas constan en el histórico. |

## C06b · Costo y margen bruto estimado

El operador autorizado registra costo unitario opcional por artículo. Comparar venta neta y costo en la misma moneda, unidad y base fiscal. **Vender por debajo del precio de lista es descuento; vender por debajo del costo es pérdida bruta.**

- Margen bruto estimado de línea = venta neta sin impuestos después de descuentos − costo unitario × cantidad. Porcentaje = margen / venta neta × 100; si la venta es cero, no mostrar porcentaje.
- Precio 100, costo 80 y promoción 30 % → venta 70, pérdida 10 por unidad. Avisar en configuración y confirmación; si la política exige autorización, bloquear hasta obtenerla y registrar responsable y motivo. No sustituir silenciosamente la oferta.
- Costo desconocido ≠ cero. Mostrar «Sin costo registrado» y cobertura del informe. No presentar el margen parcial como total ni como ganancia neta.
- Al confirmar, conservar costos y descuentos aplicados. Un cambio de costo posterior no altera el margen histórico. No exponer costos ni alertas internas a clientes, etiquetas, campañas, agentes ni usuarios sin permiso.

## C03 y C07 · Impuestos y configuración internacional

Respetar moneda y zona de la organización. Programar tarifas con inicio inclusivo y fin exclusivo, sin solapamientos para un mismo tratamiento. Diferenciar tarifa cero y exención. Descontar por línea antes del impuesto; calcular con precisión decimal y reconciliar redondeos.

**Prueba:** dos líneas de 100 y 50 con descuento del 10 %, gravadas respectivamente al 15 % y 0 %, dan bases 90 y 45, impuesto 13,50 y total 148,50. Al entrar en vigor el 18 %, una venta nueva equivalente da 151,20. La confirmada conserva 148,50, incluso al reimprimir o devolver; el borrador desactualizado requiere revisión. No rellenar históricos desconocidos con la tarifa o costo actual.

## C04 y C10 · Acceso

Solo la administración de la instancia cambia la habilitación comercial local. Si está apagada, ocultar el módulo incluso en Ajustes y bloquear acciones en servidor, incluidos despachos en segundo plano. Si está habilitado pero no activado, solo el responsable puede activarlo en Ajustes. El interruptor de respuestas automáticas sigue separado. Probar actualización de una instalación activa sin cortar su servicio por defecto. No cambiar códigos ni formas de `/api/bot/*` sin revisar y versionar el contrato cuando corresponda.

Perfiles editables con permisos explícitos para costos, precios, autorizaciones, abonos, devoluciones, exportaciones, campañas y administración. Comprobar permisos y organización en servidor. Una petición directa no debe eludir la UI. Auditar excepciones sin copiar datos sensibles.

## C05, C08 y C09 · Cobro

Con 50 abonados al cancelar, registrar 50 por devolver. Una devolución manual de 20 deja 30 pendientes; reintentar no duplica, devolver 31 se rechaza. No borrar abonos ni ejecutar transferencias. Con abonos activos no se vuelve a borrador.

Modalidad predeterminada editable por pedido: anticipado bloquea despacho con saldo; crédito permite despacho y seguimiento; contraentrega solo imprime el saldo vigente si se autorizó expresamente. Nunca imprimir notas internas. Si cambia el saldo, invalidar la vista previa. Avisos internos al responsable, sin WhatsApp automático.

## C11 y C15 · Privacidad y resultados

Antes y después de eliminar identificadores, conciliar conteos e importes agregados permitidos. Revisar direcciones copiadas, mensajes, medios, exportaciones y respaldos. Un ID enlazable sigue siendo seudónimo. No garantizar métricas individuales incompatibles con borrado efectivo. Cifrar campos sensibles y restringir acceso y exportación.

«Por enviar» excluye retiros y despachados; «Entregados hoy» usa entrega efectiva, no creación. Cierre = ganados / (ganados + perdidos) cerrados en el periodo; sin cierres mostrar «Sin datos». Distinguir canjes activos, abonos y ventas; documentar origen y periodo. Pipeline: probar filtros de pago y saldo con varios pedidos por contacto, sin duplicar tratos.

## C01–02 y C12–14 · Campañas

Audiencias manuales múltiples. Si un contacto coincide en dos segmentos, aparece una vez. Excluir bajas, falta de consentimiento válido o exceso de frecuencia. Fuera de ventana, mostrar plantilla aprobada o marcar omitido. La vista previa coincide con el historial simulado. No emitir mensajes reales ni mezclar con Pruebas del asistente.
