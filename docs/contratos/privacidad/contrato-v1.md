# Datos personales y consentimiento · contrato funcional v1 (issue #14, C11)

**Contrato funcional, 23/12/2026.** Concreta C11 del [contrato funcional](../issue-14/contrato-v1.md) y P11 de [decisiones](../issue-14/decisiones.md). [114](../../../specs/114-consentimiento-promocional/spec.md) ya registra consentimiento y bajas; [118](../../../specs/118-evaluacion-previa-borrado/spec.md) solo evalúa el borrado posterior. **No es asesoría legal**: retención y bases legales quedan en D-1. [Ficha de rama](../issue-14/ramas/privacidad.md) · [Plan](../issue-14/plan.md) · [Permisos](../permisos/contrato-v1.md) · [Audiencias](../audiencias/contrato-v1.md).

Marcas: **[A]** acuerdo aprobado · **[P]** propuesta por defecto, no acordada · **D-n** decisión abierta (§4).

## 1. Inventario real de datos (lectura de `src/lib/db/schema.ts`)

| Tabla | Datos personales o sensibles | Borrado/retención hoy |
|---|---|---|
| `contact` | `wa_identity` (llave de identidad), `phone`, `wa_user_id`, `name`, `notes`, `ficha` (jsonb libre), `origin`, `source`, `channel`, `ai_paused`, `archived_at` | `DELETE /api/conversations/:id?contacto=1` borra el contacto; bloqueado con pedidos (`contacto_con_pedidos`) o cita agendada futura |
| `contact_address` | `label`, `street`, `city`, `sector`, `reference` | Cascada al borrar contacto |
| `contact_consent_event` | `contact_id`, decisión, `nota`, origen, tiempos y actor | Cascada al borrar contacto; la baja no sobrevive hoy al borrado |
| `customer_order` | `delivery_address` (texto copiado), `delivery_address_id`, `note`, `contact_id`, `conversation_id`, fechas, folio y datos de envío/cobro | `contact_id` es NOT NULL y RESTRICT: los pedidos se conservan y bloquean borrar al contacto |
| `order_payment` | `reference` (texto libre), `created_by_user_id`, `voided_by_user_id`, `void_reason` | Cascada del pedido; abonos no se borran por devolución (ver [devoluciones](../devoluciones/contrato-v1.md)) |
| `order_refund` | `reference`, `reason`, `void_reason`, actor, claves de idempotencia | Cascada del pedido; el motivo de alta es obligatorio hoy |
| `order_status_event`, `order_change_event`, `customer_order_line` | actor, fecha, fotografía fiscal; la bitácora de cambios no copia el texto de nota/dirección; la línea congela SKU, nombre, precio, impuesto y costo | Cascada del pedido; podrían enlazarse por folio, fechas o combinación de hechos |
| `lead`, `lead_stage_event` | `loss_note`, `amount_cents`, `priority`, actor; `contact_id` | Cascada al borrar contacto (deja de contar en Resultados) |
| `booking`, `offered_slot` | `contact_id`, `notes`, `meeting_link`, `external_ref`, hora, `conversation_id`, `lead_id`, etiqueta ofrecida | Cita: cascada por contacto y SET NULL por conversación/lead; oferta: cascada por conversación. Cita futura bloquea 026 |
| `conversation`, `conversation_note`, `conversation_pin`, `message_reaction`, `ia_vuelta`, `dispatch` | `channel_thread_ref`, pausa/handoff, `message_ids`, texto de notas, reacciones, `last_error` | Cascada conversación/contacto; 026 borra por alcance |
| `message` | `text`, `original_text`, `wa_message_id`, `reply_to_wa_message_id`, `edited_at`, estado; `buscar-mensajes` busca sobre `text` | Cascada conversación |
| `media_asset` | `caption`, `payload` (ubicación/contactos), `file_name`, `storage_path`, archivo en disco o bucket | Fila y archivo al eliminar hilo/contacto (026); copia de imagen de anuncio compartida se conserva |
| `ad_attribution`, `conversion_event` | `ctwa_clid`, `source_url`, `headline`, `body`, `raw`, acuse `fb_trace_id` | Cascada conversación/contacto; lo enviado a Meta ya salió |
| `webhook_event` | `payload` crudo: teléfonos, nombres, texto entrante | Purga automática: 7 días procesado / 30 días agotado (`src/server/webhooks/eventos.ts`) |
| `agent_test_run`, `agent_test_case` | `persona`, `transcript`, `hallazgos`, `error` (Laboratorio) | Cascada de la corrida; sin retención definida (D-8) |
| `user`, `session`, `account`, `verification`, `member`, `invitation` | Personal: nombre, correo, `image`, `token` de sesión, `ip_address`, `user_agent`, tokens OAuth, contraseña con hash, invitación | Better Auth; sin baja de personal en la app |
| `authorization_audit` | `actor_id`, `target_id` (seudónimos), acción, resultado; **sin PII** por contrato | Solo inserción; no se borra al eliminar contacto |
| `api_key`, `oauth_client`, `oauth_grant`, `oauth_token` | `prefix`, `last4`, hashes, alcances; sin secreto completo | Revocación lógica |
| `promo_redemption`, `inventory_*` | Canje con código/desglose; movimiento con `reason`, clave de idempotencia y enlaces; foto de catálogo puede compartir infraestructura de medios | Canje en cascada; `inventory_movement.order_id` es RESTRICT. Revisar texto libre y datos enlazables, no borrar stock |
| Credenciales (`*_credentials`, `capi_settings`, `business_setting`) | Secretos cifrados AES-256-GCM (`*_cipher/iv/tag`); ajustes del negocio, no PII del cliente | Fuera del inventario de PII; siguen bajo Principio I |

**Brechas observadas:**

| # | Hallazgo | Fuente |
|---|---|---|
| B1 | 114 registra consentimiento y baja, pero no hay supresión tras borrar. La simulación de Campañas usa datos ficticios en `localStorage`. | `schema.ts`, `src/lib/campanas/` |
| B2 | No hay exportación de contactos ni de datos de una persona; solo CSV de inventario/movimientos y respaldo de importación. `datos.exportar` está en el catálogo 098 pero ninguna ruta lo aplica. | `src/app/api/inventory/**`, `src/lib/permisos/catalogo.ts` |
| B3 | Eliminación 026: `hilo`/`contacto`, exige `canConfigure`, bloquea con cita futura o pedidos; sin anonimización ni borrado selectivo que conserve el historial comercial. | `src/server/inbox/eliminar.ts`, [spec 026](../../../specs/026-eliminar-conversacion/spec.md) |
| B4 | PII en claro en Postgres (nombre, teléfono, direcciones, mensajes, notas, ficha). `src/lib/crypto/` solo cifra secretos; sin AAD, rotación ni búsqueda sobre cifrado. | `src/lib/crypto/index.ts`, `schema.ts` |
| B5 | Resultados se calcula en vivo sobre contactos/leads/pedidos; borrar contacto con cascada cambia históricos y no hay capa agregada anónima. | `src/server/analytics/*.ts`, `src/server/inbox/eliminar.ts` |
| B6 | Accesos amplios hoy: cualquier miembro lee/exporta; motor 098 sin cablear; D-4/D-5/D-10 abiertas. | [contrato de permisos](../permisos/contrato-v1.md) |
| B7 | Los respaldos de Postgres y de medios son del operador; el CRM no los controla. Los mensajes enviados a Meta/Zernio y al cerebro/proveedor LLM ya salieron del sistema. | `src/lib/storage/medios.ts`, `src/server/brains/` |

## 2. Reglas propuestas

### 2.1 Cifrado selectivo [A: minimización y cifrado selectivo; P: campos y mecanismo]

- [A] Minimización, cifrado selectivo y conservación de estadísticas permitidas; un ID estable no garantiza anonimato; no añadir ubicación para análisis (P11).
- [P] Cifrar en reposo campos de texto libre que no se usan en búsqueda, índice, join ni filtro: `contact.notes`, `contact.ficha`, `contact_address` (`label`/`street`/`sector`/`reference`), `customer_order.delivery_address`/`note`, `order_payment.reference`/`void_reason`, `lead_stage_event.loss_note`, `booking.notes`, `conversation_note.texto`. Forma: `*_cipher`, `*_iv`, `*_tag` con AES-256-GCM y clave de entorno (Principio I), con AAD por organización+tabla+columna [P; `src/lib/crypto` deberá admitirlo].
- No cifrar mientras no haya diseño de búsqueda: `wa_identity`, `phone`, `name`, `message.text`/`original_text` (identidad, ingesta, directorio y búsqueda). Decidir en D-2 si se les da índice ciego o se excluyen.
- Los campos cifrados no se duplican en claro en logs, SSE, analytics, exportación ni auditoría. Un dato alterado debe fallar la verificación GCM. Instalaciones existentes: migración aditiva y lectura compatible; nunca rellenar ni truncar en silencio [P].

### 2.2 Acceso

- Todo acceso pasa por `scoped()` y la organización de la sesión; recurso ajeno → 404 [A, constitución III]. Secretos y credenciales nunca salen en DTO, log, SSE, exportación ni auditoría (Principio I).
- Con 2.1 aplicado, los permisos del catálogo 098 rigen el acceso a datos personales: `contactos.ver`, `contactos.editar`, `conversaciones.ver`, `conversaciones.responder`, `conversaciones.eliminar`, `datos.exportar`, `resultados.ver`. Bodega no accede a contactos, direcciones ni conversaciones; Vendedor no exporta ni ve Resultados globales [P, matriz 098].
- Hasta cablear 2.1 se conserva el acceso actual sin ampliarlo; D-4/D-5/D-10 siguen abiertas.
- Permisos nuevos propuestos [P]: `privacidad.exportar` y `privacidad.eliminar`, o reutilizar `datos.exportar` y `conversaciones.eliminar` (D-3). Toda exportación, eliminación o anonimización se registra en `authorization_audit` con actor, objetivo (IDs), acción, resultado y fecha; sin PII, importes ni texto libre.
- **Borrado (decisión 24/12/2026, [A]):** solo **Propietario o Administrador** pueden solicitar/ejecutar el borrado; sin excepciones individuales ni perfiles personalizados. Sin política de permisos aplicada rige el rol base (`owner`/`admin`); con política aplicada se respeta el perfil comercial (`owner` o perfil de sistema `admin`). El servidor y la auditoría son obligatorios; la ruta/UI quedan pendientes de este tramo. Ayudante puro: `puedeSolicitarBorrado` en `src/server/privacidad/evaluar-borrado.ts`.

### 2.3 Consentimiento y bajas (persistencia de 2.3; la consume 4.1)

- [A P12, 114] Se registra cuándo y cómo se obtuvo consentimiento y se respetan las bajas. `contact_consent_event` guarda los hechos de otorgamiento y retiro; a igual instante prevalece el retiro. No existe tabla de supresión posterior al borrado.
- Sin consentimiento vigente o con baja = excluido; la baja prevalece sobre el consentimiento y nunca se revierte por una importación. Importar contactos ([spec 027](../../../specs/027-importar-contactos/spec.md)) **no** crea consentimiento por defecto [P].
- Registrar consentimiento/baja desde la ficha del contacto queda bajo `contactos.editar` (D-5). No guardar documentos ni evidencias voluminosas; solo fecha, origen y nota corta.
- **Supresión tras borrar:** al eliminar un contacto, conservar solo un hash con clave de su `wa_identity` (con sal de la organización) para impedir que una importación o audiencia futura lo readmita [P; D-4]. Ese hash no es un contacto ni un perfil; no se usa para ninguna otra finalidad.

### 2.4 Exportación

- [P] Exportación de datos de una persona (acceso/portabilidad) y/o de contactos: exige `datos.exportar` (o `privacidad.exportar`, D-3), sesión y organización; sin permiso 403; nunca cruza organizaciones. Formato JSON o CSV según D-6; si es CSV, neutralizar celdas con inicio de fórmula (`=`, `+`, `-`, `@`) y limitar tamaño/streaming. Auditoría obligatoria sin PII.
- Contenido propuesto [P]: contacto (nombre, canal, identidad, origen, fuente, notas, ficha, fechas), direcciones, consentimientos/bajas, pedidos (folio, fecha, estado, total, abonos y devoluciones) y citas; metadatos de conversaciones o contenido de mensajes solo si D-6 lo incluye. Excluir por defecto: notas internas del equipo, costos, secretos/credenciales, datos de otros contactos y ajustes internos. La UI dice qué incluye y qué no (incluidos respaldos y sistemas externos).
- Hoy no existe; el CSV de inventario no es exportación de personas. Cualquier exportación nueva se apoya en la ruta y helpers de CSV existentes (`src/server/orders/respuesta-csv.ts`) con la protección anterior.
- **Implementado 24/12/2026 (118, acotado):** `GET /api/contacts/:id/privacidad/export` (JSON `attachment`, `Cache-Control: no-store`) con guardia `puedeUsarPrivacidad` (Propietario/Administrador según §2.2; sin personalizados, excepciones ni credenciales; membresía ambigua denegada), lectura `scoped()` y auditoría obligatoria `privacidad.exportar` (`targetType: contacto`, sin PII). Lista positiva: perfil y vías de contacto (sin notas ni ficha libre), direcciones, consentimientos/bajas sin nota libre y pedidos propios con importes, líneas sin costo, abonos y devoluciones activos/anulados (sin referencias, motivos, actores ni claves). Omite texto libre no verificable (`contact.notes`, `contact.ficha`, `contact_consent_event.nota`), mensajes, notas internas, costos/márgenes, terceros, adjuntos, secretos, canjes y respaldos, y lo declara en el propio JSON. `GET /api/contacts/:id/privacidad` devuelve la vista previa real con el evaluador 118 sin PII ni ejecución y audita obligatoriamente `privacidad.vista_previa` sin PII; UI en Contactos y Bandeja (solo roles permitidos) con descarga real y sin botón activo de borrado mientras no exista ejecutor. `DELETE /api/conversations/:id?contacto=1` queda **cerrado temporalmente** (opción A aprobada 24/12/2026): 403 si no autorizado, 409 `eliminacion_contacto_no_disponible` si Propietario/Administrador, 422 `invalid_query` si `contacto` es desconocido, vacío o duplicado (nunca cae a hilo); el servicio 026 de persona también rechaza sin tocar datos ni emitir eventos. `?contacto=0` o sin parámetro (solo hilo) conserva `conversaciones.eliminar`, diálogo propio, `conversation.deleted` y aviso de olvido al cerebro; no borra contacto, lead, etapas ni consentimiento. Las entradas UI de eliminar persona van al diálogo 118; las denegaciones de privacidad se auditan sin PII (`privacidad.eliminar_contacto`). Pendiente antes del borrado futuro: preservar agregados históricos de etapas y definir el evento mínimo futuro en otra sesión.
- **Actualización 24/12/2026 — Copia parcial protegida:** el `GET /api/contacts/:id/privacidad/export` anterior queda **eliminado sin bypass**. La única ruta es `POST /api/contacts/:id/privacidad/export` con sesión, mismo origen (`mismoOrigen`), guardia `puedeUsarPrivacidad`, Zod estricto (`formato: "pdf" | "json"`, `motivo` interno enumerado, `confirmacion` literal) y auditoría obligatoria previa `privacidad.exportar` con `after: {formato, motivoOperativo}` sin PII/texto libre; si falla la auditoría no se entrega. Ambos formatos comparten la lista positiva y omiten también `contact_address.reference` y `customer_order.delivery_address` copiada, para no filtrar referencias o direcciones de terceros. Cabeceras `no-store`/`attachment` y nombre neutro (`datos-personales.pdf`/`.json`); PDF real multipágina en memoria sin archivos persistidos, sin envío automático y sin ampliar v1/bot/MCP. Límite del PDF: usa Helvetica/WinAnsi, así que si algún dato del contacto tiene caracteres no representables (emoji, escrituras no latinas, controles) responde 422 `pdf_caracter_no_soportado` sin entregar copia, sin auditar y sin sustituirlos por «?»; el mensaje propone generar la copia en JSON, que conserva el texto íntegro en UTF-8. El JSON declara `Copia parcial`, convenciones de centavos/moneda ISO-4217/fechas ISO 8601, y no es certificación ni cierre de solicitud. La UI tiene una sola entrada «Privacidad y datos» en Contactos y Bandeja; el motivo interno no es justificación del titular y no se piden documentos de identidad.
- **Pedidos y permisos (24/12/2026):** la guardia `puedeUsarPrivacidad` no cambia y además exige `contactos.ver` (sin él 403 en vista previa y exportación); si a un Administrador se le denegó `pedidos.ver` individualmente, la copia en PDF y JSON se genera sin pedidos, abonos ni devoluciones, no los lee de la base y lo declara como «Pedidos, abonos y devoluciones: no incluidos por los permisos de quien generó la copia» (nunca como lista vacía); con `PEDIDOS` apagada la exportación conserva el comportamiento previo.

### 2.5 Eliminación, anonimización y retención

- [A/actual] Borrado definitivo 026 por alcance (`hilo`/`contacto`), con aviso al cerebro (`conversation.deleted`), borrado de adjuntos (fila y archivo tras commit) y bloqueos por cita futura y pedidos. Se conserva.
- [A, Christian] Ante una solicitud de borrado, **eliminar la información personal del cliente y conservar los pedidos para evaluarlos después**. Conservar no significa conservar el vínculo con el cliente, las copias de sus datos o dar el pedido por anónimo. El tratamiento y la retención aplicables al historial financiero, fiscal y de auditoría se validan antes de ejecutar (D-1, D-7, D-9).
- [P, primer tramo 118] Evaluación interna, sin ejecución ni cambio al 026. Clasifica qué se propone eliminar, desvincular o conservar y enumera impedimentos; «candidato a prueba sintética» no autoriza acciones reales. Se suspende ante operaciones/citas sin cerrar, retención no resuelta, baja vigente sin continuidad aprobada, inventario incompleto o rastros locales no resueltos. No se guardan nuevas identidades ni se alteran saldos, métricas o documentos.
- **Pedidos y borrador (decisión 24/12/2026, [A]):** un `borrador` por sí solo **no bloquea** el ensayo; se advierte en la vista previa cómo se tratará, sin elegir ni ejecutar borrado. `confirmado`/`preparando` bloquean; un saldo pendiente de cobro o una devolución pendiente bloquean incluso si el pedido está cerrado (`entregado`/`cancelado`). El detalle y enlace por pedido según permisos y la revalidación transaccional quedan para el futuro ejecutor autorizado.
- **Lectura segura del historial (avance 24/12/2026):** implementada lectura interna sin identidad para pedidos cerrados (`entregado`/`cancelado`) con `contact_id IS NULL`; un contacto ajeno/ausente o pedido abierto sin contacto es corrupción y se excluye. Listados, conteos, detalle, pagos/envíos y métricas conservan hechos comerciales (importes, líneas, IVA, costo congelado, abonos, devoluciones, movimientos) y ocultan identidad, dirección, notas, teléfono, referencias/motivos y canjes. No es anonimización completa: un folio o combinación de hechos puede seguir identificando.
- Consultar el [inventario por ruta y tareas de 118](../../../specs/118-evaluacion-previa-borrado/spec.md). La separación del historial comercial y la identidad requiere decidir estructura y transición ([ADR propuesto](../../adr/0009-separar-pedidos-de-identidad.md)); no se utiliza un contacto ficticio compartido como sustituto sin resolver vínculos indirectos.
- `webhook_event`: mantener purga 7/30 días [spec 047](../../../specs/047-webhook-a-prueba-de-fallos/spec.md); su `payload` crudo es PII y entra en la retención. `agent_test_run`/`agent_test_case`: definir retención (D-8) y aislar del CRM real.
- **Respaldos y terceros:** un futuro borrado local solo podrá acreditarse tras comprobar la BD y ambos almacenes gestionados. No garantiza eliminación de respaldos, impresiones, archivos descargados, Meta/Zernio, calendarios, cerebro ni proveedor LLM. `conversation.deleted` es un intento de olvido del 026, no evidencia de eliminación. Los procedimientos de restauración deben impedir reintroducir datos ya tratados.

### 2.6 Estadísticas permitidas

- [A P11, C11] Conciliar conteos e importes permitidos antes y después de eliminar; no garantizar métricas individuales incompatibles con borrado efectivo; un ID seudónimo no es anonimato.
- [P] Separar hechos agregados **sin identificadores** (sin `contact_id`, `lead_id`, `order_id`, texto ni identidad), escritos en la misma transacción que la operación fuente (similar a la atomicidad de pedidos): p. ej. ventas/ingresos por día y moneda, unidades y número de pedidos, altas/cierres por día, devoluciones por día. Los informes que exigen vínculo a persona (funnel por contacto, tiempo hasta ganar, primera respuesta, higiene, listados nominales) dejan de contar al eliminar/anonimizar y se muestran como «Sin datos» o fuera de cobertura; no se rellenan. Tamaño mínimo de grupo y catálogo final: D-9.
- [A] No añadir ubicación ni campos nuevos para análisis; `src/server/analytics/*.ts` conserva su fuente actual mientras no exista la capa agregada, y se documenta que borrar contactos la reduce.

## 3. Criterios de aceptación verificables

| ID | Dado / cuando / entonces |
|---|---|
| C11-01 | Se enumera el esquema y el inventario de §1 cubre toda tabla con PII; ninguna tabla nueva con PII queda fuera. |
| C11-02 | Escenario con secretos/tokens centinela: ningún DTO, log, evento SSE, exportación ni fila de auditoría los contiene. |
| C11-03 | Exportar datos de un contacto: con permiso responde solo su organización y alcance definido (excluye notas internas, costos y secretos); sin permiso 403; otra organización 404; auditoría sin PII. |
| C11-04 | Eliminar hilo: desaparecen conversación, mensajes, adjuntos (fila y archivo) y ficha; contacto, lead y pedidos quedan; segunda petición 404. |
| C11-05 | La evaluación identifica impedimentos y enlaces/copias a tratar antes de eliminar datos personales y conservar pedidos; el futuro ejecutor deberá demostrar que los hechos financieros quedan íntegros. Esta etapa no ejecuta ni certifica anonimización. |
| C11-06 | Antes/después de eliminar o anonimizar una persona, los agregados permitidos cuadran; ninguna métrica que exigía identidad se presenta como completa. |
| C11-07 | Consentimiento/baja: registro con finalidad, fecha, origen y actor; sin consentimiento o con baja queda excluido en la evaluación de 4.1; importar un contacto no crea consentimiento por defecto. |
| C11-08 | Campos cifrados según D-2 no aparecen en claro en BD, volcado ni log; leerlos funciona; dato alterado falla GCM; búsquedas/joins existentes no se rompen. |
| C11-09 | Baja o supresión vigente: contacto excluido de audiencias/campañas; reimportar o consultar tras borrar no readmite mientras rija la supresión. |
| C11-10 | `webhook_event` se purga a los 7 días (procesado) y 30 días (agotado) con reloj controlado; UI/doc declara respaldos externos fuera de garantía. |
| C11-11 | Accesos (con 2.1): Bodega sin contactos/direcciones/conversaciones; Vendedor sin exportar ni Resultados globales; ruta directa sin permiso 403 sin datos. |
| C11-12 | Actualización de una instalación con datos: migraciones aditivas e idempotentes; datos previos legibles; pedidos y abonos intactos. |

## 4. Dependencias, decisiones abiertas y límites

- **Depende de:** 2.1 (permisos, auditoría y accesos), 026 (borrado existente), 037 (medios), 047 (retención de webhook), 019 (Resultados), 027 (importación). 4.1 consume su consentimiento, baja y supresión; 2.4 y 3.4/3.6 deben respetar este contrato. **Sin 2.3, 4.1 no puede cumplir C12/C14.**
- **Decisiones abiertas:**
  - **D-1 Retención legal y base de conservación** de pedidos/documentos; procedimiento de anonimización de contacto con pedidos. Validación legal local pendiente (Principio VII; [decisiones](../issue-14/decisiones.md)).
  - **D-2 Campos cifrados:** lista final, AAD, rotación de clave, búsqueda sobre campos de identidad/mensaje y migración de columnas existentes.
  - **D-3 Permisos:** ¿claves nuevas `privacidad.*` o reutilizar `datos.exportar`/`conversaciones.eliminar`? ¿quién exporta, elimina y anonimiza (Propietario/Admin)?
  - **D-4 Supresión por hash tras borrar contacto:** finalidad, sal, retención y licitud de conservar ese hash.
  - **D-5 Consentimiento:** qué es consentimiento válido, cómo se evidencia, quién lo registra y si la importación puede traerlo marcado (propuesta: no).
  - **D-6 Exportación:** contenido (¿mensajes?, ¿notas internas?), formato, entrega síncrona y límites.
  - **D-7 Anonimización:** qué pasa con `lead_stage_event`, mensajes, atribución y Resultados al eliminar/anonimizar.
  - **D-8 Retención:** Laboratorio (`agent_test_run`, `agent_test_case`), `webhook_event` y medios.
  - **D-9 Estadísticas:** catálogo exacto de agregados permitidos y tamaño mínimo de grupo.
  - **D-10 ¿Bandera de despliegue?** Propuesta: no; es política de datos, no módulo opcional. Si el negocio quiere activarlo por etapas, bandera explícita apagada por defecto.
- **ADR propuestos antes de código:** «separación de identidad y estadísticas» ([decisiones](../issue-14/decisiones.md)); política de retención/anónimos si D-1 la exige. El ADR de habilitación local y el de fotografía financiera no cambian aquí.
- **Fuera de alcance:** envío real, marketing/consentimiento automatizado (4.1–4.2), borrado en respaldos del operador, Meta/Zernio o proveedor LLM, portabilidad entre instancias, DSR completo con plazos legales, certificaciones, geolocalización nueva.
- **Evidencia actual:** pruebas de 026, webhook, 114 y evaluación sintética 118; ensayo 118 ampliado a 0054 con SQL real de lectura antes/después de desvincular, métricas y rollback. No se ha verificado un borrado de privacidad con pedidos en vivo.
- **Límites vigentes:** los respaldos/instantáneas del operador retienen datos hasta caducar; una baja vigente exige supresión duradera aprobada; mensajes nuevos, reimportaciones, webhooks o reenvíos no deben revincular historia; el permiso efectivo de servidor, la auditoría y la confirmación escrita siguen pendientes de cablear. La procedencia de Laboratorio debe bloquearse antes de desvincular o perderse de forma demostrable (sin marcador/migración no se distingue después).
