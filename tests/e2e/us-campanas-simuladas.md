# Campañas simuladas (spec 100, rediseño 2026-12-23)

Guion actualizado al rediseño aprobado. **Sin ejecutar.** Resultados en la ficha
[campanas-rediseno](../../docs/contratos/issue-14/ramas/campanas-rediseno.md): todas las filas quedan «Sin ejecutar».

## Abrir

- Si el 3147 está ocupado: `node scripts/demo-campanas.mjs <puerto>`.
- Sin `.env` ni base de datos: `pnpm install && node scripts/demo-campanas.mjs` → <http://127.0.0.1:3147/demo/campanas>. Los avisos `[boot]`/`[webhooks] … falló` de la consola son esperables (no hay base).
- Con un entorno de desarrollo ya configurado: `WA_MOCK_ENABLED=true pnpm dev` → `/demo/campanas` (independiente) y, con sesión, `/campaigns` dentro de la app.

Para empezar limpio: «Reiniciar demo». Los datos de partida son ficticios: 12 contactos,
4 audiencias y la campaña «Reposición de fin de año» (8 personas en la campaña: 2 tu mensaje,
3 plantilla y 3 no reciben; «5 de 8 la recibirían»). El reloj de demo es fijo.

## Guion

1. **Lista, cabecera y pestañas.** El título queda a la izquierda y la acción principal a la
   derecha (como Pedidos). Las pestañas «Campañas | Audiencias | Historial» se ven en la
   variante subrayada compartida y alineadas a la izquierda. El aviso de simulación
   («no se envía nada, contactos ficticios, historial solo en este navegador») se ve siempre,
   también en el editor y en las otras pestañas. Comprobar a 1440, 390 y 320 px.
2. **Tarjeta de campaña.** La tarjeta de «Reposición de fin de año» dice «Borrador», enseña un
   ejemplo del mensaje ya personalizado sin `{{…}}` crudos y «5 de 8 la recibirían» con
   desglose «2 tu mensaje · 3 plantilla · 3 no reciben». Tocar su cuerpo abre el editor.
3. **Editor en tres pasos.** Se ven «A quién», «Mensaje» y «Revisar» (paso actual marcado).
   El pie muestra «5 de 8 la recibirían» y las acciones correspondientes: Continuar (salvo en
   Revisar), Atrás (salvo en A quién) y Simular en Revisar.
4. **Ida y vuelta sin pérdida.** Cambiar el nombre, marcar una audiencia, agregar/ quitar una
   persona, escribir en el mensaje y cambiar reglas; ir a Revisar, volver a A quién y a
   Mensaje: todo el borrador sigue igual. Salir con cambios sin guardar pide confirmación:
   «Cancelar» conserva el borrador y «Descartar cambios» vuelve a la lista sin guardar.
   Volver a abrir la campaña antes de descartar no debe haber registrado nada.
5. **A quién: audiencias, filtros y tarjetas.** Marcar una audiencia mete a todos sus
   contactos; Ana está en dos audiencias y aparece una sola vez. Después se ajusta persona por
   persona. Probar los cuatro filtros con sus conteos: «En la campaña», «La reciben»,
   «No la reciben» y «Fuera de la campaña». Cada tarjeta dice el origen («Por Mayoristas» o
   «La agregaste tú») y una sola etiqueta de resultado o motivo; fuera de la campaña dice
   «Fuera de la campaña». Buscar por nombre, teléfono o ciudad; una búsqueda sin coincidencias
   muestra «Ningún contacto coincide…» sin romper los filtros. El término «segmento» no
   aparece en ningún texto visible ni de accesibilidad.
6. **Selección en A quién.** En reposo no hay barra de selección. Tocar el cuerpo de una
   tarjeta la selecciona y a la vez actualiza la vista previa; la casilla aparece arriba a la
   derecha (≥ 44 px), la barra aparece solo con selección y ofrece «Seleccionar todos» sobre
   los visibles (como Envíos; no marca los ocultos por filtro), las acciones aplicables
   («Quitar de la campaña» si hay personas dentro, «Agregar a la campaña» si hay personas
   fuera) y «Cancelar». «Marcar/Desmarcar filtrados» no aparece. Seleccionar no cambia
   destinatarios ni cifras. Mezclar una persona dentro y otra fuera y aplicar «Quitar» o
   «Agregar»: solo se aplica al grupo que corresponde, se puede deshacer con «Deshacer» y la
   barra desaparece al quitar la última marca, con «Cancelar» o con Escape. Cancelar no cambia
   la campaña.
7. **Menú de persona y «Sus audiencias».** «⋮» de una persona en A quién ofrece «Ver su
   mensaje», «Quitar de la campaña» o «Agregar a la campaña» según corresponda y «Sus
   audiencias». «Ver su mensaje» cambia la vista previa. «Sus audiencias» se edita en el propio
   menú (no se abre el diálogo anterior): marcar/quitar una audiencia se guarda al instante,
   conserva el borrador de la campaña (nombre, mensaje, cambios) y se puede deshacer con
   «Deshacer». Si el contacto comparte una audiencia usada por otra campaña, el aviso indica
   que el cambio afecta a otras campañas; si no afecta a ninguna, no lo señala.
8. **Vista previa.** En escritorio permanece visible en los tres pasos, también mientras se
   escribe el mensaje. Muestra a la última persona tocada y el selector «Ver el mensaje de».
   Elegir en el selector no cambia la campaña. Con alguien fuera de la campaña (filtro «Fuera
   de la campaña») dice «Así le llegaría si la agregas» con su mensaje o motivo; con quien no
   recibiría nada (Diego sin consentimiento, Hugo sin ciudad) muestra el motivo en lugar de la
   burbuja. En móvil (390 y 320 px) aparece el botón «Ver mensaje» que muestra esa vista
   previa sin desborde horizontal.
9. **Mensaje, datos y reglas.** Insertar «+ Primer nombre», «+ Nombre completo» y «+ Ciudad»
   con el cursor en medio del texto: se insertan en la posición del cursor. Escribir
   `{{segmento}}` a mano o `{{apellido}}` bloquea «Simular» con el aviso de variable
   desconocida. Ver que las plantillas no muestran ni contienen `{{segmento}}`. Cambiar «Qué
   hacer sin conversación en 24 h» a «No enviarles» convierte a Bruno (80 h) en «no recibe»
   con su motivo; volver a «Usar plantilla» lo devuelve a plantilla. Cambiar el máximo por
   cliente al mes (1) hace que Carla y otros con campañas recientes queden excluidos por
   frecuencia. Un contacto con ciudad vacía (Hugo) usando plantilla queda excluido por dato
   faltante.
10. **Revisar, simular e historial.** En Revisar se ve el resumen y los motivos de quienes no
    reciben. «Revisar» sustituye al diálogo de confirmación: al pulsar «Simular» se registra
    directamente la simulación en el historial, sin diálogo, y se navega a Historial. Comprobar
    que el texto guardado de cada destinatario es idéntico al de la vista previa (incluidos los
    acentos y saltos de línea), que «Simulada» aparece en la tarjeta de la campaña y que
    repetir la simulación aumenta las exclusiones por frecuencia.
11. **Menú «⋮» de campaña.** Editar abre el editor. «Ver simulaciones» abre Historial filtrado
    por esa campaña, con «Quitar filtro» visible; «Quitar filtro» vuelve a mostrar todas. Duplicar
    crea una campaña independiente llamada «Nombre (copia)» —o «Nombre (copia 2)», «(copia 3)»…
    si ya existe— con estado Borrador y sin simulaciones: editar la copia no cambia la original.
    Eliminar borra la campaña con aviso y «Deshacer»; su simulación sigue visible en Historial
    con el nombre de la campaña eliminada, sigue contando para el máximo mensual al volver a
    simular y «Deshacer» restaura la campaña.
12. **Audiencias: «⋮» y edición.** «Crear campaña con esta audiencia» abre una campaña nueva
    que ya la incluye. «Duplicar» crea una audiencia independiente con los mismos contactos,
    llamada «Nombre (copia)» —o «(copia 2)»… si ya existe—, sin cambiar la original. «Eliminar»
    avisa con «Deshacer», no borra contactos (siguen en las demás audiencias y en la lista) y
    quita la audiencia de las campañas que la usan: salen quienes solo estaban por ella y se
    quedan los agregados a mano; el aviso dice cuántas campañas cambian. «Deshacer» restaura
    la audiencia y las campañas exactamente como estaban. Editar sus contactos permite
    marcarlos, aplicar «Añadir a la audiencia» / «Quitar de la audiencia» y guardar; nombre
    vacío o repetido bloquea guardar con el aviso correspondiente (camino infeliz). Si se
    cancela la edición no cambia la audiencia.
13. **Persistencia, estados vacíos y almacén.** Recargar conserva campañas, audiencias e
    historial. Eliminar todas las campañas muestra el estado vacío con «Nueva campaña»;
    eliminar las simulaciones muestra «Sin simulaciones todavía»; una audiencia sin contactos
    se muestra vacía sin error. Con el almacén en `localStorage` corrupto o con forma inválida
    al recargar se restauran los ejemplos y se avisa. Si `localStorage` no deja escribir
    (cuota/bloqueo), avisa de que los cambios se pierden al recargar y la simulación sigue
    funcionando en memoria.
14. **Migración de `{{segmento}}`.** Preparar en `localStorage` (antes de recargar) una campaña
    con `mensaje` `«Hola {{primer_nombre}}, mercadería para {{segmento}}. Revisa de {{segmento}}.
    Info a {{segmento}}, gracias. Oferta {{segmento}} válida.»` y otra con mayúscula inicial
    `«Texto. Para {{ segmento }} Avisos.»`. Al abrir se ve el resultado exacto
    `«Hola {{primer_nombre}}, mercadería. Revisa. Info, gracias. Oferta válida.»` y `«Texto. Avisos.»`:
    «para/a/de {{segmento}}» (con o sin mayúscula inicial y con o sin espacios internos) se
    elimina con la preposición, en otro sitio solo la marca, y se limpian espacios dobles y
    espacio antes de puntuación. Se muestra un único aviso de que el mensaje cambió aunque haya
    dos mensajes migrados. Las simulaciones ya guardadas NO se reescriben: su texto en
    Historial queda idéntico (por ejemplo con el nombre de audiencia ya resuelto). Recargar otra
    vez no cambia nada (idempotente). Un mensaje que quede vacío o sin destinatarios bloquea
    Simular con su aviso, sin romper la página.
15. **Deshacer, caminos infelices y validaciones.** Nombre de campaña vacío, mensaje vacío,
    sin destinatarios, todos excluidos y variable desconocida muestran el problema y dejan
    Simular deshabilitado con su `aria-describedby`. Confirmar que cancelar el diálogo de
    salir conserva cambios y que Escape con un menú o diálogo abierto no cancela la selección
    de fondo. «Sus audiencias» con cero audiencias no altera nada. Deshacer: tras una acción
    deshacible aparece el aviso; al encadenar otra solo se puede deshacer la última (un
    nivel); el aviso desaparece a los 10 s y ese plazo se pausa mientras el foco o el puntero
    están encima; recargar pierde la posibilidad de deshacer. Deshacer restaura el estado
    exacto anterior.
16. **Teclado, foco, 44 px y anchos.** Recorrer todo con Tab (cabecera, pestañas, tarjetas,
    casillas, «⋮», filtros, pasos, pie y vista previa) con foco visible; Espacio o Enter
    alternan una sola vez; la casilla y «⋮» no se solapan ni se salen de la tarjeta; cerrar un
    menú o diálogo devuelve el foco al control que lo abrió. Todas las áreas táctiles miden
    ≥ 44 × 44 px en pantalla (normal y «chico»). A 320 y 390 px no hay desborde horizontal y
    la selección no mueve el contenido; a 1440 px la vista previa está visible junto al
    contenido.
17. **Ruta `/campaigns` y candado de mocks.** Sin `WA_MOCK_ENABLED=true` o en producción,
    `/demo/campanas` y `/campaigns` responden 404 (también `/campaigns` sin sesión por el
    candado del layout). Con mocks fuera de producción y sin sesión, `/campaigns` redirige al
    login. Con sesión y mocks, se ve la misma simulación dentro del `AppShell`, con un solo
    cascarón, sin botón de tema propio y con el aviso de simulación. Navegar con el menú no
    rompe el estado local.
18. **Menú.** Escritorio (lateral y barra superior) y cajón móvil comparten orden y
    visibilidad: Bandeja, Contactos, Pipeline, Citas solo con `AGENDA`; Inventario y Pedidos
    solo con `PEDIDOS`; Campañas solo con la simulación habilitada (independiente de `PEDIDOS`
    e IA); Resultados al final; Agente y Laboratorio solo con el interruptor real del agente;
    Guía de inicio solo owner/admin; Ajustes al final una sola vez; sin grupos vacíos. Desde
    Ajustes un administrador puede ir a Agente aunque el grupo de IA esté oculto y al alternar
    el interruptor el menú se actualiza sin recargar a mano.

## Criterios

Cero peticiones a `/api/*`, a Meta o a terceros durante todo el recorrido (pestaña Red).
Nada sale del navegador; el historial y los datos de la simulación viven solo en
`localStorage`.

## Límites

Guion sin ejecutar (ficha con «Sin ejecutar»). No se probó en dispositivo táctil real, ni en
Safari/Firefox, ni con lector de pantalla, ni con temas distintos de Menta y Noche. Dos
pestañas abiertas se pisan el guardado. Las decisiones de la sesión coordinadora (2026-12-23)
son revisables por el dueño y este guion las comprueba en su redacción actual. `plan.md` y
`ramas/campanas.md` quedan como están, pendientes de integración.
