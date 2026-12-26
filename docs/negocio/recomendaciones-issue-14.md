# Issue #14 — Preguntas y recomendaciones

> Actualización 23/12/2026: esta es la propuesta inicial. Consultar las [respuestas y decisiones](../contratos/issue-14/decisiones.md), el [contrato funcional](../contratos/issue-14/contrato-v1.md) y el [plan por ramas](../contratos/issue-14/plan.md).

**Fecha:** 22 de diciembre de 2026  
**Estado:** propuesta para revisión; las recomendaciones no sustituyen decisiones del negocio.

Este documento reúne las preguntas del issue #14 y recomendaciones para responderlas. Busca ayudar a decidir con equilibrio entre simplicidad operativa, seguridad, trazabilidad y capacidad de crecer a otros países.

## Resumen ejecutivo

1. Cerrar primero el circuito de contacto, oportunidad, pedido, cobro, despacho, entrega y devolución.
2. Mantener opcionales los módulos de IA y campañas.
3. Tratar con cuidado el dinero, los permisos y los datos personales.
4. Diseñar internacionalmente, empezando por Ecuador, sin codificar reglas fiscales universales.
5. Implementar campañas por etapas: primero simulación, luego envío real por canales oficiales.

## Preguntas y recomendaciones

### 1. ¿Para qué sirve el Laboratorio nuevo?

El Laboratorio existente prueba al asistente de IA con clientes simulados. El módulo nuevo agrupa contactos y prepara mensajes personalizados.

**Recomendación:** que el nuevo módulo resuelva campañas comerciales: promociones, recuperación de clientes inactivos y anuncios de reposición. Mantener los recordatorios de cobro como una función transaccional separada.

**Trade-off:** una herramienta completa de campañas tiene más valor comercial, pero implica más complejidad y riesgo. Empezar por segmentación, personalización, simulación e historial; añadir envíos reales después.

### 2. ¿Cómo se llaman los dos laboratorios?

**Recomendación:**

- Nuevo módulo: **Campañas**.
- Agrupaciones de contactos: **Audiencias**.
- Laboratorio actual de IA: **Pruebas del asistente**.

**Trade-off:** «Laboratorio» suena exploratorio, pero no explica la función. Los nombres propuestos son menos creativos y más claros para el equipo comercial.

### 3. ¿FerryChat es solo para Ecuador?

**Recomendación:** que el modelo sea internacionalizable y Ecuador sea una primera configuración comercial. Permitir configurar país, moneda, zona horaria, impuestos, identificación fiscal, prefijo telefónico y formatos.

**Trade-off:** enfocarse solo en Ecuador reduce trabajo inmediato; internacionalizar desde el modelo reduce refactorizaciones futuras. No equivale a implementar reglas fiscales de todos los países.

### 4. ¿Qué pasa con el asistente de IA?

**Recomendación:** que sea opcional. Mantener el comportamiento de instalaciones existentes y ocultarlo inicialmente en instalaciones nuevas. El dueño debe poder descubrirlo y habilitarlo en Ajustes. Mostrar el módulo y activar respuestas automáticas deben ser controles distintos.

**Trade-off:** una interfaz sin IA es más sencilla para algunos negocios; ocultarla demasiado reduce la visibilidad de una función diferenciadora.

### 5. ¿Qué pasa con los abonos si se cancela un pedido?

**Recomendación:** conservar los abonos y registrar la devolución por separado. No borrar el historial ni intentar devolver dinero automáticamente.

Estados sugeridos: sin devolución pendiente, devolución pendiente, devolución parcial y devuelto. Registrar importe, fecha, responsable y motivo.

**Trade-off:** el proceso manual exige intervención, pero conserva trazabilidad y evita prometer una integración bancaria inexistente.

### 6. ¿Cuándo consume un código de descuento?

**Recomendación:** consumirlo al confirmar el pedido, no al crear un borrador; liberarlo al cancelar; y considerar vigente el código hasta el final del día de vencimiento en la zona horaria del negocio. Un pedido confirmado debe conservar el descuento aplicado, aunque luego cambie la configuración del código.

**Trade-off:** confirmar el pedido resuelve competencia por el último uso, pero puede obligar a revisar el precio si otro vendedor consume el cupo primero. Consumir al crear el borrador deja cupos bloqueados por pedidos abandonados.

### 7. ¿El descuento se aplica antes o después del IVA?

**Recomendación:** calcular el descuento sobre los artículos elegibles antes de determinar el IVA, distribuyéndolo por artículo. Confirmar el tratamiento con un contador para cada jurisdicción.

**Trade-off:** el cálculo por artículo es más complejo, especialmente con productos sujetos a distintos impuestos y descuentos fijos, pero deja una base imponible más clara.

**Decisión pendiente:** no cerrar la regla contable sin validación profesional.

### 8. ¿Se cobra antes de enviar o al entregar?

**Recomendación:** elegir por pedido, con un valor predeterminado configurable por negocio:

- Pago anticipado: impedir despacho con saldo.
- Contraentrega: permitir despacho e indicar cuánto cobrar.
- Crédito: permitir despacho y fijar seguimiento de cobro.
- Pagado: derivarlo del saldo, no introducirlo como selección manual.

Imprimir instrucciones de cobro solo cuando la modalidad lo requiera y esté habilitada. No imprimir notas internas.

**Trade-off:** indicar el cobro en la etiqueta ayuda al repartidor, pero expone datos financieros y puede quedar desactualizado tras un abono.

### 9. ¿El recordatorio de cobro debe avisar a alguien?

**Recomendación:** avanzar por etapas: fecha y estado de seguimiento; después aviso interno al responsable y lista de vencidos; más adelante, comunicación al cliente con consentimiento y cumplimiento de las reglas de WhatsApp.

**Trade-off:** los avisos automáticos ahorran trabajo, pero un mensaje erróneo puede molestar al cliente o generar costos. Priorizar avisos internos.

### 10. ¿Qué permisos debe tener un vendedor?

**Recomendación:** roles predefinidos y permisos configurables por miembro, con valores seguros por defecto. El vendedor debería poder atender conversaciones, crear pedidos, registrar abonos y gestionar envíos. Dejar inicialmente restringidos anular abonos, registrar devoluciones, cambiar precios o existencias, crear promociones, ver resultados globales, exportar contactos, enviar campañas reales y cambiar permisos.

**Trade-off:** permisos finos aportan control, pero pueden ser difíciles de administrar. Reducir complejidad con perfiles como Vendedor, Supervisor, Bodega, Administrador y Personalizado.

Los permisos deben aplicarse en el servidor, no solo ocultando controles de la interfaz.

### 11. ¿Qué datos personales se requieren y cómo se exportan o eliminan?

**Recomendación:** minimizar la información obligatoria. La identificación fiscal es opcional; la dirección solo se exige para una entrega a domicilio. Exportar datos con permiso específico y auditoría.

Si hay una solicitud de eliminación y existen pedidos, evaluar anonimización o eliminación selectiva sin destruir automáticamente el historial comercial. Confirmar obligaciones de conservación con asesoría legal local.

**Trade-off:** conservar datos ayuda a la trazabilidad, pero aumenta la responsabilidad de protegerlos.

### 12. ¿A quién se puede escribir en masa?

**Recomendación:** solo a contactos con consentimiento para comunicaciones promocionales. Registrar cuándo y cómo se obtuvo; respetar bajas; limitar frecuencia; evitar duplicados y guardar historial.

Como punto de partida comercial, se puede proponer un máximo de dos campañas promocionales mensuales por contacto, configurable. Esto es una política sugerida, no un límite oficial de Meta.

**Trade-off:** la audiencia será menor, pero se reduce el riesgo de quejas, bloqueos y deterioro de la calidad del número.

### 13. ¿Qué ocurre fuera de la ventana de 24 horas?

**Recomendación:** usar la plantilla aprobada aplicable y mostrar al operador exactamente el mensaje que recibirá el cliente. Antes de confirmar, desglosar destinatarios elegibles, destinatarios que requieren plantilla, excluidos y costo estimado cuando haya una tarifa oficial verificable.

**Trade-off:** las plantillas limitan el contenido libre, pero ayudan a respetar las reglas del canal. No cambiar silenciosamente el texto personalizado por otro mensaje.

### 14. ¿Un cliente puede estar en varios segmentos?

**Recomendación:** sí. Empezar con varios segmentos manuales por cliente y una relación muchos-a-muchos. En una etapa posterior, añadir segmentos dinámicos por compras, actividad o ubicación.

**Trade-off:** un único segmento es más sencillo, pero obliga a elegir entre clasificaciones útiles. Los segmentos dinámicos automatizan trabajo, pero tienen mayor costo de implementación y explicación.

### 15. ¿Cómo se cuentan las cifras y se clasifican productos?

**Definiciones sugeridas:**

| Indicador | Definición |
|---|---|
| Por enviar | Domicilios confirmados o en preparación, aún no despachados |
| En camino | Envíos despachados y aún no entregados |
| Entregados hoy | Pedidos cuya entrega efectiva ocurrió hoy |
| Por cobrar | Saldo de pedidos no cancelados |
| Cobrado hoy | Abonos efectivos registrados hoy, descontando anulaciones según la política acordada |
| Tasa de cierre | Ganados / (ganados + perdidos), cerrados en el periodo |
| Canjes | Usos efectivos de códigos promocionales |
| Ventas por origen | Ventas atribuidas con una regla documentada de origen |

Usar la zona horaria de la organización para indicadores diarios.

**Clasificación:** mantener familias como clasificación jerárquica principal y categorías como dimensión opcional solo si aportan algo distinto. No borrar una estructura ya usada antes de confirmar su necesidad.

**Trade-off:** mantener ambas estructuras es flexible, pero puede duplicar el trabajo de catalogación. Ocultar la secundaria por defecto reduce la carga para negocios que no la usan.

## Orden sugerido de trabajo

| Prioridad | Trabajo | Motivo |
|---|---|---|
| P0 | Permisos, auditoría y devoluciones de abonos | Seguridad e integridad financiera |
| P0 | Confirmación contable de descuentos e impuestos | Evitar errores fiscales |
| P0 | Revisión final de Envíos y etiquetas | Cerrar la tanda actual |
| P1 | Modalidad de cobro por pedido | Alinear venta, despacho y cobro |
| P1 | Filtros por pago/saldo e indicadores | Ayudar a operar el negocio |
| P1 | Avisos internos de cobro | Seguimiento de cartera |
| P2 | Identificación fiscal y exportación | Administración y privacidad |
| P2 | Segmentos múltiples y campañas simuladas | Validar el flujo comercial |
| P3 | Campañas reales y segmentos automáticos | Más riesgo y complejidad |

## Decisiones que conviene confirmar primero

1. Mercado objetivo: internacionalizable, empezando por Ecuador.
2. Comportamiento de IA: opcional; preservar instalaciones actuales.
3. Devoluciones: manuales, registradas y trazables.
4. Cobro de domicilios: configurable por pedido.
5. Permisos: perfiles predefinidos, ampliables y validados en servidor.
6. Familias y categorías: familias principales, categorías opcionales.
7. Campañas: simulación antes de envío real.
8. Segmentos: varios por cliente.

Las reglas tributarias, de privacidad y de mensajería necesitan validación profesional antes de tratarse como decisiones definitivas.
