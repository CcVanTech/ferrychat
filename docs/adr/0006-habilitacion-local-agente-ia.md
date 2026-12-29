# 0006 — Habilitación local del módulo de agente de IA en tres niveles

- **Fecha:** 2026-12-23
- **Estado:** Propuesto
- **Decisores:** responsable del producto del #14 (pendiente de aceptar)

## Contexto

FerryChat es self-hosted y una instancia es un negocio. El módulo de agente de IA (perfil, conocimiento, Laboratorio, proveedor, despacho por `/api/bot/*`) estaba siempre visible y el único interruptor, `agent_profile.enabled`, mezclaba «puedo usar el módulo» con «contesto automáticamente». C04/P4 pide una habilitación comercial local por organización seguida de una activación del cliente, sin servidor central, licencias ni dependencia de red, y conservar las instalaciones que ya tenían el agente activo al actualizar.

## Decisión

1. **Tres niveles distintos** en `src/server/agent/estado.ts`:
   - `AGENTE_IA` de despliegue: `off` veta siempre; `on` habilita el flujo; ausente conserva solo lo que ya estaba activo.
   - `agent_module.commercial_enabled` por organización: la escribe solo el operador por CLI local (`pnpm agente:ia habilitar|revocar`).
   - `agent_module.activated`: la activa solo el propietario del negocio (`owner`) desde Ajustes (`/settings/agent`).
2. `agent_profile.enabled` queda como interruptor exclusivo de respuestas automáticas; la pausa por conversación (`ai_enabled`/`handoff_at`) sigue independiente. Activar el módulo no enciende respuestas.
3. Sin módulo activado: superficies de IA 404, Bandeja manual sin controles/referencias de IA, y todos los caminos de despacho/proveedor/red de seguridad/acciones IA cortados. Los mensajes y los indicadores humanos se conservan.
4. Al deshabilitar o arrancar con el módulo inactivo se descartan despachos pendientes/en vuelo y se marcan revisados los entregados: los turnos obsoletos no se reenvían al volver. Nunca se borran mensajes.
5. La migración `0047` crea `agent_module` y copia como activas únicamente las organizaciones con `agent_profile.enabled=true`; no activa a nadie más.

## Alternativas consideradas

- **Usar solo `agent_profile.enabled` como habilitación**: mezcla respuestas con acceso al módulo; un negocio con respuestas pausadas perdería sus controles de gestión.
- **Licencia remota / servidor central**: contradice P4 y la soberanía (Principio II).
- **Un solo booleano por organización**: no separa la habilitación del operador de la activación del cliente.
- **Bloquear solo en UI**: deja despachos y llamadas al proveedor activos por API.
- **Borrar despachos pendientes**: simple pero altera filas de auditoría; se marcan como descartados y no se toca `message`.

## Consecuencias

- Una instalación nueva sin `AGENTE_IA=on` no muestra el módulo; el operador debe encender la bandera y habilitar comercialmente la organización.
- Una actualización conserva a quien ya tenía `agent_profile.enabled=true` sin tocar su interruptor de respuestas; las demás no se activan.
- `scripts/agente-ia.ts` es la única puerta de habilitación comercial; no hay endpoint HTTP que un miembro del negocio pueda invocar.
- Deshabilitar con turnos en curso puede dejar mensajes sin respuesta automática: es la bandeja manual, y el cliente sigue visible para una persona.
- Reversión: retirar `AGENTE_IA` o borrar la fila de `agent_module` vuelve a deshabilitar; los datos de mensajes/negocio no se tocan.
