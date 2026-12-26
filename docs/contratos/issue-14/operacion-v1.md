# Issue #14 · Anexo v1: listas, tarjetas y lotes

[Plan por ramas](plan.md) · [Contrato funcional](contrato-v1.md) · 23/12/2026

Propuesta del responsable de producto. Los datos de partida son observaciones aportadas, no pruebas repetidas. Cada rama registrará su medición, decisiones y evidencia con la [plantilla](plantilla-rama.md).

## O5 · Revisión de capturas (1.5)

Generar una hoja HTML local en `docs/evidencia/` con miniaturas enlazadas al original, pantalla, ancho, tema, estado y marca de revisión (pendiente, conforme o incidencia). No versionar capturas. Comparar Pedidos, Envíos e Inventario a dos anchos, en claro y oscuro y en los cuatro estados capturados.

La matriz descrita da **48 combinaciones, no 60**. Conciliar archivos con combinaciones, listar duplicados, extras y faltantes, e identificar las tres revisiones previas de Envíos en claro. Registrar aparte vocero, papel, carbón, medianoche y alto contraste: pasar una prueba de contraste no equivale a revisión visual. Generar las vistas faltantes para comprobar foco y selección tras O3.

## O4 · Fecha de Envíos (1.6)

Leer la zona IANA efectiva de la organización de prueba. Obtener el día civil con `Intl.DateTimeFormat(...).formatToParts()` y avanzar un día de calendario, sin usar la fecha local de la máquina ni sumar 24 horas al instante. Revisar otros arneses que calculen «hoy» o «mañana».

Con reloj fijo en `2026-12-23T05:30:00Z`, «mañana» es 23 de diciembre en `America/Mexico_City` y 24 en `America/Guayaquil`. Probar también las 06:00 UTC, fin de mes y cambio de año, ejecutando con dos zonas del proceso. La prueba debe depender solo de la organización. No cambiar la configuración real ni inferirla del país.

## O3 · Foco visible (1.7)

Inventariar consumidores de `--accent-soft` y medir el indicador frente a fondos adyacentes en reposo, selección y hover. Valores reportados: 1,30:1 claro y 1,53:1 oscuro. No extrapolar los valores de hover al foco. Aplicar como objetivo al menos 3:1 para el indicador personalizado (WCAG 2.2, 1.4.11); comprobar también foco visible y no oculto al tabular.

Probar primero en tarjetas un anillo de marca de 2 px separado 2 px. Validar los valores sin redondear, incluidos temas alternos y marca personalizada. Si falla, probar doble anillo con tokens del tema. Revisar recortes, barra fija, casillas y navegación con Tab y Mayús+Tab. No cambiar el token global sin presentar alcance y obtener aprobación.

## O2 · Paginación en servidor (3.5a–d)

1. Verificar por pantalla la ruta, consumidores, límites y uso real del cursor. En Pedidos se reportan 200 por defecto y máximo 500; comprobar si la UI recorre páginas. Mantener la compatibilidad de consumidores existentes.
2. Filtrar y buscar **antes** de paginar. Dentro del alcance autorizado de la organización y la pantalla, devolver filas, total general antes de filtros del usuario, total filtrado y posición de página. Mismos criterios para filas, conteos, selección y exportación. Orden propio de cada pantalla con ID único de desempate.
3. Propuesta: tabla 25, tarjetas 24 y tamaños compatibles con las columnas. Pie: «Mostrando 1–25 de 37 · 142 en total». Reiniciar posición al cambiar consulta o tamaño. Probar cero filas, última página incompleta y página que queda vacía.
4. Antes de implementar, documentar cómo se resuelven los saltos numerados y la estabilidad. Un cursor simple no permite saltar a cualquier página; un desplazamiento sin corte puede duplicar filas al insertar. Probar una referencia de consulta estable compartida con O1; no mezclar páginas de distintas consultas. Si expira, informar y reiniciar.
5. Con más de 500 registros, buscar uno fuera del primer bloque, combinar filtros, insertar durante el recorrido y comprobar ausencia de duplicados u omisiones del conjunto inicial. Probar empates, avance, retroceso, salto numerado, cursores inválidos y desplazamientos límite si se admiten. En Envíos contar pedidos, no cabeceras de día.

## O1 · Lotes de Pedidos (3.6)

**Propuesta C:** reutilizar la ranura de Envíos tras comprobar su interfaz. Casilla con estado parcial, contador visible, acciones y «Cancelar selección». Seleccionar la página nunca amplía el alcance sin confirmación: «Seleccionaste 25. Seleccionar los 142 resultados». Si hay 37 filtrados de 142, ofrecer **37**, no 142.

- Mantener selección al paginar y mostrar cuántos quedan fuera de la página. Al cambiar filtros, búsqueda u orden, limpiar la selección y avisar. Cancelar selección no cancela pedidos.
- Selección manual: IDs explícitos con tope validado. Todos los resultados: preferir referencia de consulta del servidor con filtros normalizados, corte estable y exclusiones. No incorporar silenciosamente altas posteriores. Vincular a usuario y organización; revalidar permisos, elegibilidad y límites al ejecutar. Si cambió el conjunto y no puede reproducirse, pedir nueva confirmación.
- **Imprimir etiquetas:** cualquier miembro autorizado para consultar esos pedidos. Reutilizar el flujo vigente y C08; omitir retiros y pedidos sin destinatario o dirección, mostrando motivos por folio. Si ninguno es elegible no generar impresión.
- **Exportar:** verificar si existe un exportador antes de crear otro. Solo dueño y administrador, con autorización en servidor, columnas permitidas y auditoría. Excluir notas internas y costos no autorizados; proteger las celdas frente a fórmulas si se usa CSV. Confirmar formato y tope antes de implementar.
- **Fuera de v1:** entregar, confirmar o cancelar en lote. Antes de habilitarlos, conciliar las reglas reales de abonos con C05, inventario, transiciones, reintentos y fallos parciales. No asumir que la cancelación individual exige anular abonos.

**Aceptación:** seleccionar página, ampliar a resultados, excluir dos en páginas distintas y contrastar conteo con salida; repetir con pedidos no imprimibles, filtro cambiado, referencia vencida, usuario sin permiso y otra organización. Ninguna acción de v1 modifica estado, abonos ni existencias.
