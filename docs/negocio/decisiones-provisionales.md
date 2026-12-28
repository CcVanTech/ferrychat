# Decisiones provisionales — issue #14

Registro histórico de la primera tanda. Las [decisiones del 23/12/2026](../contratos/issue-14/decisiones.md) definen el objetivo actualizado; no implican que ya se haya desplegado. Consultar el [plan por ramas](../contratos/issue-14/plan.md).

## Reglas provisionales

| ID | Regla | Tarea que la aplica | Pregunta del #14 | Quién la revisa | Qué cambia al responder | Estado |
|---|---|---|---|---|---|---|
| PROV-01 | Un pedido con abonos activos no puede volver a borrador. Cancelarlo sí se permite y muestra «Hay $X registrados; la devolución se hace por fuera»; no se devuelve automáticamente. | T2 | 5 | Carlos | Ajustar el diálogo y el comportamiento de cancelación/borrador según la respuesta. | Provisional |
| PROV-02 | Anular un abono solo puede hacerlo el dueño o el administrador. | T2 | 10 | Carlos | Ajustar quién puede anular abonos según la decisión de permisos. | Provisional |
| PROV-03 | La etiqueta no imprime la leyenda «cobrar al entregar». | T3 | 8 | Carlos | Cambiar la etiqueta según la respuesta sobre cómo y cuándo cobrar. | Cerrada por [128](../../specs/128-iva-y-cobro-en-etiquetas/spec.md): instrucción opcional al imprimir |
| PROV-04 | El origen del cliente usa la lista cerrada Instagram, Facebook, TikTok, WhatsApp y Otro; se prellena con el canal y el anuncio cuando existen. | T1 | Decisión de Christian en el #14; sin pregunta | Carlos | Revisar la lista y el prellenado si se aclara o cambia la decisión. | Provisional |
| PROV-05 | El agente de IA no cambia: queda como hoy. | Base común | 4 | Carlos | Cambiar solo si la respuesta define otro comportamiento para instalaciones existentes o nuevas. | Provisional |

## Aplazado hasta que respondan

| Tema | Pregunta | Qué NO se implementa por ahora |
|---|---|---|
| Avisos del recordatorio de cobro | 9 | El seguimiento interno de cobro YA existe (spec 095: fecha y nota). No se implementan avisos al vendedor ni al cliente cuando vence. |
| Reglas finales de códigos de descuento | 6 y 7 | Los códigos y la columna Promo YA están en la rama (spec 094, implementada). Lo aplazado es confirmar reglas de uso, vigencia y cálculo tributario; pueden cambiar al responder. |
| Clasificación única (familias vs categorías) | 15 | Familias recursivas, íconos y pantalla Organización YA están en la rama (specs 093 y 096). Lo aplazado es decidir si una clasificación reemplaza a la otra. |
| Contadores «Por enviar»/«Entregados hoy» y Resultados nuevos | 15 | No se añaden contadores ni cambios de métricas de Resultados dependientes de la respuesta. |
| Cédula/RUC y exportar contactos | 3, 10, 11 | No se añaden cédula/RUC ni exportación de contactos. |
| Permisos del Miembro | 10 | No se amplían ni configuran permisos del Miembro. |
| Laboratorio de segmentos | 1, 2, 12, 13, 14 | No se implementan segmentos, mensajes masivos ni su envío simulado o real. |

## Cómo se marca en el código

Cada lugar que aplique una regla provisional lleva el comentario `// PROVISIONAL PROV-xx`, para encontrarlo con grep y revisarlo al recibir respuesta.
