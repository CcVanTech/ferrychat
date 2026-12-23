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

## Pruebas

Atomicidad (fallo al auditar revierte el cambio), ausencia de campos prohibidos con datos centinela, aislamiento entre organizaciones, 403 para Admin, reintento sin duplicado y límite de denegaciones.
