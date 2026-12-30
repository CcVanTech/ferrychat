# 143 — Delegar a llaves y asistentes, operación por operación

**Fecha:** 2026-12-30. **Carril:** ciclo completo (contratos publicados: MCP, API v1, OAuth; permisos). Migración de datos aditiva (`0063`).

Amplía [098](../098-permisos-por-perfiles/spec.md) y [137](../137-mcp-permisos-y-lecturas/spec.md). Contrato: [contracts/mcp.md](contracts/mcp.md). Decisión: [ADR-0016](../../docs/adr/0016-delegacion-por-operacion.md).

## Problema

Los alcances eran paquetes (`read`, `operate`, `configure`…): no se podía dar una cosa sin las demás, ni que la propietaria decidiera qué puede delegar cada perfil. Además `whoami` podía no listar promociones que la persona sí veía: `promociones.gestionar` no admitía ninguna credencial, `promociones.aplicar` solo entraba con `promos_read` (sin marcar y fuera de `read`) y sin `read` se omitía toda la lista.

## Historias

1. **P1.** Como propietaria, delego exactamente las operaciones que marco, sin lectura general ni accesos escondidos.
2. **P1.** Como propietaria, decido desde Equipo qué puede delegar cada perfil o persona, aparte de lo que puede hacer en el CRM.
3. **P1.** Como dueña de una integración ya conectada, nada cambia: ni gano ni pierdo acceso al actualizar.
4. **P2.** Como persona que autoriza, elijo por grupos, con lo sensible marcado aparte.

## Requisitos

- **RF-01** Un catálogo único de operaciones (`src/lib/permisos/operaciones.ts`) alimenta rutas v1, herramientas MCP, OAuth, llaves, selector y Equipo.
- **RF-02** Efectivo en cada petición: concedido ∩ permisos del CRM de la persona hoy ∩ `delegar.<operación>` ∩ módulos y banderas. Revocar cualquiera corta en la siguiente petición.
- **RF-03** La propietaria delega todo; Admin, todo lo que tiene. Los demás, lo que su perfil o excepciones permitan. Los perfiles predefinidos delegan lo que ya podían; las operaciones nuevas, solo dueña y Admin hasta que la propietaria las encienda.
- **RF-04** Sin política aplicada manda el rol: dueña y administrador todo; miembro solo lo que ya podía (nada de configuración ni operaciones nuevas).
- **RF-05** Ver, aplicar y gestionar promociones son operaciones independientes; ninguna arrastra otra. (Hoy solo existe la de ver.)
- **RF-06** `whoami` enseña `operations` con lo vigente, también sin `read`.
- **RF-07** Compatibilidad: `read`, `operate`, `send`, `configure`, `catalog_read`, `stock_read`, `orders_read` y `promos_read` siguen valiendo y significan exactamente las operaciones que ya permitían. Una credencial anterior no gana operaciones nuevas: hay que reconectar o crear otra llave.
- **RF-08** Consentimiento y creación de llaves usan el mismo selector: grupos con casilla de tres estados, despliegue aparte, contador, expandir/contraer todo, selección global. **Nada viene marcado.** Lo sensible no entra en bloque y se señala. Solo operaciones reales en la instancia.
- **RF-09** Lo sensible conserva la confirmación humana de 137 en el MCP.

## Fuera

Escrituras de pedidos, productos y promociones (feature siguiente). Confirmar o cancelar pedidos, existencias, dinero, envíos y campañas: nunca.

## Aceptación

`tests/unit/{delegacion-operaciones,api-v1,mcp,oauth,comercial-v1,comercial-bodega-postgres,permisos-efectivos-postgres}.test.ts` y `scripts/e2e-api-mcp.mjs` (secciones 6 a 6d).
