# 096 — Íconos opcionales en familias y subfamilias

Carril: ciclo completo (nuevos datos persistentes en `inventory_family`).

## Problema

Las familias del catálogo son solo texto. En árboles profundos cuesta
distinguir ramas de un vistazo y el selector de familia de un artículo no
aporta una pista visual. El equipo quiere marcar cada familia con un ícono de
la lista ya usada por Categorías, con un emoji o dejarla sin ícono, sin subir
archivos ni aceptar URLs o HTML.

## Comportamiento observable

- En Organización → Familias, al crear o editar una familia o subfamilia,
  cualquier administrador elige una de tres opciones: un ícono de la lista
  cerrada de Categorías (reutilizando el selector existente sin cambiar su
  API), un emoji del catálogo local con búsqueda y categorías, o «Sin ícono».
  Puede cambiar entre ellas y quitar el ícono después.
- El ícono es opcional. Las familias existentes y las que se crean sin ícono
  siguen funcionando con un fallback neutro; no se rompe el árbol, los filtros
  ni la asignación de artículos.
- El ícono se muestra junto al nombre en el árbol de Familias y en el selector
  de familia de los artículos (alta, edición y filtros). El emoji se ve en la
  opción del selector y el ícono de lista junto al valor elegido; la ruta y el
  nombre completos siguen visibles. El ícono es decorativo y está oculto a
  tecnologías de asistencia: el nombre de la familia nunca se reemplaza por el
  ícono y las acciones conservan su etiqueta accesible.
- La interacción funciona con teclado (radiogroup con flechas/Inicio/Fin y
  Espacio/Enter, búsqueda de emojis, Escape cierra el diálogo) y en móvil sin
  desbordar la pantalla.
- `GET /api/inventory/families` incluye `icon` en cada nodo (`string | null`).
  `POST /api/inventory/families` acepta `icon` opcional; `PATCH
  /api/inventory/families/:id` distingue `icon` omitido (se conserva) de
  `icon: null` (se quita). El alta y la edición siguen siendo solo de dueño y
  administrador y respetan la bandera `PEDIDOS` (404 apagada).
- La API valida con Zod: `icon` solo admite una clave existente de
  `CLAVES_ICONO`, un emoji aceptable (un grapheme completo, incluidos
  modificadores de tono, secuencias ZWJ, banderas y keycaps) o `null`.
  Cualquier texto arbitrario, varios graphemes, espacios, caracteres de
  control, HTML o una URL responde 422 sin guardar nada.
- El CSV y la importación conservan exactamente su formato y no escriben ni
  leen `icon`. La jerarquía, los permisos, la clasificación de artículos y la
  pestaña Categorías no cambian.

## Criterios de aceptación verificables

1. Crear una familia con ícono de lista, guardar, recargar y verlo junto al
   nombre en el árbol y en el selector de familia de artículos.
2. Editar esa familia y cambiarla a un emoji; recargar y verificar que la API
   y la interfaz muestran el emoji.
3. Editar nuevamente, elegir «Sin ícono», guardar, recargar y verificar
   `icon: null`, el fallback neutro y que el nombre sigue siendo el texto
   accesible.
4. Repetir sobre una familia profunda y comprobar que el selector de artículos
   muestra su ícono y que el foco/teclado y el ancho móvil no se rompen.
5. Un PATCH sin `icon` conserva el ícono; uno con `icon: null` lo quita; una
   clave desconocida, texto con HTML, URL, dos emojis o un emoji incompleto
   devuelve 422.

## Fuera de alcance

- Subida de archivos, imágenes, URLs o HTML como ícono.
- Cambiar el formato del CSV o importar/exportar íconos de familia.
- Tocar la jerarquía, permisos, clasificación de artículos o la pestaña
  Categorías salvo la extensión compatible del selector reutilizado.
- Dependencias nuevas o servicios externos.
