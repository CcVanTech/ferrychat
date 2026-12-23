# 100 — Campañas simuladas (simulación dentro de la app)

- **Issue / criterios:** #14, épica C01, C02, C12, C13 y C14.
- **Tipo:** spec ligera. No cambia el modelo de datos ni ningún contrato publicado.
- **Contrato:** [docs/contratos/campanas/contrato-v1.md](../../docs/contratos/campanas/contrato-v1.md).
- **Integración transversal:** [spec 101](../101-navegacion-por-areas/spec.md) (menú y ruta autenticada).

## Problema

El negocio quiere ver cómo serían las campañas comerciales antes de que exista un envío real, y
poder abrirlas desde la app sin mezclar los datos ficticios con el CRM real.

## Qué hace

- **`/demo/campanas` se retiró el 2026-12-23** (la ruta, `scripts/demo-campanas.mjs` y el modo
  sin cascarón); responde como cualquier ruta inexistente. Solo existe `/campaigns`.
- `/campaigns` es la simulación dentro de la app autenticada y su `AppShell`, sin cascarón ni
  selector de tema propios. No lee la base ni llama a la API.
- Solo existe con `WA_MOCK_ENABLED=true` fuera de producción; en otro caso 404.
- En el menú, **Campañas** (icono `Megaphone`) aparece en **Gestión comercial**, antes de
  Resultados, solo si la simulación está habilitada. Es independiente de `PEDIDOS` y del
  interruptor de IA.

Con datos ficticios: listar, crear y editar campañas; crear y editar audiencias manuales (un
contacto puede estar en varias); buscar por nombre, teléfono ficticio o ciudad, filtrar, marcar
y aplicar la inclusión de destinatarios sin duplicados; editar los segmentos desde el contacto;
redactar con `{{nombre}}`, `{{primer_nombre}}`, `{{ciudad}}` y `{{segmento}}`; previsualizar por
destinatario; aplicar consentimiento, baja, frecuencia y ventana de 24 h; confirmar una
simulación y consultarla en un historial local.

> **Sustituido parcialmente el 2026-12-23 (rediseño aprobado):** donde dice
> «segmentos» debe leerse «audiencias»; `{{segmento}}` se retira (C17–C18); la
> lista, la selección, el editor en pasos y la vista previa cambian según
> C13–C26. El detalle está en la enmienda al final de esta spec.

## Criterios de aceptación

1. Un contacto presente en dos audiencias elegidas aparece una vez.
2. Quien pidió la baja, no consintió o superó el tope queda excluido con motivo visible.
3. Fuera de 24 h se muestra la plantilla simulada o se omite, según la elección.
   *(Precisado el 2026-12-23 por C24: «No enviarles» sustituye a «se omite» en la interfaz.)*
4. El texto del historial es idéntico al de la vista previa al confirmar.
   *(Precisado el 2026-12-23 por C19 y C25: «al confirmar» es pulsar «Simular» en el paso «Revisar»; el diálogo de confirmación desaparece.)*
5. Nada sale del navegador hacia Meta, la API del CRM ni terceros.
6. Sin `WA_MOCK_ENABLED=true`, o en producción, `/campaigns` responde 404, incluso antes de pedir sesión.
   *(2026-12-23: `/demo/campanas` se retiró.)*
7. Marcar, cancelar o pulsar Escape no cambia destinatarios, audiencias, borrador ni filtros.
8. En las tarjetas, «⋮» y casilla comparten la esquina superior derecha; área de 44 px; tocar el
   cuerpo alterna una vez.
9. En escritorio se ven a la vez destinatarios y mensaje; a 320 y 390 px no hay desborde horizontal.
   *(Sustituido el 2026-12-23 por C23 y C26: la vista previa siempre visible en el editor por pasos y el ancho sin desborde.)*
10. `/campaigns` exige sesión (sin ella va al login), se ve dentro del `AppShell` una sola vez y
    conserva la señal clara de simulación: sin envíos ni clientes reales.
11. La entrada de menú solo existe con la simulación habilitada; `Campañas` no aparece por tener
    `PEDIDOS` ni por tener IA encendida, y `Inventario`/`Pedidos` no dependen de Campañas.
12. El menú de escritorio (lateral y barra superior) y el cajón móvil comparten orden y
    visibilidad; `Ajustes` queda al final, una sola vez.

## Fuera de alcance

Envío real, persistencia en base de datos, permisos nuevos, plantillas aprobadas reales,
programación, costos, segmentos dinámicos, registro de bajas y borrado de audiencias o campañas.

> **Sustituido parcialmente el 2026-12-23 (rediseño aprobado):** duplicar y
> eliminar campañas y audiencias pasan a estar en alcance (con Deshacer;
> eliminar una campaña conserva su historial y eliminar una audiencia no borra
> contactos), según C15–C16 y C18. El resto de la lista sigue fuera de alcance.

## Alternativa descartada

Montar Campañas reales dentro de `(app)` con sesión y base de datos: exigía esquema y permisos
que hoy llevan otros equipos, y mezclaba datos reales con una maqueta. La integración actual
reutiliza el prototipo simulado y lo aísla tras la bandera de mocks.


## Enmienda 2026-12-23 — rediseño aprobado (simulación local)

- **Estado:** aprobada; implementación y verificación en la rama
  `feat/14-campanas-rediseno` (base `3014524`), ficha
  [campanas-rediseno](../../docs/contratos/issue-14/ramas/campanas-rediseno.md).
  Sigue siendo un prototipo simulado: no envía, no usa base ni API y conserva el
  candado de mocks.
- **Sustituye sin borrar:** la frase «editar los segmentos desde el contacto» y
  la lista de variables de «Qué hace»; el criterio 3 en su redacción («se
  omite» → «No enviarles»); el criterio 9 (pasa a C23 y C26); y el «borrado de
  audiencias o campañas» de «Fuera de alcance». Los criterios 1–8, 10–12
  siguen vigentes.
- **Un solo término:** en la interfaz se usa «audiencia»; «segmento» desaparece
  de pestañas, títulos, filtros, etiquetas, acciones, diálogos y textos de
  accesibilidad.
- **Decisiones de la sesión coordinadora (2026-12-23, revisables por el dueño):**
  1. `{{segmento}}` guardado: al leer, «para {{segmento}}» (y «a/de {{segmento}}»)
     se elimina con su preposición; en cualquier otro sitio se elimina solo la
     marca; se limpian espacios dobles y espacio antes de puntuación. Se avisa
     una vez de que el mensaje cambió. Las simulaciones ya guardadas NO se
     reescriben: conservan su texto exacto.
  2. Eliminar una audiencia: se quita de las campañas que la usan; salen quienes
     solo estaban por ella y se quedan los agregados a mano. El aviso dice
     cuántas campañas cambian. Deshacer restaura audiencia y campañas
     exactamente.
  3. Las simulaciones de una campaña eliminada siguen en el historial y siguen
     contando para el máximo mensual.
  4. Deshacer: un solo nivel (la última acción), 10 s, se pausa con foco o
     puntero encima, no persiste al recargar.
  5. Copias: «Nombre (copia)», y «(copia 2)»… si ya existe. La copia nace como
     borrador, sin simulaciones.
  6. «Ver simulaciones» abre Historial filtrado por esa campaña, con «Quitar
     filtro».
  7. El paso «Revisar» sustituye al diálogo de confirmación, porque no se envía
     nada. Si algún día hay envío real, hará falta confirmación explícita.
  8. La barra de selección ofrece «Seleccionar todos» sobre los visibles, como
     Envíos; «Marcar/Desmarcar filtrados» desaparece.
  9. «Sus audiencias» se edita en el menú de la persona, con Deshacer; el
     diálogo anterior desaparece. Si el cambio afecta a otras campañas, el aviso
     lo dice.

### Criterios nuevos (continúan la numeración)

13. **Lista y cabecera.** En `/campaigns`, la cabecera muestra
    el título a la izquierda y, cuando existe, la acción principal a la derecha
    (como Pedidos); las pestañas usan la variante compartida `subrayada`,
    alineadas a la izquierda, y el aviso de simulación permanece visible en
    todas las pestañas y en el editor; sin desborde horizontal a 1440, 390 y
    320 px.
14. **Tarjeta de campaña.** Tocar el cuerpo abre su editor. La tarjeta muestra el
    estado («Borrador» o «Simulada N veces»), un ejemplo del mensaje ya
    personalizado (sin `{{…}}` crudos) y «N de M la recibirían» con desglose
    «N tu mensaje · N plantilla · N no reciben» (M = suma de los tres; N = tu
    mensaje + plantilla). Con la campaña inicial: «5 de 8 la recibirían»,
    «2 tu mensaje · 3 plantilla · 3 no reciben».
15. **Menú de campaña.** «⋮» ofrece Editar, Ver simulaciones, Duplicar y
    Eliminar. «Ver simulaciones» abre Historial filtrado por esa campaña, con
    «Quitar filtro». Duplicar crea una campaña independiente llamada
    «Nombre (copia)», «(copia 2)»… según el primer sufijo libre, que nace como
    borrador y sin simulaciones; editar la copia no cambia la original.
    Eliminar se ejecuta con aviso Deshacer; su historial se conserva visible en
    Historial y sus simulaciones siguen contando para el máximo mensual;
    Deshacer restaura la campaña.
16. **Menú de audiencia.** «⋮» de una audiencia ofrece Crear campaña con esta
    audiencia (abre una campaña nueva que ya la incluye), Duplicar (copia
    independiente con los mismos contactos, llamada «Nombre (copia)»,
    «(copia 2)»… según el primer sufijo libre), Eliminar (con Deshacer; no borra
    contactos) y editar sus contactos. Eliminar una audiencia la quita de las
    campañas que la usan: salen quienes solo estaban por ella y se quedan los
    agregados a mano; el aviso dice cuántas campañas cambian y Deshacer
    restaura la audiencia y las campañas exactamente.
17. **Término único y retiro de `{{segmento}}`.** «Segmento» no aparece en la
    interfaz; solo «audiencia». El mensaje admite `{{nombre}}`,
    `{{primer_nombre}}` y `{{ciudad}}`; ni el mensaje ni las plantillas fijas
    contienen ni ofrecen `{{segmento}}`, y escribirla a mano la trata como
    variable desconocida: impide simular con el aviso correspondiente.
18. **Datos guardados con `{{segmento}}`.** Al leer `localStorage`, antes de
    validar y sin red, una migración idempotente procesa los textos guardados
    (`campanas[].mensaje` y cualquier plantilla guardada): si la marca aparece
    precedida por «para», «a» o «de» (también con mayúscula inicial y con o sin
    espacios internos, p. ej. «para {{segmento}}»), se elimina la preposición
    junto con la marca; en cualquier otra posición se elimina solo la marca;
    luego se limpian espacios dobles y el espacio antes de puntuación. Se avisa
    una sola vez de que el mensaje cambió (un único aviso aunque haya varios
    mensajes migrados). Las simulaciones ya guardadas en `historial` NO se
    reescriben: conservan su texto exacto. Repetir la lectura no cambia el
    texto; un valor inválido sigue restaurando los ejemplos con aviso.
19. **Editor en tres pasos.** El editor tiene los pasos «A quién», «Mensaje» y
    «Revisar», con avance y retroceso sin perder nada del borrador (nombre,
    audiencias marcadas, ajustes persona a persona, mensaje y reglas). El pie
    muestra «N de M la recibirían» y las acciones que corresponden: Atrás
    (salvo en el primer paso), Continuar (salvo en el último) y Simular en el
    último. El paso «Revisar» sustituye al diálogo de confirmación: «Simular»
    registra directamente, sin diálogo, porque no se envía nada; si algún día
    hay envío real hará falta confirmación explícita. Navegar entre pasos no
    registra simulaciones. Salir con cambios sin guardar pide confirmación y
    cancelar conserva el borrador.
20. **A quién: grupos y personas.** Primero se marcan audiencias completas
    (marcar una mete a todos sus contactos, sin duplicados; C1 sigue vigente) y
    después se ajusta persona por persona. Los filtros son «En la campaña»,
    «La reciben», «No la reciben» y «Fuera de la campaña». Cada tarjeta muestra
    el origen («Por Mayoristas», «La agregaste tú») y una sola etiqueta de
    resultado o motivo; si está fuera de la campaña, «Fuera de la campaña».
21. **Selección en A quién.** Sigue la regla común de tarjetas: tocar el cuerpo
    selecciona una vez, la casilla está arriba a la derecha (área ≥ 44 px) y la
    barra aparece solo con selección, con «Seleccionar todos» sobre los
    visibles (como Envíos; no toca marcas ocultas; «Marcar/Desmarcar filtrados»
    desaparece) y las acciones aplicables: «Quitar de la campaña», «Agregar a
    la campaña» y «Cancelar». Marcar, cancelar o salir con Escape no cambia la
    campaña; quitar o agregar se aplica solo al grupo que corresponde y se
    puede deshacer con Deshacer; al quitar la última marca se sale de la
    selección.
22. **Menú de persona.** «⋮» de una persona ofrece Ver su mensaje,
    Quitar de la campaña o Agregar a la campaña según su pertenencia, y Sus
    audiencias. «Sus audiencias» se edita en el propio menú (el diálogo
    anterior desaparece): se marcan varias; cada cambio se guarda en las
    audiencias y conserva el borrador de la campaña, se puede deshacer con
    Deshacer y, si afecta a otras campañas, el aviso lo dice.
23. **Vista previa.** En escritorio está siempre visible en el editor, también
    al escribir el mensaje, y muestra a la última persona tocada con el
    selector «Ver el mensaje de». Si la persona está fuera de la campaña, dice
    «Así le llegaría si la agregas»; si no recibiría nada, muestra el motivo.
    Elegir en la vista previa no cambia la campaña. En móvil se ofrece el botón
    «Ver mensaje» para mostrar la misma vista previa.
24. **Mensaje y reglas visibles.** Los datos se insertan en la posición del
    cursor con botones «+ Primer nombre», «+ Nombre completo» y «+ Ciudad».
    «Qué hacer sin conversación en 24 h» ofrece usar plantilla o «No enviarles»
    (sustituye a «se omite»), y se elige el máximo de campañas por cliente al
    mes.
25. **Reglas, aislamiento e historial conservados.** Siguen valiendo las reglas
    del motor (C1–C4 y C12–C13), el aislamiento total en el navegador (0
    peticiones a `/api/*`, Meta o terceros; solo `localStorage`), el candado de
    mocks (C6 y C10: 404 sin `WA_MOCK_ENABLED=true` fuera de producción) y que
    el texto del historial es idéntico al de la vista previa al pulsar «Simular»
    en el paso «Revisar»; el historial sobrevive al eliminar una campaña, sus
    simulaciones siguen contando para el máximo mensual y las simulaciones
    antiguas no se reescriben con la migración (C18).
26. **Accesibilidad y responsive.** Todo el recorrido se puede hacer con
    teclado, con orden lógico de Tab, foco visible y áreas de 44 px; Espacio o
    Enter alternan una vez; Escape sale de la selección sin actuar en campos de
    texto, diálogos ni menús; a 320 y 390 px no hay desborde horizontal y a 1440
    px se ve la vista previa; la selección no mueve el contenido.
27. **Deshacer.** Las acciones con Deshacer (eliminar campaña, eliminar audiencia
    con sus campañas, quitar/agregar personas y cambios de Sus audiencias)
    comparten un solo nivel: solo la última acción. El aviso permanece 10 s y se
    pausa mientras el foco o el puntero están encima; no persiste al recargar.
    Deshacer restaura el estado exacto anterior (la campaña o audiencia
    eliminada, las campañas afectadas por quitar una audiencia, o los
    destinatarios/audiencias previos).
