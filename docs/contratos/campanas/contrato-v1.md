# Campañas simuladas · contrato funcional v1 (issue #14, C01–02 y C12–14)

- **Estado:** prototipo en `feat/14-campanas` e integrante autenticado `/campaigns` en la tanda 1 (checkout sobre `08b9088`), sin commit ni integración publicados. Spec [100](../../../specs/100-campanas-simuladas/spec.md) y [101](../../../specs/101-navegacion-por-areas/spec.md).
- **Naturaleza:** simulación con datos ficticios. No envía, no usa la base ni la API del CRM y no es Pruebas del asistente (Laboratorio de IA).

## Acceso

- `GET /demo/campanas` es el prototipo público independiente. Existe solo con `WA_MOCK_ENABLED=true` y `NODE_ENV≠production`; en otro caso 404. Sin sesión: no hay datos que proteger.
- `GET /campaigns` es la misma simulación dentro de la app autenticada y su `AppShell`. Exige sesión (sin ella va al login), reutiliza el prototipo sin shell ni selector de tema propios y tampoco mezcla datos reales. Igual que `/demo/campanas`, solo existe con `WA_MOCK_ENABLED=true` fuera de producción; en otro caso 404, antes de pedir sesión (el layout del segmento comprueba el candado).
- La entrada **Campañas** (icono `Megaphone`) vive en **Gestión comercial**, antes de Resultados, y solo aparece si la simulación está habilitada. No depende de `PEDIDOS` ni del interruptor de IA. El orden completo del menú está en [spec 101](../../../specs/101-navegacion-por-areas/spec.md).
- Ambas rutas muestran la señal clara **Simulación**: no envía mensajes, no se conecta con WhatsApp ni usa clientes reales; el historial se guarda solo en este navegador.

## Datos (solo `localStorage`, clave `ferrychat-demo-campanas-v1`)

| Entidad | Campos |
|---|---|
| Audiencia | `id, nombre, descripcion, contactoIds[]` (muchos a muchos) |
| Campaña | `id, nombre, mensaje, audienciaIds[], agregadosIds[], quitadosIds[], plantillaId, fueraDeVentana: plantilla\|omitir, topeMensual` |
| Simulación | `id, campanaId, nombreCampana, fecha, resultados[{contactoId, nombre, estado, motivo, texto}]` |

Contactos y plantillas son fijos (`src/lib/campanas/datos-ficticios.ts`), sin correo y con teléfonos no asignables (`+593 00 000 00NN`). Lo guardado se valida con Zod; si no cumple, se restauran los ejemplos y se avisa.

## Reglas

1. **Destinatarios** = miembros de las audiencias elegidas ∪ agregados a mano − quitados a mano; sin duplicados. Volver a marcar una audiencia recupera a sus miembros quitados.
2. **Orden de exclusión:** baja → sin consentimiento → frecuencia → fuera de ventana (si se eligió omitir) → dato faltante. Se muestra el primer motivo.
3. **Frecuencia:** excluye si (campañas previas ficticias + simulaciones guardadas de los últimos 30 días en las que no fue excluido) ≥ tope (por defecto 2). Es política del negocio, no límite de Meta.
4. **Ventana:** abierta si el último entrante tiene menos de 24 h. La referencia es un reloj fijo de demo (`2026-12-23T15:00Z`) para que el resultado sea reproducible. Sin entrante = cerrada.
5. **Fuera de ventana:** plantilla simulada (con las mismas variables; no está aprobada por Meta) u omitir. Nunca se cambia el texto sin mostrarlo.
6. **Variables:** `nombre`, `primer_nombre`, `ciudad`, `segmento` (primera audiencia elegida que contiene al contacto; si se agregó a mano, la primera a la que pertenezca). Variable desconocida: impide simular. Dato vacío: excluye al contacto.
7. **Vista previa = historial:** ambos usan `evaluarDestinatario`; el historial guarda una copia del texto.
8. **Confirmación** obligatoria; declara que no se envía nada y desglosa texto libre, plantilla y excluidos.

## Selección en tarjetas (editor y Audiencias)

Aprobado 2026-12-23: **solo en las tarjetas de Campañas**, la casilla va arriba a la **derecha**. Sustituye aquí a la esquina izquierda de [tarjetas v1](../ui/tarjetas-v1.md); el resto de superficies no cambia en esta rama.

1. **Marcar es transitorio.** No cambia destinatarios, exclusiones, audiencias ni borradores. Se aplica con «Incluir en / Quitar de la campaña» o «Añadir a / Quitar de la audiencia».
2. **Pertenencia visible aparte de la marca:** «En la campaña · por <segmentos>», «· añadido a mano», «Fuera · quitado a mano», «Fuera de la campaña»; en Audiencias, «En / Fuera de esta audiencia».
3. **Reposo:** «⋮» con acciones reales (incluir o quitar, editar segmentos, ver su mensaje; en Audiencias, añadir o quitar). La casilla sigue en el orden de Tab y aparece con foco de teclado.
4. **Selección:** tocar el cuerpo o la casilla alterna una vez; todas las casillas visibles, área de 44 px; al quitar la última marca se sale. El contenido no se mueve.
5. **Filtros:** «Marcar / Desmarcar filtrados» no toca las marcas ocultas, y la barra dice cuántas hay ocultas. Se busca por nombre, teléfono o ciudad.
6. **Salir:** «Cancelar selección» o Escape. Escape no actúa con un diálogo abierto, en campos de texto, desplegables o menús, ni en una pestaña oculta.
7. **Segmentos del contacto** (solo en el editor): varios a la vez; se guardan en las audiencias al aplicar, aunque el borrador de campaña no esté guardado.

### Sustitución futura

`src/components/campanas/seleccion-en-tarjeta.tsx` es el único punto a cambiar cuando la selección en esquina compartida esté integrada: `CasillaEnEsquina` → `SeleccionEnEsquina`, `alClicCuerpo` → el de `lista/clic-cuerpo`, `useEscapeSinFoco` → el de `lista/use-escape-sin-foco`. Antes de cambiar, comprobar Escape con el foco en `<main tabindex="-1">`, que aquí debe salir de la selección. El color de hover común llegará con `globals.css` de esa rama; hoy se usa `.tarjeta-lista` tal como está en `350dd72`.

## Lo que un envío real tendría que añadir (no decidido aquí)

Esquema y migración, permisos en servidor (C10), consentimiento y baja auditables, plantillas aprobadas, envío por `src/lib/meta/client.ts` respetando `windowMsFor`, idempotencia y costos. Requiere su propio ADR o spec.
