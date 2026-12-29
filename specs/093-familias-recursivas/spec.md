# 093 — Familias recursivas de inventario

Carril: ciclo completo (nuevos datos persistentes).

- El equipo navega y expande familias en Organización, conoce la ruta completa y el número de artículos directos y de toda la rama (incluidos inactivos). Categorías sigue siendo un catálogo plano independiente; `/inventory?vista=categorias` abre Organización en Categorías.
- Cualquier miembro puede crear o editar un artículo con familia (incluso intermedia) o sin ella. Dejar el campo intacto conserva la familia. Filtrar una rama incluye al nodo elegido y a todos sus descendientes, combinándose con los filtros existentes sin duplicar artículos.
- Dueño y administrador crean, renombran y mueven cualquier nodo a raíz o a otro nodo; se rechazan ciclos y nombres equivalentes bajo el mismo padre. No hay límite fijo de niveles.
- Eliminar una rama requiere revisar cuántos nodos y artículos afecta y confirmar un destino explícito fuera de la rama (o Sin familia). Si los conteos cambian, hay que revisar la nueva confirmación. No se elimina ningún artículo ni se cambia su stock, categorías o historial.
- `PEDIDOS` apagado oculta la pantalla y devuelve 404 en la superficie nueva. Instalaciones existentes conservan todos sus datos; empiezan sin familias. CSV conserva el formato y no escribe la asignación.

Fuera de alcance: importar familias, promociones, combos, cambios de stock o pedidos, ordenar manualmente las familias o integrar servicios externos.
