# Guion E2E — Pipeline: filtros, totales y «Nuevo trato» (089)

> Continúa el tablero del Pipeline (US2). El filtrado y los totales por columna
> se cubren en unitarias (`pipeline-filtros`, `pipeline-colores`); aquí se
> verifica lo observable por HTTP y por la UI.

## Filtros (UI)

1. Abrir `/pipeline` con tratos de distintas prioridades y orígenes
   (sembrado con `pnpm seed --cliente ferreteria-ec --reset`).
   ✅ Una barra bajo el encabezado con dos grupos: **Prioridad** y **Origen**,
   y sus chips (incluidos «Sin prioridad» y «Sin origen»).
2. Marcar «Alta».
   ✅ Solo quedan los tratos con prioridad alta; el total y el conteo de cada
   columna cambian con los tratos visibles.
3. Marcar además «Instagram» en Origen.
   ✅ Quedan los tratos que son alta **y** de Instagram (las dimensiones se
   combinan en Y).
4. Marcar «Sin origen».
   ✅ Se suman (O) los tratos sin origen a los ya visibles.
5. Pulsar «Limpiar filtros».
   ✅ Vuelven todos los tratos y desaparece el botón «Limpiar filtros».

## Totales por columna

6. Con filtros activos, comparar el pie de una columna.
   ✅ El total suma solo los montos visibles en la moneda del negocio, el
   contador circular de la cabecera muestra solo los tratos visibles y su
   etiqueta accesible dice «N de M tratos».

## Color por columna

7. Mirar las columnas.
   ✅ Cada columna se tiñe con su tono (9 % sobre la superficie de la
   tarjeta), su título va en la tinta del tono y el contador es un círculo
   claro con el número en esa tinta: «Ganado» verde, «Perdido» rojo, y las
   abiertas alternan dos tonos por posición (la primera y la tercera del mismo
   tono, la segunda del otro). Sin franja superior.

## «Nuevo trato» (UI)

8. Pulsar «Nuevo trato».
   ✅ Abre un diálogo con el foco ya en el buscador de contactos.
9. Buscar un contacto **sin** trato (p. ej. uno recién importado).
   ✅ Los contactos que ya tienen trato salen deshabilitados («Ya en …»).
10. Elegirlo, elegir la etapa inicial y escribir un monto como `12500` o
    `12,500.50`.
    ✅ El diálogo muestra «Se guardará como …» con la moneda del negocio.
11. Pulsar «Crear trato».
    ✅ El diálogo se cierra y el trato aparece en la columna de la etapa elegida,
    con su monto.
12. Abrir «Nuevo trato» y buscar al mismo contacto.
    ✅ Sale deshabilitado: ya tiene trato.
13. Escribir un monto inválido (`abc`).
    ✅ Se avisa «Escribe un monto válido…» y el botón queda deshabilitado: no se
    crea nada.
14. Escape cierra el diálogo y devuelve el foco al botón «Nuevo trato».

## Camino infeliz (HTTP)

Automatizado en `scripts/e2e-pipeline-filtros.mjs`:

15. `POST /api/pipeline/leads` con datos válidos → **201** y el trato en el tablero.
16. El mismo contacto otra vez → **409** `lead_exists`.
17. Sin `contactId` → **422**; monto negativo → **422**; etapa inexistente →
    **422** `invalid_stage`; contacto inexistente → **404**.
