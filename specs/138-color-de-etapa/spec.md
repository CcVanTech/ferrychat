# 138 — Color de etapa guardado en base

Carril: ciclo completo (columna nueva nullable en `pipeline_stage`).

## Problema

Hoy el color de cada columna del Pipeline se deriva del tipo de etapa y de su
posición (`tonoDeEtapa`): las abiertas alternan azul y ámbar, y ganada/perdida
tienen verde y rojo fijos. El dueño no puede distinguir a su manera etapas del
mismo tipo ni conservar el color de una etapa al reordenar el embudo. Se
quiere guardar un color propio por etapa, opcional, sin romper la derivación
actual para las que no lo tengan.

## Comportamiento observable

- La tabla `pipeline_stage` gana la columna `color` nullable. Los valores
  admitidos son `neutral | brand | warning | success | danger` (tonos del tema
  de la app, no colores libres ni hex). `brand` es el acento white-label del
  negocio y `neutral` el tono gris de texto secundario.
- Sin color guardado (`NULL` o valor ausente/desconocido), la etapa conserva
  exactamente el color derivado de hoy: ganada ⇒ `success`, perdida ⇒ `danger`,
  abiertas alternando `brand`/`warning` por posición.
- Con color guardado válido, ese tono manda sobre la derivación, sea la etapa
  abierta, ganada o perdida, y se conserva al reordenar o renombrar.
- `PATCH /api/pipeline/stages/:id` acepta `color` opcional: un tono válido lo
  guarda, `null` lo quita y omitirlo conserva el actual. Un valor desconocido,
  un hex o un tipo incorrecto responde 422 sin escribir. Las validaciones,
  permisos (`negocio.configurar`), auditoría y respuestas actuales no cambian;
  `POST` sigue creando etapas sin color.
- `GET /api/pipeline/stages` devuelve la columna tal cual; el tablero
  (`StageDto`) incluye `color` (`null` si no hay color propio).
- En «Gestionar etapas» cada fila muestra un selector de color «punto con
  paleta» a la izquierda del campo del nombre (después del asa de arrastre de
  141; la fila no lleva flechas «Subir/Bajar»): un botón circular de ~28 px
  con el color actual y borde sutil que
  abre un popover con las cinco muestras y su nombre en español (`Neutro`,
  `Azul`, `Ámbar`, `Verde`, `Rojo`), con la activa marcada con ✓. Al elegir se
  guarda por `PATCH`, se invalida la caché de etapas y se refresca el tablero;
  si falla se muestra el error y la etapa no cambia. Mientras guarda, el
  selector queda deshabilitado.
- El selector funciona con teclado (flechas, Inicio/Fin, Escape que cierra y
  devuelve el foco al botón), cierra al tocar fuera, expone `aria-expanded`,
  `aria-haspopup` y etiquetas accesibles en español.
- El color de la etapa se ve en el botón selector de la fila (el punto pinta el
  tono con variables del tema) y en el tablero; la fila no lleva barra lateral
  de color. Sin hex ni opacidades sobre variables en Tailwind. Se ve
  correctamente en tema claro y oscuro, en escritorio y en móvil (375 px) sin
  romper el scroll ni el layout del diálogo.

## Criterios de aceptación verificables

1. PATCH con `{ color: "brand" }` persiste `brand`; recargar el tablero pinta
   la columna con ese tono y el selector lo muestra con ✓.
2. PATCH con `{ color: "neutral" }` se acepta; PATCH con `{ color: null }`
   limpia la columna y la etapa vuelve al color derivado de siempre.
3. Un PATCH sin `color` (p. ej. renombrar o mover) conserva el color guardado.
4. `{ color: "morado" }`, `{ color: "#ff0000" }` o un número responden 422 sin
   modificar la fila; una etapa de otra organización responde 404.
5. Una etapa sin color gana/lost sigue en verde/rojo y las abiertas siguen
   alternando azul/ámbar por posición, como antes de 138.
6. El selector se maneja con teclado, cierra con Escape devolviendo el foco y
   con clic fuera; en 375 px cabe sin desbordar.

## Fuera de alcance

- Colores libres, selector de color personalizado, hex o códigos de color.
- Cambiar la derivación actual para etapas sin color o introducir un CHECK en
  base: la lista cerrada se valida en Zod y en el servicio para poder
  ampliarla sin migración.
- Exponer `color` en las herramientas MCP o en la especificación OpenAPI de
  v1 (cambio aditivo compatible que puede hacerse aparte).
- Cambiar permisos, superficies de navegación, el contrato de despacho o la
  forma de las respuestas existentes.
