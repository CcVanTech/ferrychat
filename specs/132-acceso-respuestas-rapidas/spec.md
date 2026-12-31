# 132 — Respuestas rápidas a un clic

**Carril ligero.** Quien atiende en la Bandeja puede abrir las respuestas
rápidas sin conocer la barra `/`.

- «Respuestas» comparte fila con las pestañas «Responder | Nota interna»,
  alineado a la derecha, solo donde se puede escribir una respuesta
  o un pie de adjunto. No aparece en Nota interna ni cuando no hay texto libre.
- El botón alterna un menú con búsqueda por atajo o texto, nombre derivado del
  atajo y vista previa con `{nombre}` resuelto. Se navega con flechas y se elige
  con Enter o un toque. Escape cierra solo el menú y recupera el foco; un clic
  fuera también lo cierra.
- Elegir desde el botón añade el texto al final del borrador y enfoca la caja.
  `/` usa la misma lista, sin buscador, y sigue reemplazando solo su token.
  Elegir nunca envía.
- El menú distingue carga, fallo con reintento, lista vacía y búsqueda sin
  resultados. El enlace a Ajustes depende del permiso de gestión existente.
- A 375 px, el menú se desplaza por dentro si el teclado reduce el espacio;
  queda encima de la fila y de la caja, y el botón conserva un objetivo táctil de 44 px.

**Puerta constitucional:** solo cambia el cliente; mismo caché por sesión,
permisos, API, esquema, borrador y puerta de envío. No hay nuevos terceros,
secretos ni escrituras al elegir una respuesta.

**Verificación:** pruebas de nombre e inserción y
[guion en vivo con mocks](../../tests/e2e/us-respuestas-rapidas.md).
