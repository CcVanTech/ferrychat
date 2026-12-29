# Issue #14 · Registro de decisiones de producto

**23 de diciembre de 2026 · Rama de origen:** `feat/issue-14-tanda-1`. Respuestas del responsable del producto a las [15 recomendaciones](../../negocio/recomendaciones-issue-14.md). Este registro distingue intención de producto de comportamiento desplegado. [Plan](plan.md) · [Contrato propuesto](contrato-v1.md).

| Pregunta | Acuerdo | Qué cambia o se descarta |
|---|---|---|
| P1–2 | Campañas, Audiencias y Pruebas del asistente. Primero simulación. | No mezclar campañas con pruebas de IA ni cobros. |
| P3 | Base internacional configurable; Ecuador como primera configuración. | No fijar país, moneda, IVA o zona horaria en el código. |
| P4 | Habilitación comercial local por organización, seguida de activación del cliente. | Sustituye PROV-05 como objetivo. Sin servidor central, licencias ni dependencia de red. |
| P5 | Registrar devoluciones manuales sin borrar abonos. | Ampliar PROV-01: el aviso no prueba que se devolvió dinero. |
| P6 | Vigencia acotada, mejor beneficio económico por artículo sin acumulación, políticas visibles y costo unitario opcional. | No gana automáticamente la familia más específica. La oferta más ventajosa puede requerir autorización. |
| P7 | Descuento antes del impuesto por artículo, tarifas programables e histórico estable. | Cambiar la tarifa no cambia ventas pasadas. Validar reglas fiscales locales antes de publicar. |
| P8 | Modalidad configurable por negocio y pedido. | Mantener PROV-03 hasta aprobar el formato y controles de contraentrega. |
| P9 | Seguimiento, después avisos internos, después evaluar mensajes al cliente. | No enviar automáticamente en esta entrega. |
| P10 | Perfiles editables con permisos y auditoría. | PROV-02 sigue vigente hasta migrar las autorizaciones explícitas. |
| P11 | Minimización, cifrado selectivo y conservación de estadísticas permitidas. | Un ID estable no garantiza anonimato. No añadir ubicación para análisis. |
| P12–13 | Consentimiento, bajas, frecuencia, plantilla aplicable y vista previa fiel. | No sustituir mensajes silenciosamente ni prometer tarifas. |
| P14 | Varios segmentos manuales por contacto. | No limitarlo a uno ni automatizar reglas todavía. |
| P15 | Familias jerárquicas y categorías independientes opcionales; indicadores con periodo definido. | No duplicar jerarquías. Geofencing aplazado. |

**Por resolver en las ramas, no acuerdos cerrados:** política de costos por moneda e impuestos recuperables, redondeo fiscal, asignación de descuentos globales con topes, permisos iniciales exactos, retención legal y migración de instalaciones actuales. PROV-04 (origen) no cambia.

**ADR propuestos antes de implementar:** habilitación local y compatibilidad con el despacho; fotografía financiera y precedencia de descuentos; separación de identidad y estadísticas. Cada uno debe comparar alternativas y explicar migración, consecuencias y reversión.
