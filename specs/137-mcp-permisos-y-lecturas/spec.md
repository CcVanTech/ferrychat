# 137 — MCP: permisos efectivos, confirmación humana y lecturas comerciales

**Fecha:** 2026-12-29. **Carril:** ciclo completo (contratos publicados: MCP, API v1, OAuth). Sin migración.

Amplía [069](../069-api-mcp/spec.md) y [098](../098-permisos-por-perfiles/spec.md). Contrato: [contracts/mcp.md](contracts/mcp.md).

## Historias

1. **P1.** Como dueño, quiero que el MCP liste y ejecute solo lo que la persona detrás de la credencial puede hacer HOY, con o sin política de permisos.
2. **P1.** Como dueño, quiero aprobar yo, en el CRM, lo que borra o cambia cómo contesta el agente.
3. **P2.** Como dueño, quiero buscar entre todos mis contactos, no solo los primeros 200.
4. **P2.** Como dueño, quiero que un asistente consulte catálogo, existencias, pedidos y promociones, sin ver costos ni datos de mis clientes, y solo si se lo concedo.

## Requisitos

### Tanda 0

- **RF-01** `tools/list` y `tools/call` usan los alcances vigentes (credencial ∩ rol o permisos). Sin política, a quien bajan a miembro no se le listan las herramientas de configuración ni las guías.
- **RF-02** Exigen aprobación humana: `delete_knowledge`, `delete_pipeline_stage`, `delete_quick_reply`, `load_role`, `save_ai_key` y `update_agent_config` cuando trae `instructions`, `escalationRules` o `enabled`.
- **RF-03** Ningún argumento ni respuesta del MCP sirve para aprobar. Aprueba la persona dueña de la credencial, con su sesión y desde el mismo origen. La aprobación vale para esa credencial y esa petición exacta, una vez, 10 minutos.
- **RF-03b** La pantalla muestra quién lo pide y lo que hay hoy; el resultado sale del servidor, nunca de la URL. Topes: cuerpo 256 KB, lote 20, petición a confirmar 32 000 caracteres, 20 pendientes por credencial y 200 en total; cada `tools/call` cuesta una unidad del límite.
- **RF-03c** GET y POST de la pantalla comprueban antes banderas, credencial viva y permisos de hoy de quien lo pidió; si fallan no se lee el detalle ni se decide (POST 403).
- **RF-03d** Los argumentos se validan con los esquemas de la API antes de retenerlos. La cuota se cobra una vez y antes de tocar la confirmación: un 429 o un argumento inválido no gastan la aprobación.
- **RF-03e** La mutación vuelve a leer, con las filas tomadas y en su misma transacción, todo lo que se va a borrar o reemplazar (incluidas las tarjetas que se mueven y las herramientas del agente). Si cambió, no escribe y se pide otra aprobación. Borrar una etapa comprueba origen, destino y tarjetas, las mueve y la borra en una sola transacción con bloqueos en orden fijo, también desde la pantalla y la v1.
- **RF-04** `search_contacts` pagina en la base: `total` real, `page`, `pages`, `nextPage`.

### Tanda 1 (solo lectura)

- **RF-05** Alcances nuevos `catalog_read`, `stock_read`, `orders_read`, `promos_read`. `read` no los incluye; ninguna llave o app anterior los gana. En OAuth se ofrecen sin marcar.
- **RF-06** Cada alcance recorta lo que la persona puede: `inventario.ver` (catálogo y existencias), `inventario.existencias` (movimientos, con política), `pedidos.ver`, `promociones.aplicar`.
- **RF-07** Con `PEDIDOS` apagado: rutas 404 y herramientas ausentes.
- **RF-08** Respuestas por lista blanca. Nunca costos, márgenes, direcciones, notas, motivos de texto libre, nombres ni teléfonos en las lecturas comerciales. El precio de catálogo solo si la persona ve precios.
- **RF-08b** En `GET /contacts`, `ciudad` llega `null` a una credencial. `GET /me` enseña los alcances vigentes, `send` incluido.
- **RF-09** Promociones: solo las aplicables hoy (activas, en ventana, con cupo, en la moneda del negocio). La clave interna de las automáticas no sale.

## Restricciones de specs previas que se respetan

- 115: el costo no sale por v1/MCP.
- 117: sin autorización bajo costo por credencial.
- 119: con política, ninguna credencial recibe saldos de `GET /contacts`, tampoco con `orders_read`. Los saldos **de pedidos** sí salen con `orders_read`: es lo que ese alcance concede.
- 133: cédula, correo y ciudad nunca por credencial.

## Límites conocidos (fuera de alcance)

- La confirmación es de las **herramientas del MCP**. Llave `vk_` y token OAuth `vat_` operan también la API v1, que ejecuta sin confirmación: conectar por OAuth **no** es una protección. Cerrar esa frontera requiere una decisión aparte.
- Una aprobación se gasta al intentar ejecutar: si la operación falla por otra causa (p. ej. `sin_cerebro` o un error del servidor), hay que volver a aprobar.
- No exigen confirmación: `update_knowledge`, `update_quick_reply`, `update_pipeline_stage`, `update_calendar_settings`, `update_contact`, `move_lead`.
- El perfil Bodega **no puede usar hoy las lecturas comerciales**: MCP y OAuth exigen `read`, y crear llaves exige `integraciones.configurar`, que no tiene (la llave actúa con los permisos de quien la crea).
- La paginación es por desplazamiento (`page`), sin foto fija: con cambios concurrentes puede repetir o saltar elementos.
- Las solicitudes viven en memoria: se pierden al reiniciar y suponen un proceso por instancia.
- Sin escrituras comerciales ni campañas.

## Aceptación

`tests/unit/{mcp,mcp-confirmacion,mcp-confirmacion-postgres,comercial-v1,comercial-tenants-postgres,api-v1,oauth}.test.ts` (las de Postgres crean y borran su propia base en el servidor local de `POSTGRES_PRUEBAS_URL`), más `etapa-borrado-postgres` y `e2e-preflight` y `scripts/e2e-api-mcp.mjs` (secciones 4b–4d y 7b; guion `tests/e2e/us-api-mcp.md`).
