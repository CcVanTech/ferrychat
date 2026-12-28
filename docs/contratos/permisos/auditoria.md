# Permisos por perfiles · Auditoría

Propuesta, 23/12/2026. Complementa el [contrato](contrato-v1.md); no sustituye los históricos de pedido, abono o etapa.

## Qué se registra

| Grupo | Acciones |
|---|---|
| Acceso | alta de cuenta; asignación o cambio de perfil; creación, edición y borrado de perfil; excepción creada, cambiada o retirada; intento de quitar el último propietario |
| Credenciales | llave creada o revocada; app OAuth autorizada o revocada; cambio de credenciales de canal, IA o integración (solo que cambió) |
| Sensibles | anular abono; exportar; importar; cambiar precio o IVA; ajustar o reponer existencia; eliminar conversación, contacto o artículo; encender o apagar el agente |
| Migración | resultado por membresía y motivo de «sin asignar»; aviso de revisión confirmado |
| Denegaciones | solo sobre permisos protegidos y acciones sensibles, con límite por actor y minuto para no inundar |

## Forma del registro

| Campo | Contenido |
|---|---|
| `id`, `organization_id`, `created_at` | identificadores y hora UTC |
| `actor_tipo` · `actor_id` | `sesion`, `llave`, `oauth`, `bot` o `sistema`, con ID opaco |
| `accion` · `permiso` · `resultado` | códigos de catálogo cerrado; `permitido` o `denegado` |
| `objetivo_tipo` · `objetivo_id` | ID interno opaco |
| `antes` · `despues` | solo IDs de perfil, claves de permiso y efectos |

**Prohibido:** nombres, correos, teléfonos, IP, direcciones, textos de mensajes, notas o motivos libres, importes, contraseñas, tokens, prefijos o últimos 4, cuerpos de petición y errores brutos. El motivo de una anulación sigue en el abono; la auditoría solo apunta a él. Los IDs son seudónimos, no anonimato.

## Reglas

- El cambio de permisos y su registro van en la misma transacción: si no se puede auditar, no se aplica.
- Las acciones sensibles se registran junto con su efecto; si hay proveedor externo, se registra el intento y el resultado sin repetir la acción al reintentar.
- Solo se añade: sin edición ni borrado desde la aplicación. No es evidencia inviolable frente a quien administra la base.
- Consulta: paginada, filtrada por organización, solo Propietario. Sin exportación en 2.1.
- Retención: sin purga automática hasta decidir D-7; no se afirma cumplimiento legal.
- La eliminación de personas o contactos no borra el registro; como no guarda PII, quedan solo IDs sin referente.

## Implementación (tanda 3A, 23/12/2026)

- `src/lib/privacidad-exportacion.ts`: enums cerrados de formatos (`pdf`/`json`) y motivos internos de copia parcial, y esquema Zod estricto de la solicitud (incluye confirmación literal). `sanearDetalle` admite además `formato` y `motivoOperativo` (valores de esos catálogos cerrados) para la auditoría de `privacidad.exportar`, sin PII ni texto libre.
- `src/lib/permisos/auditoria.ts`: catálogo cerrado de acciones (`acceso.*`, `migracion.*`, `autorizacion.denegada`), tipos de actor/objetivo y `sanearDetalle`, que solo admite `perfilId`, `perfilSistema`, `permisos` (claves del catálogo), `efecto`, `motivo` (catálogo cerrado), `formato` y `motivoOperativo` (catálogos de copia parcial). Cualquier otra clave o valor lanza `ErrorAuditoria` sin repetir el valor recibido.
- `src/server/permisos/auditoria.ts`: `registrarAuditoria` inserta en la misma transacción que el cambio (si la auditoría falla, la transacción revierte el cambio). `registrarDenegacion` solo acepta permisos protegidos y limita a `LIMITE_DENEGACIONES_POR_MINUTO` (10) por actor, permiso y minuto. La lectura es la de la Actividad del negocio (spec 124), tras exigir `auditoria.ver` (Propietario).
- Escrituras de esta tanda: creación/edición/borrado de perfil, asignación/desasignación de perfil, creación/cambio/retiro de excepción, resultado de migración por membresía (asignada o bloqueada con motivo), confirmación de revisión y denegaciones de permisos protegidos. Los cambios de credenciales y acciones sensibles de otros módulos siguen pendientes de 2.1.6/2.1.7.
- Consulta en `GET /api/settings/activity` (sustituye a `…/permisos/auditoria`, retirado antes de publicarse) y confirmación de revisión en `POST /api/settings/team/permisos/revision` (solo Propietario; Admin recibe 403 y su intento se audita con límite). La pantalla de equipo muestra la auditoría paginada y el aviso de revisión.
- 26/12/2026: el alta registra `acceso.cuenta_creada` en la misma transacción que la membresía (perfil por ID o clave). La consulta resuelve al leer, con `scoped()`, los nombres del actor, la persona y el perfil (`actor`, `persona`, `perfil`; null si ya no existen). Lo guardado sigue siendo solo IDs y claves.
- No hay purga automática (D-7 sigue abierta); no se afirma cumplimiento legal ni evidencia inviolable.

## 129 · Cuentas del equipo

`acceso.persona_retirada` (con `cantidad` de cobros traspasados), `acceso.cuenta_reactivada`,
`acceso.contrasena_restablecida` y `acceso.contrasena_cambiada`, con la membresía como objetivo y en la
misma transacción que el cambio (la de cambio propio, justo después). Nunca la contraseña.

## 124 · Actividad del negocio

- Acciones añadidas: `articulo.creado|editado|precio_cambiado|costo_cambiado|archivado|eliminado`, `conversacion.eliminada`, `datos.exportados|importados`, `ajustes.cambiados`, `canal.cambiado`, `llave.creada|revocada`, `agente.activado`, `articulo.impuestos_programados`, `categoria.creada|editada|eliminada`, `familia.creada|editada|eliminada`, `promocion.creada|editada|activada|desactivada|eliminada`, `etapa.creada|editada|eliminada`, `app.revocada`, `plantilla.creada`, `respuesta.creada|editada|eliminada`, `conocimiento.creado|editado|eliminado`. Objetivos nuevos: esos mismos tipos (solo el id; el nombre se resuelve al leer) y `conversacion` (reservado).
- Excepción a «sin importes»: `antes`/`despues` admiten `precioCentavos`, `costoCentavos`, `ivaPb` y `cantidad` (enteros ≥ 0), más `tipoDatos`, `seccion` y `canal` de catálogo cerrado. Nunca valores de configuración ni texto libre. Importes y costos solo los ve el Propietario.
- Actor: `sesion`, `llave` u `oauth` según con qué se presentó.
- Se lee en `GET /api/settings/activity` (spec 124).

## Pruebas

Atomicidad (fallo al auditar revierte el cambio, probado con un trigger que rechaza la inserción en `authorization_audit`), ausencia de campos prohibidos con datos centinela (unitarias y sobre Postgres), aislamiento entre organizaciones, 403 para Admin, reintento sin duplicado y límite de denegaciones. Evidencia: `tests/unit/permisos-auditoria.test.ts`, `tests/unit/permisos-gestion-http.test.ts`, `tests/unit/permisos-gestion-postgres.test.ts` y `tests/unit/permisos-migracion-postgres.test.ts` (estas dos últimas con `PERMISOS_TEST_DATABASE_URL` o `node scripts/test-permisos-postgres.mjs`).
