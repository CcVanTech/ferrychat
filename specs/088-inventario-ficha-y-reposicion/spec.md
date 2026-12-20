# 088 — Ficha de inventario y reposición (T4)

**Carril ligero.** Sin migraciones ni contratos publicados: usa las columnas
de 086 y amplía la API interna. Se conserva `PEDIDOS=on`, las consultas se
acotan con `scoped()` y no hay dependencias ni tráfico externo nuevos.

## Problema y aceptación

Quien mantiene el inventario necesita distinguir el precio base del precio
final, consultar la descripción y atender las alertas sin salir de Artículos.

- Lista muestra siempre el precio sin IVA y permite mostrar u ocultar el
  precio con IVA. En Tabla ambas columnas son opcionales, y Tarjetas etiqueta
  el precio sin IVA. El precio con IVA aplica la tasa del artículo, redondeado
  a la unidad monetaria menor; sin IVA, ambos importes coinciden.
- Al crear y editar se puede guardar una descripción opcional (máximo 2.000
  caracteres). La ficha muestra la descripción y el estado de stock.
- «Bajo stock» y «Agotados» cuentan y filtran los artículos por su estado.
  «Reponer» está en el menú de la fila y distingue registrar una llegada
  (cantidad entera positiva, aumenta el stock y genera un movimiento) de
  planificar (solo guarda la fecha; no requiere cantidad).
- La fecha es un día de calendario, sin zona horaria. Se muestra como
  «Reposición: dd/mm» en la fila y en el cajón y se puede filtrar por fecha
  exacta. Una fecha inválida impide guardar cualquier cambio.

## Fuera de alcance

No se agregan familias, subfamilias, Organización, Promo ni códigos de
descuento: esperan definición de negocio. No se reemplaza la pantalla.

## Pendientes conocidos

- Una llegada para un artículo inexistente o ajeno devuelve 409, a diferencia del 404 al planificar.
- Reutilizar la misma clave de idempotencia con otra cantidad o fecha devuelve el resultado anterior sin aplicar el nuevo contenido.
- Las fechas pasadas se aceptan; queda por decidir con negocio si se deben validar o advertir al planificar.
