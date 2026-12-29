# 094 — Códigos de descuento en pedidos

- **Rama**: `feat/094-codigos-de-descuento` · **Base de referencia**: `feat/issue-14-tanda-1` @ `75df5af`
- **Fecha**: 2026-12-21 · **Estado**: implementado en la rama `feat/issue-14-tanda-1`; reglas finales pendientes de las preguntas 6 y 7
- **Entrada**: issue #14, códigos y columna Promo; PR #11 local @ `bd681ee` como referencia, no como implementación.
- **Carril constitucional**: ciclo completo, porque promociones, canjes e histórico requieren persistencia nueva. Esta entrega cubre solo `specify`; no autoriza `plan`, `tasks` ni `implement`.

## Escenarios de usuario y pruebas

### HU-1 — Configurar a qué aplica un código (P1)

Como dueño o administrador, quiero publicar un código con descuento, alcance, vigencia y cupo para que el equipo pueda aplicarlo sin decidir excepciones de memoria.

**Prueba independiente**: en Pipeline → Promociones, configurar un porcentaje para todo el catálogo y un monto fijo para productos y ramas seleccionados. Comprobar que el personal sin rol de administración no puede cambiar esas reglas.

1. **Dado** un código para todo el catálogo, **cuando** se agrega un producto al catálogo, **entonces** queda cubierto sin editar la promoción.
2. **Dado** un código que selecciona un nodo intermedio y un producto por separado, **cuando** se agrega un producto a un descendiente profundo, **entonces** el nuevo producto queda cubierto; un hermano fuera de la rama no, salvo por selección directa.
3. **Dado** un código publicado en Instagram y un cliente atendido por WhatsApp, **cuando** se usa un código válido, **entonces** el canal no impide el descuento ni se sobrescribe el origen observado.

### HU-2 — Revisar y confirmar el precio en el pedido (P1)

Como persona que puede editar el pedido, quiero aplicar o quitar el código en borrador y ver el total antes de comprometerlo.

**Prueba independiente**: usar una promoción ya configurada en un borrador con líneas de distintas tasas de IVA; aplicar, quitar y confirmar verificando los importes y el cupo.

1. **Dado** un producto elegible por varias reglas del mismo código, **cuando** se aplica, **entonces** su base cuenta una sola vez y el pedido muestra subtotal, descuento, IVA y total. La vista previa no consume cupo.
2. **Dado** un código fijo en MXN y un pedido en USD, **cuando** se intenta aplicar, **entonces** se explica la incompatibilidad sin convertir ni alterar el pedido.
3. **Dada** una vista previa válida, **cuando** antes de confirmar vence el código, se agota el cupo o cambia materialmente el cálculo, **entonces** el pedido sigue en borrador, explica el cambio y requiere revisión; nunca confirma en silencio con otro total ni descarta el código automáticamente para vender a precio completo.

### HU-3 — Recuperar cupo sin falsear cobros ni histórico (P1)

Como responsable de pedidos, quiero que un canje siga el estado real del pedido sin duplicarse ni confundirse con un reembolso.

**Prueba independiente**: confirmar con el último uso, reintentar, cancelar o devolver a borrador según los permisos y el estado, y verificar qué conserva el histórico.

1. **Dado** un único cupo y dos pedidos que confirman a la vez, **cuando** ambos intentan usarlo, **entonces** solo uno canjea y el otro recibe un motivo revisable. Repetir la confirmación ganadora no suma otro uso.
2. **Dado** un canje activo, **cuando** se cancela o vuelve a borrador mediante una operación admitida, **entonces** se devuelve una sola vez el cupo y se conserva el registro histórico. Si la transición se rechaza, no cambia nada.
3. **Dado** un pedido con abonos activos, **cuando** se intenta volver a borrador, **entonces** se mantiene el bloqueo de Cobro. Si se admite cancelar, se mantiene el aviso de abonos registrados y no se dispara ningún reembolso.

### HU-4 — Consultar promos activas por producto (P2)

Como persona que consulta inventario, quiero ver la columna **Promo** para saber qué códigos podrían corresponder, sin que la lista cambie el precio del pedido.

**Prueba independiente**: abrir Inventario con promociones vigentes, vencidas y agotadas sobre el mismo producto.

1. **Dado** un producto cubierto por dos códigos vigentes con cupo y uno agotado, **cuando** se consulta su fila, **entonces** solo se informa sobre los vigentes con cupo, sin duplicar un código por reglas solapadas. Añadir el producto al pedido no aplica ninguno.

### Bordes a validar

- Borrador vacío, sin coincidencias, con líneas gratuitas o con elegibilidad que cambia al editar cantidades, productos o familias.
- Monto fijo igual, menor o mayor que el subtotal elegible; porcentaje en un punto de medio centavo; orden de líneas y empate de residuos; IVA mixto incluyendo tasa cero; límites de valores y moneda.
- Instantes de inicio y vencimiento, cupo en cero o último uso, concurrencia con una pausa, un cambio de alcance, un traslado de familia o una cancelación; reintentos de la misma transición.
- Cambio de la moneda configurada, permiso revocado, bandera apagada y recursos de otra organización.

## Requisitos

### Requisitos funcionales

- **RF-01 — Administración y aislamiento.** Solo dueño y administrador administran las promociones de su organización en Pipeline → Promociones. Se puede crear y consultar un código con tipo, valor, alcance, estado, vigencia y cupo; las reglas de edición o baja están en **A-05**. Los códigos, su configuración y sus efectos están aislados por organización.
- **RF-02 — Elegibilidad.** Un código cubre todo el catálogo o una selección de productos, nodos del árbol, o ambos. Seleccionar un nodo incluye el nodo mismo y todos sus descendientes vigentes, a cualquier profundidad y sin depender del orden del árbol. El alcance se evalúa con las asignaciones actuales al previsualizar y al confirmar: incorpora altas posteriores y, para futuros canjes, refleja movimientos de producto o rama. No incluye ancestros ni ramas hermanas por inferencia. La unión de alcances no multiplica el descuento.
- **RF-03 — Borrador y feedback.** Quien puede editar ese pedido puede aplicar o quitar un código en borrador. Solo uno a la vez; no se combina con otros códigos ni se autoaplica. Mostrar código aplicado, subtotal previo al IVA, descuento, IVA y total; explicar por qué un código no existe para el negocio, está no vigente o agotado, no tiene líneas elegibles o usa otra moneda. Aplicar, actualizar o quitar la vista previa no reserva ni consume cupo.
- **RF-04 — Moneda y descuento.** Un código es un porcentaje o un monto fijo. El fijo identifica su moneda y solo se acepta si coincide con la moneda del pedido, sin FX ni reinterpretación al cambiar la configuración del negocio. Ninguna línea se descuenta por encima de su base; las no elegibles no reciben descuento. El descuento total equivale exactamente a la suma repartida en unidades menores entre líneas elegibles, sin perder centavos. Cada línea calcula su IVA a su propia tasa sobre su base ya descontada; el total suma esas bases netas y sus impuestos. Política concreta pendiente en **A-03/A-04**.
- **RF-05 — Confirmación revisable.** Al confirmar, revalidar vigencia, estado, cupo, moneda y alcance del código, y contrastar el resultado con el que revisó el operador. La pérdida de validez o un cambio en la elegibilidad de las líneas, el descuento, su reparto, el IVA o el total exige aviso, nueva vista del resultado y acción explícita para confirmar lo revisado o quitar el código. Si no es válido, no se puede confirmar con él. Un intento rechazado no canjea ni confirma.
- **RF-06 — Canje y cupo.** Confirmar el pedido y registrar su canje forman una única operación transaccional, junto con los efectos que ya exige la confirmación del pedido. No se confirma sin el canje esperado, ni queda canje si falla confirmar. No hay sobrecupo con pedidos concurrentes ni doble canje al reintentar. Cada pedido confirmado con código ocupa un uso mientras su canje esté activo.
- **RF-07 — Reversión y abonos.** Una cancelación o vuelta a borrador admitida devuelve el uso activo como parte de la misma operación, una vez. Cancelar un borrador sin canje no devuelve cupo. No se agregan transiciones: se conservan las restricciones del pedido, incluyendo la protección de abonos de [090](../090-cobro-y-abonos/spec.md) (también al reabrir un cancelado), su aviso de cancelación y los permisos existentes. Devolver cupo no anula ni devuelve dinero. Una nueva confirmación requiere validar de nuevo y, si se usa código, obtener un nuevo canje.
- **RF-08 — Histórico.** El pedido conserva el código aplicado, la moneda y los importes confirmados —incluido el desglose de descuento e IVA—, aun después de revertir el canje. Consultar histórico no recalcula a partir de precios, reglas, tasas o familias actuales; tampoco cambia un canje histórico por editar o retirar una promoción. Si se reabre y confirma de nuevo, no reescribe el resultado histórico de la confirmación anterior.
- **RF-09 — Trazabilidad de publicación.** La red social identifica dónde se publicó el código; se consulta separada del origen observado del cliente, conversación o anuncio. No restringe elegibilidad, no infiere ni corrige origen y no exige conectar una red. El alcance del registro de eventos queda en **A-06**.
- **RF-10 — Columna Promo.** Inventario ofrece una indicación por producto de los códigos activos y vigentes que lo cubren y tienen cupo en ese momento, sin garantizar disponibilidad al confirmar. No reserva cupo, no modifica precios y no elige ni aplica códigos cuando coinciden varios.
- **RF-11 — Bandera y permisos.** Con Pedidos apagado, no se muestran ni se pueden operar las superficies de promociones, aplicación ni columna Promo; el acceso directo a sus superficies deshabilitadas devuelve no encontrado (404). Con Pedidos habilitado se respetan los permisos anteriores también al ejecutar acciones directamente, no solo al mostrar controles. No se modifican permisos de pedidos ni la operación de pedidos sin código.

### Entidades de negocio

- **Promoción**: código del negocio, tipo y valor, moneda si es fija, selección de alcance, estado, vigencia, cupo y red de publicación.
- **Árbol de familias y productos**: nodos y relaciones de pertenencia que determinan el alcance actual; distintos de los hechos de un pedido confirmado.
- **Vista previa**: cotización revisable de un borrador con código; no es un canje ni una reserva.
- **Canje**: uso ligado a una confirmación, con estado de uso activo o liberado y desglose monetario histórico por línea.

## Criterios de éxito

- **CE-01**: en todos los casos de elegibilidad del [plan de pruebas](pruebas.md), incluyendo rama de cinco niveles y altas posteriores, las líneas previstas coinciden y ninguna se descuenta más de una vez por solapamiento.
- **CE-02**: en todos los casos de precio e IVA del plan se conserva cada unidad menor: sumas de descuentos e impuestos cuadran, las líneas no cubiertas quedan intactas y no hay conversiones.
- **CE-03**: para un único cupo y dos confirmaciones válidas simultáneas hay exactamente un uso activo; al reintentar confirmaciones o reversiones no aparecen usos ni liberaciones duplicadas.
- **CE-04**: cada cambio material probado exige revisión sin efectos parciales; cada reversión válida devuelve exactamente el uso que existía y ninguna alteración de la promo cambia un importe confirmado.
- **CE-05**: todas las operaciones de la matriz de roles, aislamiento y bandera resultan en el acceso o rechazo previsto; la columna Promo produce cero aplicaciones automáticas.

## Dependencias y decisiones pendientes

**Contrato requerido de Familias (093, aún en implementación).** Promociones necesita poder identificar, dentro de su organización, cualquier nodo seleccionable de forma estable, resolver su pertenencia y cierre de descendencia sin límite artificial de profundidad, y evaluar las asignaciones de productos con una vista coherente del árbol en cada operación. El contrato debe resistir reordenamientos, altas y traslados; un cambio concurrente no puede mezclar partes de dos jerarquías en un mismo resultado. No se exige una interfaz ni un modelo interno particular. Acordar con Familias el tratamiento de nodos archivados o eliminados y sus referencias antes de cerrar el diseño. No se sustituye por una lista de hijos precalculada ni se da la dependencia por entregada.

**Recomendaciones para revisión (no vigentes).** Producto decide A-01, A-02 y A-04 a A-07; Producto y responsable fiscal revisan A-03. Los resultados de ejemplo sujetos a estas reglas no fijan política.

| ID | Por decidir | Recomendación para revisar |
| --- | --- | --- |
| A-01 | Zona, precisión, inicio/cierre inclusivo e instante decisivo. | Usar zona del negocio explícita, inicio incluido y fin excluido; si la UI pide último día inclusivo, traducirlo al comienzo del siguiente día local. Evaluar contra un único instante de confirmación transaccional. Validar cambio de día y horario de verano. |
| A-02 | Formato, normalización, unicidad/reutilización, vigencia abierta, cupo sin tope, precisión y máximos de código, selección, monto, porcentaje y usos. | Código único por negocio tras normalizar, no reutilizar textos históricos sin una regla explícita, porcentaje positivo no mayor al 100 % y límites visibles; permitir vigencia abierta o sin tope solo si se acuerda su significado. |
| A-03 | Redondeo exacto de porcentaje e IVA, y desempates de centavos. | Calcular una sola meta de descuento sobre el subtotal elegible; para porcentaje redondear a la unidad menor más cercana, con mitades hacia arriba. Repartir proporcionalmente: tomar partes enteras y distribuir las unidades restantes por mayor residuo sin exceder bases, con desempate mediante un orden de línea estable por confirmar. Calcular IVA sobre la base neta por línea y confirmar con el responsable fiscal su redondeo (ejemplos: mitades hacia arriba). No usar el orden visual como desempate. |
| A-04 | Monto fijo superior a la base elegible; tratamiento de un descuento efectivo de cero. | Limitar el fijo a la base elegible; no canjear una vista sin beneficio (líneas de base cero o porcentaje que redondea a cero). No confundir tasa de IVA cero con base elegible cero. |
| A-05 | Pausar, reactivar, archivar/borrar, editar código o valor tras el primer uso y reducir el cupo por debajo de usos activos. | Preferir pausa/archivo a borrado si hay historial, evitar reasignar el código usado y no aceptar cupo por debajo de usos activos. Revisar también qué pasa si se archiva una familia seleccionada. En todos los casos rige RF-08. |
| A-06 | Campos, actores, momentos, acceso y retención de trazabilidad adicional (p. ej. si se congela la red de publicación al canjear). | Conservar el mínimo operativo de cambios, canjes y liberaciones; no registrar datos de clientes adicionales por defecto ni añadir métricas. |
| A-07 | Código al reabrir, presentación cuando coinciden varias promos y despliegue. | Si se conserva el código en un borrador reabierto, que sea solo una propuesta para revisar, no un canje activo. Si varias promos coinciden, indicar que hay varias sin ordenar por «mejor» salvo acuerdo. Preferir la bandera existente de Pedidos; decidir en `plan` si hace falta una separación adicional y cómo tratar borradores al reactivar. |

### Contraste con PR #11 (solo lectura local)

- `bd681ee`, `docs/diseno-unificado/tablas/{bandeja,pipeline,inventario,pedidos}.md`: referencian Pipeline → Promociones, aplicar/quitar, red, código único por pedido y descuento antes de IVA. No se adoptan analítica por red, combos, etiquetas ni capturas como requisito. «Dólares» en la propuesta pasa a moneda explícita del fijo, no a USD universal.
- `bd681ee`, `tests/unit/promos.test.ts`: ejemplos de 10 % sobre bases `2 960` y `4 440` (descuentos `296` y `444`), fijo `500`, exceso sobre el subtotal y selección producto/familia sin duplicar. Como contraste, las muestras de familias no prueban 4+ niveles con orden adverso; la referencia redondea porcentajes por línea y concentra remanente fijo en la última línea positiva. No se presume que eso conserve cada centavo: el caso `100 / 1 / 1` con fijo `101` separa ambas políticas. Aquí mandan RF-02/RF-04 y la revisión de A-03/A-04, no el código del PR.

### Fuera de alcance

Combos (#8), stacking, aplicación automática, métricas de promociones, atribución nueva, publicación en redes, automatizaciones del agente, checkout público, FX, devoluciones de dinero y T3 (#18: envíos/etiquetas). Sin cambios a contratos públicos acordados en esta fase. No se copian código, migraciones, pruebas ejecutables ni demos del PR #11.
