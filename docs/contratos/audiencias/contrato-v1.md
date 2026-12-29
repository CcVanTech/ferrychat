# Audiencias reales · contrato funcional v1 (issue #14, C01–02 y C12–14; 4.1)

**Borrador verificable, 23/12/2026.** Concreta C01–02 y C12–14 del [contrato funcional](../issue-14/contrato-v1.md) y P12–P14 de [decisiones](../issue-14/decisiones.md) para el paso 4.1 (`feat/14-audiencias`). No hay código de audiencias reales en `feat/issue-14-tanda-1` (`0390a0e`): el prototipo simulado de [Campañas](../campanas/contrato-v1.md) ([spec 100](../../../specs/100-campanas-simuladas/spec.md)) sigue siendo ficción local y no se toca. [Ficha de rama](../issue-14/ramas/audiencias.md) · [Plan](../issue-14/plan.md) · [Privacidad](../privacidad/contrato-v1.md) · [Permisos](../permisos/contrato-v1.md).

Marcas: **[A]** acuerdo aprobado · **[P]** propuesta por defecto, no acordada · **D-n** decisión abierta (§4).

## 1. Situación actual (contraste con el código)

| # | Hallazgo | Fuente |
|---|---|---|
| H1 | Audiencias existe solo en la simulación: `localStorage` (`ferrychat-demo-campanas-v1`), contactos ficticios y `contactoIds[]` muchos-a-muchos; sin base ni API. | `src/lib/campanas/tipos.ts`, `almacen.ts`, `datos-ficticios.ts` |
| H2 | Reglas simuladas ya probadas: unión sin duplicados; agregado/quitado manual; exclusión baja → sin consentimiento → frecuencia → fuera de ventana → dato faltante (primer motivo); ventana fija `VENTANA_MS = 24 h`; plantilla u omitir; vista previa = historial (`evaluarDestinatario`). | `src/lib/campanas/motor.ts`, `tests/unit/campanas-simulacion.test.ts` |
| H3 | Datos reales: `contact` tiene `name`, `phone` (opcional), `channel`, `origin`, `source`, `ficha`, `notes`, `archived_at`, `ai_paused`; **no** tiene consentimiento, baja, etiqueta ni ciudad. La ciudad está en `contact_address.city` (principal). | `src/lib/db/schema.ts`, `src/server/contactos-directorio.ts` |
| H4 | La ventana real depende del canal: `windowMsFor(channel)` (WhatsApp/Instagram/Messenger 24 h; TikTok 48 h) y `replyWindow(channel, lastInboundAt)`; el último entrante es `conversation.last_inbound_at`; sin entrante no hay ventana. | `src/server/channels/capabilities.ts`, `src/server/inbox/window.ts` |
| H5 | Plantillas: tabla `template` con `status` (`draft`/`pending`/`approved`/`rejected`), `language` y `body` con parámetros posicionales; las de la simulación no están aprobadas. | `src/lib/db/schema.ts`, `src/app/api/templates/route.ts` |
| H6 | Catálogo 098 sin clave de audiencias/campañas; simulación tras mocks y no tras bandera de producto; motor de permisos sin cablear (2.1 parcial). | `src/lib/permisos/catalogo.ts`, [contrato de permisos](../permisos/contrato-v1.md) |
| H7 | No hay frecuencia real ni historial de campañas: la simulación cuenta sus propias simulaciones guardadas en 30 días. 4.2 traerá envíos/historial. | `src/lib/campanas/motor.ts` |
| H8 | No hay consentimiento, baja ni supresión reales; 2.3 los persiste y 4.1 solo los consulta. | [contrato de privacidad](../privacidad/contrato-v1.md) |

## 2. Reglas propuestas

### 2.1 Modelo mínimo (minimización)

- [P] `audience` (`organization_id`, `id`, `name`, `description`, `created_by_user_id`, timestamps) y `audience_member` (`organization_id`, `audience_id`, `contact_id`, `added_by_user_id`, `added_at`; único por audiencia+contacto; FK `contact_id` ON DELETE CASCADE; FK compuestas por organización como en el resto del esquema).
- **Muchos-a-muchos [A P14]**: un contacto pertenece a varias audiencias; sin etiqueta única ni jerarquía. Sin segmentos automáticos ni reglas dinámicas en 4.1.
- **Minimización [P]:** la audiencia guarda solo IDs y metadatos; nunca copia nombre, teléfono, ciudad, consentimiento ni estado. Toda evaluación lee el estado vigente (contacto, dirección, conversación, consentimiento/baja de 2.3, historial de envíos).
- Borrar un contacto lo saca de toda audiencia por cascada; borrar una audiencia no borra contactos. No quedan miembros huérfanos ni IDs que revivan contactos reimportados.
- Agregar un contacto dos veces (o en paralelo) es idempotente: no duplica ni falla. Un contacto de otra organización no se puede agregar ni evaluar (404).

### 2.2 Evaluación de destinatarios (determinista y compartida)

Una sola función pura de evaluación sirve vista previa, exclusión y (en 4.2) el envío; nunca dos reglas distintas.

- **Destinatarios [P, heredado de la simulación]:** unión de miembros de las audiencias elegidas ∪ contactos agregados a mano − quitados a mano; sin duplicados. Volver a elegir una audiencia no re-agrega a un quitado manual; quitado prevalece (D-6).
- **Exclusión [A P12, P]** — el primero que aplica da el motivo visible: `baja` → `sin_consentimiento` → `frecuencia` → `fuera_de_ventana` (si se eligió omitir) → `dato_faltante`. Además se excluyen con motivo: `archivado` (`contact.archived_at`), contacto de Laboratorio (`is_test`/solo prueba, misma regla que `notLabContact` de 019) y contacto sin canal/identidad enviable [P; D-4].
- **Baja y supresión [A P12]:** una baja explícita excluye siempre aunque haya consentimiento; consentimiento retirado = sin consentimiento; la supresión de 2.3 (hash tras borrado) impide readmitir por importación. La exclusión no modifica al contacto ni lo borra de la audiencia.
- **Ventana real [P]:** `replyWindow(contact.channel, lastInboundAt)` / `windowMsFor(contact.channel)`; prohibido incrustar «24 h» (TikTok son 48 h). Referencia: la conversación real no-test del contacto (índice único parcial: una real por contacto); sin entrante = ventana cerrada.
- **Fuera de ventana [P]:** WhatsApp permite plantilla aprobada de `template` (status `approved`, mismo idioma); Instagram, Messenger y TikTok no tienen plantilla de campaña: se excluye por `fuera_de_ventana` (su etiqueta de agente humano es para personas, no automatizable; D-2). El negocio elige «plantilla» u «omitir»; si elige plantilla y no hay aprobada aplicable, queda excluido con ese motivo. Nunca se cambia el texto sin mostrarlo.
- **Variables [P]:** `{{nombre}}` = `contact.name`; `{{primer_nombre}}` = primer token; `{{ciudad}}` = `contact_address.city` de la dirección principal (puede faltar); `{{segmento}}` = nombre de la primera audiencia elegida que contiene al contacto, o si se agregó a mano la primera audiencia a la que pertenece. Variable desconocida impide vista previa; dato requerido vacío ⇒ `dato_faltante` (nunca hueco ni llave cruda). Texto plano en canales con `textFormat: "plain"` (`src/lib/social-text.ts`); longitud según `maxTextBytes`/`maxTextChars` del canal.
- **Frecuencia [P]:** tope por negocio en ventana móvil de 30 días (propuesta inicial 2, P12), contado sobre campañas reales enviadas al contacto en cualquier canal (historial de 4.2). En 4.1, sin historial real, el conteo es 0; las simulaciones locales no cuentan. Mismo tope no es límite de Meta.
- **Vista previa [A P12–13]:** coincide con la evaluación que usará el envío; muestra por destinatario el texto exacto (libre o plantilla) o el motivo de exclusión, con desglose de totales. En 4.1 no se persiste historial ni se envía nada; 4.2 guardará el historial y deberá guardar copia del texto enviado.

### 2.3 Persistencia, superficie y permisos

- [P] UI real de **Audiencias** dentro de Campañas (cuando exista la bandera de 4.x): listar/crear/editar/eliminar audiencias, agregar/quitar contactos desde la ficha y desde la audiencia, buscar por nombre/teléfono/ciudad, marcar varios y aplicar; mostrar «En N audiencias: …» y la casilla arriba a la derecha según [selección en esquina](../issue-14/ramas/seleccion-esquina.md). Marcas transitorias no alteran datos.
- [P] Bandera de despliegue propuesta `AUDIENCIAS=on` (D-5), apagada por defecto: con ella apagada, toda la superficie de audiencias responde 404 (misma regla que el resto de módulos opcionales) y la migración se aplica igual. La simulación actual sigue igual hasta que exista la bandera.
- [P] API propuesta: `GET/POST /api/audiences`; `GET/PATCH/DELETE /api/audiences/:id`; `POST /api/audiences/:id/members`, `DELETE /api/audiences/:id/members/:contactId`; evaluación/vista previa en solo lectura (`POST /api/audiences/evaluate` o equivalente) que no envía ni escribe mensajes. Zod en todo input; 404 recurso ajeno o flag apagado.
- [P] Permisos nuevos a añadir al catálogo 098 (hoy no existen): `audiencias.ver` y `audiencias.gestionar`; propuesta de perfiles: Propietario/Admin/Supervisor gestionan, Vendedor solo consulta, Bodega ninguno (D-1). Hasta cablear 2.1 no se expone la UI real sin control de servidor.
- [P] Auditoría: evaluar/vista previa no escriben auditoría sensible; exportar una lista de destinatarios exige `datos.exportar` y auditoría de 2.3; altas/bajas de miembros no necesitan auditoría de seguridad.
- Permisos del servidor en cada petición, aislamiento por organización y limpieza de PII en logs/SSE/eventos.

### 2.4 Pruebas exigidas

Unitarias puras con datos en memoria (sin BD ni red): unión sin duplicados, orden de exclusión, ventana por canal (WhatsApp 24 h vs TikTok 48 h), plantilla u omitir, variables y `dato_faltante`, `segmento` con varias audiencias, tope de frecuencia. PostgreSQL aislado: migraciones desde cero y actualización, unicidad de miembro, cascada al borrar contacto, aislamiento entre organizaciones, concurrencia de altas. E2E/UI con mocks y bandera encendida/apagada: crear audiencia con dos segmentos, ver un contacto una vez, contacto con baja excluido, 0 llamadas a Meta/WhatsApp y 0 cambios de estado de mensajes, 404 con bandera apagada, menú coherente con 101. Criterios concretos en §3.

## 3. Criterios de aceptación verificables

| ID | Dado / cuando / entonces |
|---|---|
| A-01 | Contacto presente en dos audiencias elegidas / se evalúa / aparece una sola vez entre los destinatarios. |
| A-02 | Contacto dado de baja / excluido `baja`; consentimiento retirado / excluido `sin_consentimiento`; ambos / gana `baja`; sin consentimiento y sin baja / `sin_consentimiento`. |
| A-03 | Contacto en el tope de frecuencia en 30 días / excluido `frecuencia`; sin historial real / no se excluye por frecuencia; simulación local guardada / no cuenta. |
| A-04 | Último entrante hace 25 h: TikTok / ventana abierta; WhatsApp / `fuera_de_ventana`. Sin entrante / cerrada. |
| A-05 | Fuera de ventana: opción plantilla con plantilla aprobada / muestra su texto exacto; sin plantilla aprobada u opción omitir / excluido `fuera_de_ventana`; Instagram/Messenger/TikTok / excluido `fuera_de_ventana`. |
| A-06 | Contacto agregado a mano y quitado a mano / destinatarios = (unión audiencias ∪ agregados) − quitados; sin duplicados; volver a elegir audiencia no revive al quitado (D-6). |
| A-07 | Texto con `{{nombre}}`, `{{primer_nombre}}`, `{{ciudad}}`, `{{segmento}}` / se sustituyen con datos reales; falta ciudad o segmento / `dato_faltante`; variable desconocida / bloquea la vista previa. |
| A-08 | Contacto archivado, solo de Laboratorio (`is_test`) o de otra organización / nunca entra en audiencia ni en destinatarios. |
| A-09 | Se borra el contacto / desaparece de toda audiencia; reimportar su identidad mientras sigue en supresión (2.3) / no se readmite en destinatarios. |
| A-10 | Vista previa y evaluación / usan la misma función; no hay llamadas a Meta, WhatsApp, Zernio ni cambio de estado de mensajes; no se abre ventana de envío. |
| A-11 | Bandera apagada / 404; sin permiso / 403 sin datos; otra organización o recurso inexistente / 404; alta repetida o concurrente / un solo miembro. |
| A-12 | Eliminar un contacto con pedidos o cita / la audiencia y los demás contactos no cambian; ningún miembro huérfano. |

## 4. Dependencias, decisiones abiertas y fuera de alcance

- **Depende de:** 2.3 privacidad (consentimiento, baja y supresión reales; **bloqueante para C12/C14**), 2.1 permisos (claves y motor; hoy sin cablear), `CHANNELS`/`windowMsFor` (ya existe), 019 (`notLabContact`) y `template` (ya existe). Habilita a 4.2 (`feat/14-campanas`) para enviar con esta misma evaluación y alimentar la frecuencia.
- **Decisiones abiertas:**
  - **D-1 Permisos y perfiles:** claves `audiencias.ver`/`audiencias.gestionar` y quién las recibe (Propietario/Admin/Supervisor/Vendedor/Bodega).
  - **D-2 Canales sin plantilla fuera de ventana:** propuesta excluir; no usar etiqueta de agente humano para campañas automáticas.
  - **D-3 Plantillas reales:** mapear variables `{{nombre}}`… a parámetros posicionales de `template.body`, idioma y límites por canal; solo plantillas `approved`.
  - **D-4 Contactos archivados / `ai_paused`:** propuesta excluir archivados; `ai_paused` no excluye (pausa de IA, no de mensajería humana).
  - **D-5 Bandera:** nombre y default (`AUDIENCIAS=on`, apagada, 404). Confirmar si va dentro de `PEDIDOS` o aparte.
  - **D-6 Quitados manuales:** semántica al volver a elegir una audiencia y si la selección de campaña vive en 4.2 (propuesta: en 4.2; 4.1 solo evaluar con exclusiones).
  - **D-7 Frecuencia:** tope inicial (propuesta 2 por 30 días), si es configurable por negocio y si un envío fallido cuenta.
  - **D-8 Persistencia de vistas previas:** propuesta no guardar evaluaciones ni resultados por contacto en 4.1; solo audiencias/miembros. El historial nace en 4.2.
  - **D-9 Volumen:** paginación, límites de miembros por audiencia y evaluación en lotes para miles de contactos sin duplicar ni omitir.
  - **D-10 Borrado de audiencias:** en 4.1 sin historial es directo; con 4.2 decidir archivo/borrado lógico si hay campañas que la usan.
- **ADR:** no se propone envío en 4.1. Si se decide almacenar consentimiento/supresión aquí o pedir autorización adicional, va a 2.3 y su ADR, no a este contrato.
- **Fuera de alcance 4.1:** cualquier envío real o simulado (4.2), programación, costos, plantillas nuevas, segmentos dinámicos, geografía/geofencing, importación masiva a audiencias, notas/campos PII copiados, resultados de campaña, y tocar el prototipo simulado de `/demo/campanas` o `/campaigns`.
- **Evidencia actual:** ninguna prueba real; solo la suite de la simulación (`tests/unit/campanas-simulacion.test.ts`, `campanas-seleccion-esquina.test.ts`, `campanas-ruta-app.test.ts`) como referencia de reglas, no de persistencia. Este contrato no modifica código, esquema, rutas ni `plan.md`.
