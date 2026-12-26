# 118 — Tareas del tramo de lectura segura y evaluación

## Hecho en este tramo

- [x] Definir predicado de legibilidad comercial: contacto válido mismo tenant o pedido cerrado con `contact_id NULL`; corrupción ajena/abierta excluida.
- [x] Proyección segura en servidor: sin `contactId`/`conversationId`/dirección/notas/`promoCode`/nombre/teléfono/referencias/motivos/canjes; importes, líneas, fechas, estados y movimientos conservados.
- [x] Adaptar listados, conteos, detalle, pagos/saldos y envíos con LEFT JOIN acotado y filtro; API de pedidos en página y cursor legado.
- [x] Revisar `notLabContact`/`visibleSinLab`: pedido real con `contact_id NULL` no desaparece; Laboratorio sigue excluido de ventas; contacto ajeno/ausente excluido de métricas.
- [x] Bloquear en servicio confirmar/transicionar/reabrir pedidos sin contacto.
- [x] Evaluador: borrador solo advierte; confirmado/preparando bloquean; cobro/devolución pendientes bloquean incluso cerrados.
- [x] Permiso puro `puedeSolicitarBorrado`: owner/admin; con política, owner o perfil Admin; sin personalizados ni excepciones.
- [x] Extender ensayo Postgres desechable de 0052 a 0054 (55 migraciones): promociones, canjes, autorizaciones, pedidos activos; SQL real del servicio antes/después; filtros/paginación; métricas; stock/IVA/totales; pagos/devoluciones; bloqueo de activos; idempotencia; no exposición de centinelas; Laboratorio/contacto ajeno; rollback.
- [x] Correr unitarias afectadas y `resultados-ventas.test.ts` en Postgres 16 efímero propio sin `.env`; typecheck y lint enfocado.
- [x] Actualizar spec, contrato de privacidad y evidencia; registrar rastros 117 y límites.

## Hecho en el tramo transversal 24/12/2026

- [x] Guardia compartida de sesión fail-closed (sin política owner/admin; con política propietario o perfil Admin; sin personalizados/excepciones/credenciales/ambigüedad) para vista previa, exportación y `?contacto=1` de 026; hilo intacto.
- [x] Exportación JSON individual acotada con nombre neutro, `no-store`, auditoría sin PII, lista positiva y omisiones declaradas; sin archivo persistido.
- [x] Vista previa real compartida con evaluador 118, recuentos, fuentes conocido/desconocido, pedidos bloqueantes con enlaces según permiso, borrador advertido, propuesta y respaldo hasta caducidad; sin ejecutor y sin 026 como sustituto.
- [x] UI compartida en Contactos (menú ⋮ y ficha) y Bandeja (menú ⋮), solo roles permitidos, teclado/móvil/escritorio, tokens; capturas 390/1440 embebidas en `docs/evidencia/privacidad118/revision-fichas.html`.
- [x] Pruebas unitarias y Postgres 16 efímero propio con dos organizaciones, fugas, permisos, auditoría y bloqueos; typecheck/lint.
- [x] Auditar vista previa autorizada en `authorization_audit` (`privacidad.vista_previa`, sin PII); si falla la auditoría no se entrega.
- [ ] Auditar el borrado 026 legado en `authorization_audit` (siguiente tramo; hoy solo `console.info`).

## Hecho en el cierre 026 de persona (opción A, 24/12/2026)

- [x] Query `?contacto=` con Zod en `alcance-borrado.ts`: hilo por omisión/`0`, persona `1`, desconocido/vacío/duplicado 422 sin fallback destructivo.
- [x] Ruta `DELETE /api/conversations/:id` y servicio `eliminarConversacion` rechazan `contacto` antes de tocar datos: 403 no autorizados, 409 `eliminacion_contacto_no_disponible` autorizados; sin eventos ni olvido en rechazos.
- [x] Auditoría de denegaciones de privacidad (`privacidad.eliminar_contacto`, vista previa y exportación) sin PII; no tumba la respuesta si falla.
- [x] UI: diálogo de borrar chat solo hilo; entradas de eliminar persona (Contactos y Bandeja) unificadas al diálogo 118; sin degradar persona a hilo.
- [x] Pruebas unitarias y Postgres efímero propio: contacto sin pedidos/citas conserva contacto, hilo, lead, lead_stage_event y baja; solo hilo conserva contacto y trato; aislamiento entre organizaciones.
- [ ] Antes del borrado futuro: preservar agregados históricos de etapas (hoy lead/lead_stage_event caen por cascada); evento mínimo futuro lo define otra sesión; conservar olvido al cerebro.

## Hecho en el tramo de copia parcial (24/12/2026)

- [x] Una sola entrada `Privacidad y datos` en ⋮ de Contactos y Bandeja; sin duplicados en ficha ni acceso directo a exportar; flujo breve `Información almacenada` / `Generar copia de datos` / `Eliminación de datos` deshabilitada.
- [x] Formulario de copia: formato PDF legible o JSON estructurado, motivo interno enumerado obligatorio (Solicitud del cliente, Requerimiento legal, Revisión administrativa, Otro autorizado) sin texto libre, confirmación explícita no preseleccionada (identidad/representación o autorización interna + canal seguro y verificación del destinatario), aviso de que la declaración no es verificación automática y de no adjuntar documentos de identidad.
- [x] Avisos previos: `Copia parcial`, alcance/omisiones (mensajes, notas, adjuntos, terceros, secretos, costes, respaldos), revisión separada para proteger a terceros, solicitudes adicionales requieren revisión; PDF/JSON son formatos, no certificación ni cierre; motivo interno no exige justificar al titular.
- [x] Servidor: POST de sesión con origen, guardia Propietario/Administrador, Zod estricto, `scoped()`, eliminado el GET antiguo, sin ampliar v1/bot/MCP; auditoría obligatoria previa `privacidad.exportar` con `after: {formato, motivoOperativo}` sin PII/texto libre y sin entregar si falla.
- [x] JSON y PDF con la misma lista positiva; excluidas referencias de dirección y direcciones copiadas en pedidos; PDF real multipágina con acentos, moneda/unidades explicadas y cabeceras `no-store`/`attachment`; sin archivos persistidos ni envío automático.
- [x] Límite WinAnsi del PDF: emoji o escrituras no latinas no se sustituyen por «?»; 422 `pdf_caracter_no_soportado` sin copia ni auditoría, con alternativa JSON íntegra y aviso en la UI.
- [x] Pruebas unitarias y Postgres 16 temporal propio: permisos, GET ausente, validación directa, aislamiento, auditoría de ambos formatos, lectura de PDF/JSON, anti-fugas; typecheck, lint enfocado y evidencia HTML 390/1440 más PDF ficticio en `docs/evidencia/privacidad118/`.
- [ ] No habilitado: borrado real, envío automático, migración, ADR, cambios de política/plazos o ampliación de alcance.

## Pendiente (no autorizado / fuera de este tramo)

- [ ] Aprobar ADR 0009 y D-1/D-3/D-4/D-7/D-9 (retención, supresión, permisos definitivos, estadísticas).
- [ ] Migración aditiva real (no generar 0055 aún) con `contact_id` opcional solo para cerrados, marcador/regla de procedencia de Laboratorio y constraints; revisar journal/snapshots.
- [ ] Rutas de servidor de borrado con permiso efectivo, auditoría obligatoria, confirmación escrita, revalidación transaccional y bloqueo de bajas sin continuidad y de reingesta/reimportación; UI de vista previa aprobada por Carlos antes de integrar.
- [ ] Ejecutor separado (no reutilizar 026 sin cambios) de desvinculación y redacción de copias/medios, conciliación, reintentos/concurrencia y rollback; evaluar respaldos y caducidad.
- [ ] Probar con centinelas en webhooks, reenvíos, archivos/bucket, exportaciones y SSE; verificar que una baja vigente no se revierte.
