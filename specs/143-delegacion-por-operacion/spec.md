# 143 — Delegar a llaves y asistentes, operación por operación

**Fecha:** 2026-12-30. **Carril:** ciclo completo (contratos publicados: MCP, API v1, OAuth; permisos; modelo de datos). Migraciones aditivas `0063` (datos) y `0064` (tabla de idempotencia).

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
- **RF-05** Ver, aplicar, crear y editar promociones son operaciones independientes; ninguna arrastra otra.
- **RF-06** `whoami` enseña `operations` con lo vigente, también sin `read`.
- **RF-07** Compatibilidad: `read`, `operate`, `send`, `configure`, `catalog_read`, `stock_read`, `orders_read` y `promos_read` siguen valiendo y significan exactamente las operaciones que ya permitían. Una credencial anterior no gana operaciones nuevas: hay que reconectar o crear otra llave.
- **RF-08** Consentimiento y creación de llaves usan el mismo selector: grupos con casilla de tres estados, despliegue aparte, contador, expandir/contraer todo, selección global. **Nada viene marcado.** Lo sensible no entra en bloque y se señala. Solo operaciones reales en la instancia.
- **RF-09** Lo sensible conserva la confirmación humana de 137 en el MCP.
- **RF-09b** Quien autoriza una app puede verla y desconectarla en Ajustes → Apps conectadas: solo las suyas, sin acceso a llaves ni a las de otras personas. Quien configura integraciones conserva la vista de todas en «API y MCP».

## Escrituras comerciales

- **RF-10** Ocho operaciones, sin paquete: `orders.create`, `orders.update`, `promotions.apply`, `products.create`, `products.update`, `products.price_update`, `promotions.create`, `promotions.update`. Exigen `PEDIDOS`.
- **RF-11** Pedidos: solo borradores, comprobado con la fila tomada (`409 pedido_no_borrador`). El precio es el del catálogo; no se acepta modalidad de cobro, estado ni precio de línea. Aplicar un código solo lo anota en el borrador: el cupo se usa al confirmar, que es de una persona.
- **RF-12** Productos: se crean sin existencias ni costo. Editar no cambia precio, IVA, existencias ni archiva; precio e IVA son su propia operación.
- **RF-13** Crear exige `Idempotency-Key` (en el MCP, `idempotencyKey`): misma clave y datos devuelven lo creado; con otros datos, `409 idempotency_conflict`. La marca se escribe en la transacción del alta.
- **RF-14** Por el MCP, cambiar precios y crear o editar promociones pide aprobación humana (137); si lo aprobado cambió, no se escribe. Repetir un alta de promoción ya hecha (misma credencial, clave y cuerpo, con la credencial y el permiso vigentes) devuelve su recibo sin escribir ni pedir otra aprobación. Por una llave de canal API no hay confirmación, como en 137.
- **RF-15** Constancia a nombre de la llave o app en la misma transacción. Toda escritura responde solo un recibo (ids y folio), también al repetir con la misma clave: leer el resultado exige su operación de lectura.
- **RF-16** 30 escrituras por minuto y credencial, además de las 120 peticiones.

## Fuera

Confirmar, cancelar, preparar o entregar pedidos; ajustar o reponer existencias; costos; archivar o borrar productos; borrar promociones; abonos, devoluciones, envíos y campañas.

## Aceptación

`tests/unit/{comercial-escritura-postgres,delegacion-operaciones,api-v1,mcp,oauth,comercial-v1,comercial-bodega-postgres,permisos-efectivos-postgres}.test.ts` y `scripts/e2e-api-mcp.mjs` (secciones 6 a 6e).
