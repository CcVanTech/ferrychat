# Campañas simuladas · contrato funcional v1 (issue #14, C01–02 y C12–14)

- **Estado:** prototipo en `feat/14-campanas` e integrante autenticado `/campaigns` en la tanda 1 (checkout sobre `08b9088`), sin commit ni integración publicados. Spec [100](../../../specs/100-campanas-simuladas/spec.md) y [101](../../../specs/101-navegacion-por-areas/spec.md).
- **Naturaleza:** simulación con datos ficticios. No envía, no usa la base ni la API del CRM y no es Pruebas del asistente (Laboratorio de IA).

> **Enmienda 2026-12-23 (rediseño aprobado, rama `feat/14-campanas-rediseno`, base `3014524`).**
> Ajusta solo lo que contradice el diseño: termina con «segmento» en la interfaz,
> retira `{{segmento}}`, alinea lista y editor con Pedidos, y pone en alcance
> duplicar y eliminar. Motivo: unificar el término «audiencia», no exponer el
> nombre interno de un grupo y conservar una simulación fiel y segura. Spec
> [100, criterios 13–27](../../../specs/100-campanas-simuladas/spec.md); ficha
> [campanas-rediseno](../issue-14/ramas/campanas-rediseno.md). Lo no señalado
> sigue vigente.

## Acceso

- `GET /demo/campanas` es el prototipo público independiente. Existe solo con `WA_MOCK_ENABLED=true` y `NODE_ENV≠production`; en otro caso 404. Sin sesión: no hay datos que proteger.
- `GET /campaigns` es la misma simulación dentro de la app autenticada y su `AppShell`. Exige sesión (sin ella va al login), reutiliza el prototipo sin shell ni selector de tema propios y tampoco mezcla datos reales. Igual que `/demo/campanas`, solo existe con `WA_MOCK_ENABLED=true` fuera de producción; en otro caso 404, antes de pedir sesión (el layout del segmento comprueba el candado).
- La entrada **Campañas** (icono `Megaphone`) vive en **Gestión comercial**, antes de Resultados, y solo aparece si la simulación está habilitada. No depende de `PEDIDOS` ni del interruptor de IA. El orden completo del menú está en [spec 101](../../../specs/101-navegacion-por-areas/spec.md).
- Ambas rutas muestran la señal clara **Simulación**: no envía mensajes, no se conecta con WhatsApp ni usa clientes reales; el historial se guarda solo en este navegador. (2026-12-23: el aviso queda visible en todas las pestañas y en el editor.)

## Datos (solo `localStorage`, clave `ferrychat-demo-campanas-v1`)

| Entidad | Campos |
|---|---|
| Audiencia | `id, nombre, descripcion, contactoIds[]` (muchos a muchos) |
| Campaña | `id, nombre, mensaje, audienciaIds[], agregadosIds[], quitadosIds[], plantillaId, fueraDeVentana: plantilla\|omitir, topeMensual` |
| Simulación | `id, campanaId, nombreCampana, fecha, resultados[{contactoId, nombre, estado, motivo, texto}]` |

Contactos y plantillas son fijos (`src/lib/campanas/datos-ficticios.ts`), sin correo y con teléfonos no asignables (`+593 00 000 00NN`). Lo guardado se valida con Zod; si no cumple, se restauran los ejemplos y se avisa. (2026-12-23: las plantillas fijas retiran `{{segmento}}`; los mensajes guardados con `{{segmento}}` se migran al abrir, ver Regla 6; las simulaciones ya guardadas no se reescriben.)

## Reglas

1. **Destinatarios** = miembros de las audiencias elegidas ∪ agregados a mano − quitados a mano; sin duplicados. Volver a marcar una audiencia recupera a sus miembros quitados.
2. **Orden de exclusión:** baja → sin consentimiento → frecuencia → fuera de ventana (si se eligió omitir) → dato faltante. Se muestra el primer motivo.
3. **Frecuencia:** excluye si (campañas previas ficticias + simulaciones guardadas de los últimos 30 días en las que no fue excluido) ≥ tope (por defecto 2). Es política del negocio, no límite de Meta. (2026-12-23: las simulaciones de una campaña eliminada siguen en el historial y siguen contando para el máximo mensual.)
4. **Ventana:** abierta si el último entrante tiene menos de 24 h. La referencia es un reloj fijo de demo (`2026-12-23T15:00Z`) para que el resultado sea reproducible. Sin entrante = cerrada.
5. **Fuera de ventana:** plantilla simulada (con las mismas variables; no está aprobada por Meta) u omitir (2026-12-23: en la interfaz, «No enviarles»; el valor guardado sigue siendo `omitir`). Nunca se cambia el texto sin mostrarlo.
6. **Variables** (2026-12-23: se retira `segmento` porque mostraría al cliente el nombre interno de la audiencia): `nombre`, `primer_nombre`, `ciudad`. Escribir `{{segmento}}` u otra variable desconocida impide simular. Dato vacío: excluye al contacto. Los datos guardados con `{{segmento}}` (con o sin espacios internos) siguen abriendo mediante una migración local, previa a la validación, idempotente y sin red: al leer, «para {{segmento}}», «a {{segmento}}» y «de {{segmento}}» (también con mayúscula inicial) se eliminan con su preposición; en cualquier otra posición se elimina solo la marca; después se limpian espacios dobles y espacio antes de puntuación. Se avisa una sola vez de que el mensaje cambió, aunque haya varios migrados. Las simulaciones ya guardadas no se reescriben: conservan su texto exacto. Repetir la lectura no cambia el texto y un valor inválido sigue restaurando los ejemplos con aviso.
7. **Vista previa = historial:** ambos usan `evaluarDestinatario`; el historial guarda una copia del texto. (2026-12-23: la vista previa del editor puede mostrar a una persona fuera de la campaña como «Así le llegaría si la agregas» y, si no recibiría nada, el motivo; previsualizar no cambia destinatarios. El historial sigue guardando solo lo simulado.)
8. **Confirmación:** el paso «Revisar» del editor la sustituye; al pulsar «Simular» se registra directamente en el historial, sin diálogo, porque no se envía nada y se desglosa texto libre, plantilla y excluidos. Si algún día hay envío real, hará falta confirmación explícita. (2026-12-23.)

## Selección en tarjetas (editor y Audiencias)

Aprobado 2026-12-23: **solo en las tarjetas de Campañas**, la casilla va arriba a la **derecha**. Sustituye aquí a la esquina izquierda de [tarjetas v1](../ui/tarjetas-v1.md); el resto de superficies no cambia en esta rama. (Rediseño 2026-12-23: la barra aparece solo con selección y solo ofrece acciones aplicables; ver más abajo.)

1. **Marcar es transitorio.** No cambia destinatarios, exclusiones, audiencias ni borradores. Se aplica con «Quitar de la campaña» / «Agregar a la campaña» (2026-12-23: sustituyen a «Incluir en / Quitar de la campaña») o «Añadir a / Quitar de la audiencia».
2. **Origen y una sola etiqueta (2026-12-23).** Cada tarjeta de A quién muestra el origen («Por Mayoristas», «La agregaste tú») y una sola etiqueta de resultado o motivo; si está fuera de la campaña, «Fuera de la campaña». Sustituye a las etiquetas de pertenencia con «segmentos» («En la campaña · por <segmentos>», etc.). En Audiencias se conserva «En / Fuera de esta audiencia».
3. **Reposo:** «⋮» con sus acciones. En A quién: Ver su mensaje, Quitar de la campaña o Agregar a la campaña y Sus audiencias (2026-12-23: «Editar segmentos» pasa a «Sus audiencias»). En la lista de Audiencias: Crear campaña con esta audiencia, Duplicar, Eliminar (con Deshacer; no borra contactos) y editar sus contactos. La casilla sigue en el orden de Tab y aparece con foco de teclado.
4. **Selección:** tocar el cuerpo o la casilla alterna una vez; todas las casillas visibles, área de 44 px; al quitar la última marca se sale. La barra aparece solo con selección y ofrece «Seleccionar todos» sobre los visibles, como Envíos (no toca las marcas ocultas), más las acciones aplicables («Quitar de la campaña», «Agregar a la campaña», «Cancelar»); quitar/agregar se puede deshacer con Deshacer. «Marcar / Desmarcar filtrados» desaparece. El contenido no se mueve. (2026-12-23.)
5. **Filtros:** en A quién, «En la campaña», «La reciben», «No la reciben» y «Fuera de la campaña» (2026-12-23: sustituyen a los filtros anteriores). Se busca por nombre, teléfono o ciudad; «Seleccionar todos» abarca solo los visibles.
6. **Salir:** «Cancelar» o Escape. Escape no actúa con un diálogo abierto, en campos de texto, desplegables o menús, ni en una pestaña oculta. (2026-12-23: «Cancelar» sustituye a «Cancelar selección».)
7. **Audiencias del contacto** (solo en el editor, «Sus audiencias» desde 2026-12-23): varias a la vez, editadas en el menú de la persona (el diálogo anterior desaparece); se guardan en las audiencias y conservan el borrador de campaña aunque no esté guardado. Se puede deshacer con Deshacer y, si el cambio afecta a otras campañas, el aviso lo indica.

### Componentes compartidos (corrección 2026-12-23)

`src/components/campanas/seleccion-en-tarjeta.tsx` fue retirado en `63ef39e`; la selección de Campañas usa los componentes compartidos `SeleccionEnEsquina`, `alClicCuerpo` y `useEscapeSinFoco`. No hace falta adaptador propio.

## Deshacer (2026-12-23)

Las acciones con Deshacer —eliminar campaña, eliminar audiencia con sus campañas, quitar o agregar personas y cambios de «Sus audiencias»— comparten un solo nivel: solo la última acción. El aviso permanece 10 s y se pausa mientras el foco o el puntero están encima; no persiste al recargar. Deshacer restaura el estado exacto anterior (la campaña o audiencia eliminada, las campañas afectadas por quitar una audiencia, o los destinatarios/audiencias previos).

## Rediseño aprobado el 2026-12-23 (lo que añade o cambia)

- **Lista:** cabecera como Pedidos (título a la izquierda, acción principal a la derecha cuando existe), pestañas compartidas en variante `subrayada` alineadas a la izquierda y aviso de simulación siempre visible. Motivo: misma lectura que Pedidos y señal de simulación permanente.
- **Tarjeta de campaña:** tocar el cuerpo abre el editor; muestra estado, ejemplo del mensaje ya personalizado y «N de M la recibirían» con desglose (tu mensaje / plantilla / no reciben). «⋮»: Editar, Ver simulaciones (abre Historial filtrado por esa campaña, con «Quitar filtro»), Duplicar (copia independiente llamada «Nombre (copia)», «(copia 2)»… según el primer sufijo libre; nace como borrador y sin simulaciones) y Eliminar (con Deshacer). Eliminar una campaña conserva su historial y sus simulaciones siguen contando para el máximo mensual.
- **Audiencias:** «⋮» ofrece Crear campaña con esta audiencia, Duplicar (mismo criterio de nombre que las campañas), Eliminar (con Deshacer; no borra contactos) y editar sus contactos. Eliminar una audiencia la quita de las campañas que la usan: salen quienes solo estaban por ella y se quedan los agregados a mano; el aviso dice cuántas campañas cambian y Deshacer restaura la audiencia y las campañas exactamente. Duplicar y eliminar entran en alcance; sustituyen su exclusión en la spec 100.
- **Editor en tres pasos:** «A quién», «Mensaje» y «Revisar», con ida y vuelta sin perder el borrador. Pie con «N de M la recibirían» y Continuar / Atrás / Simular. «Revisar» sustituye al diálogo de confirmación (Regla 8). A quién empieza por audiencias completas y luego ajusta persona por persona; cada tarjeta lleva origen y una sola etiqueta.
- **Vista previa:** siempre visible en escritorio, también al escribir; sigue a la última persona tocada, con selector «Ver el mensaje de». Si está fuera de la campaña, «Así le llegaría si la agregas»; si no recibiría nada, el motivo. En móvil, botón «Ver mensaje».
- **Mensaje:** botones «+ Primer nombre», «+ Nombre completo» y «+ Ciudad» que insertan en el cursor; opción fuera de 24 h (plantilla o «No enviarles») y máximo por cliente al mes.
- **Preservado:** reglas del motor, aislamiento en el navegador, candado de mocks, historial idéntico a la vista previa y accesibilidad (teclado, foco, 44 px, 320/390 px sin desborde).

## Lo que un envío real tendría que añadir (no decidido aquí)

Esquema y migración, permisos en servidor (C10), consentimiento y baja auditables, plantillas aprobadas, envío por `src/lib/meta/client.ts` respetando `windowMsFor`, idempotencia y costos. Requiere su propio ADR o spec.
