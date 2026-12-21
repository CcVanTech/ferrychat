# 0004 — Árbol de familias de inventario y mutaciones por organización

- **Fecha:** 2026-12-21
- **Estado:** Propuesto
- **Decisores:** dueño del proyecto (pendiente de ratificación)

## Contexto

La spec 093 permite agrupar y mover artículos en ramas sin un máximo fijo de
niveles, sin cambiar categorías ni CSV. Borrar una rama requiere mover sus
artículos explícitamente. Una asignación o movimiento concurrente no puede
dejar asignaciones inválidas, ciclos ni referencias a otra organización.

## Decisión

Modelar una lista de adyacencia con FK compuestas por organización y mantener
la asignación opcional y separada de categoría. Tomar un bloqueo asesor
transaccional por organización como primera operación al mutar la estructura,
asignar o desasignar una familia, o borrar un artículo. Así, las validaciones
de destinos y conteos leen lo que dejó el escritor anterior. Usar el mismo
orden de bloqueo de artículos que los pedidos cuando se tocan varias filas.

## Alternativas consideradas

- **Rutas materializadas:** búsqueda sencilla, pero mover una rama reescribe
  todas las rutas; almacenar la ruta tampoco coordina la reasignación al borrar.
- **Bloquear la fila de organización:** evita un espacio de llaves asesoras,
  pero acopla las mutaciones del inventario con las FK y otras escrituras del
  negocio.
- **Solo bloqueos de nodos individuales:** introduce orden de bloqueo cambiante
  y no protege el caso inicial de dos movimientos válidos por separado que
  forman juntos un ciclo.

## Consecuencias

- El tráfico de stock y las ediciones sin asignación no toman el bloqueo del
  árbol. Escrituras futuras de la estructura o asignación deben compartir esa
  puerta; las FK preservan el ámbito incluso ante otros escritores, pero una
  edición directa de SQL no se valida como movimiento de árbol.
- Se carga el árbol del negocio para validar movimientos y construir rutas;
  el listado obtiene conteos directos de PostgreSQL y agrega una rama en una
  pasada en el cliente. No se necesita ni una extensión ni una integración.
