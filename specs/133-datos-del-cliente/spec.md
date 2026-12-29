# 133 — Datos del cliente, exportar/importar contactos y nota de cobro

Carril completo: migración, permiso nuevo y cambios en la API interna. **Diseño previo al código.**

## Problema

El CRM no guarda cédula/RUC, correo ni ciudad del cliente; la lista de contactos no se puede sacar ni
devolver desde Excel; y el seguimiento de cobro solo tiene fecha, sin decir qué se acordó.

## Reglas de acceso (quién ve qué)

«Ve la cédula» = **sesión de una persona** con `contactos.editar`. Todo lo demás (solo
`contactos.ver`, llave de API, app OAuth/MCP, cerebro) **no la recibe** en ninguna respuesta, no puede
buscarla ni provocar un aviso que la revele. La clave se **omite** (no viaja `null`).

| Perfil (política aplicada) | Ver contacto, correo, ciudad | Cédula ver/editar/buscar | Exportar CSV | Importar CSV | Nota de cobro ver / editar |
|---|---|---|---|---|---|
| Propietario | sí | sí | sí | sí | sí / sí |
| Admin | sí | sí | sí | sí | sí / sí |
| Supervisor | sí | sí | no¹ | no¹ | sí / sí |
| Vendedor | sí | sí | no¹ | no¹ | sí / sí |
| Bodega | no | no | no | no | no / no |
| Personalizado | `contactos.ver` | `contactos.editar` | `contactos.exportar` | `contactos.importar` | `pedidos.ver` / `pedidos.operar` |
| Llave API / OAuth / MCP | sin los 3 campos | nunca | nunca | nunca | nunca |

¹ Concedible por excepción. Sin política aplicada (instalación antigua): los miembros editan
contactos como hoy, así que ven la cédula; **exportar** queda solo para `owner` y `admin`.

## A. Cédula/RUC, correo y ciudad

- Los tres son opcionales. Se ven y editan en la ficha (directorio y panel de la Bandeja) y en «Nuevo
  contacto». El alta rápida dentro de «Nuevo pedido» no cambia.
- **Correo y ciudad:** visibles con `contactos.ver`, editables con `contactos.editar`. Correo con
  formato válido, máx. 254; ciudad máx. 80.
- **Ciudad:** el contacto ya puede tener ciudad en su dirección principal (091). Se muestra la del
  contacto y, si está vacía, la de la dirección. Escribir la del contacto no toca direcciones.
- **Validación de cédula/RUC:** se quitan espacios, puntos y guiones; debe quedar en 10 dígitos
  (cédula) o 13 (RUC). Otra cosa es error.
  - El **dígito verificador solo avisa**, y solo en cédulas de 10 dígitos. No se valida el RUC: los
    de sociedades y entidades públicas usan otras reglas y el SRI emite números que no las cumplen;
    rechazar un documento real frena una venta, y un aviso ya detecta el error de tecleo.
  - **Sin pasaportes** en esta versión (ver pregunta 2): admitir texto libre quita toda validación.
- **Repetidas:** se avisa, no se bloquea («Esta cédula también está en: Ana Pérez»), con enlace.
  Cuentan los archivados. Cédula y RUC de la misma persona no se consideran repetidos.
- **Búsqueda:** la caja del directorio encuentra por cédula (texto solo numérico, desde 3 dígitos; ese texto va por POST y no queda
  en la dirección) solo a quien la ve. La
  misma regla vale para todo lo que usa `GET /api/contacts?q=`. Bandeja y Pipeline no cambian.

## B. Exportar a CSV

- Botón «Exportar» en Contactos, solo con `contactos.exportar` (nuevo; requiere `contactos.ver`;
  marcado como delicado). Independiente de `datos.exportar`.
- **Exporta lo filtrado en pantalla** (búsqueda, etapa, prioridad, saldo, archivados), todas las
  páginas. Archivados: solo si «ver archivados» está activo. Sin teléfono: se incluyen, con la celda
  vacía. Sale exactamente lo que la pantalla enseña (mismas reglas de búsqueda).
- Columnas: `id;nombre;telefono;cedula;correo;ciudad`. Sin `contactos.editar` **no existe** la columna
  `cedula`. Sin notas, ficha, saldo ni consentimiento.
- Formato del inventario (131): `;`, BOM, CRLF, `'` delante de lo que Excel tomaría por fórmula.
- Para sobrevivir a Excel sin apóstrofos:
  - teléfono agrupado `593 99 123 4567` (no se vuelve número ni notación científica);
  - cédula `171234567-8` y RUC `171234567-8001` (quedan como texto y conservan el cero inicial).
- Un nombre que es el propio teléfono sale vacío; al importar, un nombre que es un número (o en
  notación científica) se ignora con aviso y no reemplaza el actual.
- `id` identifica al contacto al reimportar, también a los sin teléfono o de Instagram/Messenger.
- Cada exportación queda en Actividad: quién, cuándo y cuántos. Nunca datos ni filtros. Si no se
  puede anotar, no sale el archivo.

## C. Importar

- Plantilla, «¿Qué va en cada columna?» y vista previa incluyen `cedula`, `correo`, `ciudad`
  (opcionales). La plantilla no lleva `id`.
- **Hoy:** a quien ya existe (por identidad o teléfono de WhatsApp) no se le cambia nada, salvo la
  pausa del agente si se marca. Sigue igual por defecto.
- **Nuevo:** casilla «Actualizar también los contactos que ya existen», apagada por defecto, solo con
  `contactos.editar`. Encendida: cada celda **llena** reemplaza; una **vacía nunca borra**. Se
  actualizan nombre (queda como `manual`), cédula, correo y ciudad. El teléfono y la identidad nunca
  se cambian.
- Se empareja por `id` (de esta organización) y, si no hay o no existe, por teléfono. Con `id` válido
  el teléfono puede venir vacío.
- La ciudad igual a la de la dirección principal no se copia al contacto.
- Sin `contactos.editar` la columna `cedula` se ignora y la vista previa lo dice. No se emiten avisos
  de cédula.
- Una celda mala de cédula o correo **no descarta el renglón**: se importa sin ese dato y se informa.
- Cero perdido: 9 o 12 dígitos se completan con `0` solo si el dígito verificador de la cédula (10
  primeros) cuadra; la vista previa lo indica.
- Notación científica: en cédula/RUC se informa y no se importa ese dato; en teléfono, el renglón se
  rechaza como hoy, salvo que traiga `id` (se actualiza sin tocar el teléfono). Los dígitos perdidos
  no se recuperan.
- El resultado informa nuevos, actualizados, ya existentes, omitidos y cédulas repetidas (cantidad).
- Sigue el máximo de 2000 renglones; exportar no tiene tope (el aviso lo dice al pasar de 2000).

## D. Nota del seguimiento de cobro

- En «Seguimiento de cobro»: campo de hasta 200 caracteres, con «Nota interna del equipo. No se envía
  ningún mensaje al cliente.»
- La ve quien ve el pedido (`pedidos.ver`) y la edita quien opera pedidos (`pedidos.operar`).
- Requiere fecha. **«Quitar fecha» borra también la nota** (pregunta 1). Se puede cambiar la nota sin
  cambiar la fecha.
- Con el pedido pagado o cancelado la sección se oculta, como hoy; el dato se conserva.
- No aparece en etiquetas, envíos, avisos internos, pedidos sin contacto identificado, API v1, bot,
  despacho, eventos, Actividad ni logs.

## Criterios de aceptación

1. Solo con `contactos.ver`: ninguna respuesta contiene la clave `cedula`; `?q=<cédula>` no devuelve
   a nadie por ese motivo; la exportación (si la tiene) no trae la columna.
2. Llave `read` y `operate`, y MCP: respuestas idénticas en forma a las de hoy.
3. `/api/bot/context` y el cuerpo firmado del despacho no cambian ni un byte de forma.
4. Exportar → abrir y guardar en Excel en español → importar con «Actualizar»: cero cambios de datos,
   cédula con cero inicial y teléfonos intactos, sin duplicados (incluye Instagram y sin teléfono).
5. Celdas vacías no borran; reimportar el mismo archivo no cambia nada.
6. Cada exportación deja una línea en Actividad; si la auditoría falla, no hay archivo.
7. La nota de 201 caracteres da 422; quitar la fecha la borra; no se envía ningún mensaje.

## Casos infelices

| Caso | Resultado |
|---|---|
| Cédula de 11 dígitos o con letras | 422 en la ficha; en importación, renglón sin cédula |
| Dígito verificador que no cuadra | Se guarda, con aviso |
| Correo inválido / ciudad larga | 422 / se informa y no se importa la celda |
| Exportar sin permiso | 403, sin botón |
| `actualizar` sin `contactos.editar` | 403, no se importa nada |
| `id` de otra organización o inventado | Se ignora; empareja por teléfono o rechaza el renglón |
| Teléfono del renglón distinto al del `id` | Se actualiza lo demás; el teléfono no cambia y se informa |
| Dos renglones para el mismo contacto | Vale el primero; el segundo, «repetido» |
| Nota sin fecha | 422 |
| Pedido que deja de ser elegible al guardar | 409 `no_elegible`, como hoy |

## Borrado real de una persona (118, pendiente)

Cuando se implemente, **debe** vaciar la nota del seguimiento (`payment_follow_up_note`) de los
pedidos que conserve y eliminar la cédula/RUC, el correo y la ciudad del contacto. El ensayo
`ensayo-borrado-privacidad.test.ts` ya limpia la nota.

## Fuera de alcance

Pasaportes; validar contra SRI/Registro Civil; unificar duplicados; exportar notas, ficha o
consentimientos; campos nuevos en API v1, MCP, bot, despacho o conversiones de Meta; cédula en
etiquetas o facturas; historial de cambios de la nota.

## Preguntas al dueño (el diseño asume la recomendación)

1. Al quitar la fecha de seguimiento, ¿se borra la nota? **Recomendado: sí**; la nota explica ese
   seguimiento y no debe reaparecer meses después.
2. ¿Hacen falta pasaportes? **Recomendado: no por ahora**; si el negocio factura a extranjeros, se
   añade un tipo de documento aparte.
3. ¿Correo y ciudad visibles con solo «Ver contactos»? **Recomendado: sí**, como el teléfono.
4. ¿Importar puede actualizar contactos existentes? **Recomendado: sí**, con casilla apagada por
   defecto; sin ella, editar en Excel y reimportar no cambiaría nada.
