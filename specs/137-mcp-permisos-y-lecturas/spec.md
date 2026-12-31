# 137 — MCP: permisos efectivos, confirmación humana y lecturas comerciales

**Fecha:** 2026-12-29. **Carril:** ciclo completo (contratos publicados: MCP, API v1, OAuth). Migración aditiva (decisiones del 2026-12-30).

Amplía [069](../069-api-mcp/spec.md) y [098](../098-permisos-por-perfiles/spec.md). Contrato: [contracts/mcp.md](contracts/mcp.md).

## Historias

1. **P1.** Como dueño, quiero que el MCP liste y ejecute solo lo que la persona detrás de la credencial puede hacer HOY, con o sin política de permisos.
2. **P1.** Como dueño, quiero aprobar yo, en el CRM, lo que borra o cambia cómo contesta el agente.
3. **P2.** Como dueño, quiero buscar entre todos mis contactos, no solo los primeros 200.
4. **P2.** Como dueño, quiero que un asistente consulte catálogo, existencias, pedidos y promociones, sin ver costos ni datos de mis clientes, y solo si se lo concedo.
5. **P1.** Como dueño, quiero que la credencial que le doy a un asistente no pueda saltarse la confirmación usando la API REST.
6. **P2.** Como persona de Bodega, quiero conectar un asistente solo a catálogo y existencias, sin abrirle contactos ni conversaciones.
7. **P1.** Como dueño, quiero que la llave de IA guardada nunca viaje a un proveedor o dirección distintos de aquellos para los que la pegué.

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

### Canal de la credencial (ADR-0014)

- **RF-10** Un token OAuth solo abre `/api/v1/mcp`; en cualquier otra ruta v1, `403 wrong_channel`.
- **RF-11** Toda llave nueva es de canal `api` (por defecto) o `mcp`; en la otra puerta, `403 wrong_channel`. Una llave `mcp` no admite `send`.
- **RF-12** Las llaves anteriores no tienen canal: siguen abriendo las dos puertas, Ajustes las marca «Heredada» y avisa de que con ellas la confirmación se puede eludir por REST.
- **RF-13** El canal se comprueba en la puerta. Las llamadas del MCP a los handlers v1 siguen funcionando y no se pueden imitar desde fuera.

### Confirmaciones persistentes (ADR-0012)

- **RF-14** Las solicitudes viven en `mcp_confirmation`, con `organization_id`; sobreviven reinicios y sirven a varios procesos. Una aprobación la consume un solo proceso.
- **RF-15** Ningún secreto de los argumentos queda en claro, ni en la base ni en los logs.
- **RF-16** Se conservan RF-03 a RF-03e. Los topes de RF-03b se cumplen entre procesos; las caducadas se limpian al pedir otra.

### Solo lecturas comerciales

- **RF-17** Por OAuth y en llaves nuevas se pueden conceder solo alcances comerciales: no se añade `read`. Si se pide `operate` o `configure`, `read` sigue siendo obligatorio.
- **RF-18** La persona ve en el consentimiento solo como concedible lo que su perfil permite; Bodega: catálogo y existencias. El perfil no cambia.
- **RF-19** Sin `read`, `whoami` (`GET /me`) responde negocio, credencial, alcances y límites, sin la lista de permisos; las demás herramientas de lectura no se listan ni responden.
- **RF-20** Ninguna respuesta comercial lleva nombre ni contacto del cliente.
- **RF-20b** `contactId` de un pedido, y filtrar por él, exigen además `read` y `contactos.ver`. Sin ellos el campo no sale y el filtro responde `403 insufficient_scope` antes de consultar.

### Destino de la llave de IA

- **RF-21** Guardar sin llave solo cambia el modelo. Cambiar proveedor o dirección exige la llave: `422 llave_requerida`, sin escribir, desde la pantalla, la API v1 y el MCP.
- **RF-22** «Probar conexión» y «Traer modelos» sin llave solo usan la guardada contra su mismo proveedor y dirección.
- **RF-23** Dos direcciones son la misma si solo difieren en mayúsculas del esquema o el host, puerto por defecto, barras finales o el `/v1` final.
- **Endurecimiento de la revisión final.** La `baseUrl` se valida por componentes (sin usuario, contraseña, query ni fragmento) y lo heredado se enseña saneado sin cambiar a dónde se llama. Las peticiones con la llave no siguen redirecciones. Los escritores de la credencial toman el mismo bloqueo, en el mismo orden (negocio, fila, auditoría); sin fila, guardar sin llave no escribe. El vencimiento de una confirmación usa el reloj de Postgres bajo bloqueo; las ilegibles se descartan; volver a pedir no gasta una aprobación.

## Restricciones de specs previas que se respetan

- 115: el costo no sale por v1/MCP.
- 117: sin autorización bajo costo por credencial.
- 119: con política, ninguna credencial recibe saldos de `GET /contacts`, tampoco con `orders_read`. Los saldos **de pedidos** sí salen con `orders_read`: es lo que ese alcance concede.
- 133: cédula, correo y ciudad nunca por credencial.

## Límites conocidos (fuera de alcance)

- Las llaves heredadas abren MCP y API v1: con ellas la confirmación se puede eludir por REST hasta revocarlas.
- Una llave de canal API con `configure` ejecuta sin confirmación: está pensada para integraciones, no para asistentes.
- Una aprobación se gasta al intentar ejecutar: si la operación falla por otra causa (p. ej. `sin_cerebro` o un error del servidor), hay que volver a aprobar.
- No exigen confirmación: `update_knowledge`, `update_quick_reply`, `update_pipeline_stage`, `update_calendar_settings`, `update_contact`, `move_lead`.
- Crear llaves sigue exigiendo `integraciones.configurar`: Bodega conecta por OAuth, no crea llaves.
- La paginación es por desplazamiento (`page`), sin foto fija: con cambios concurrentes puede repetir o saltar elementos.
- Sin escrituras comerciales ni campañas.

## Aceptación

`tests/unit/{ai-redirecciones,ai-credencial-concurrencia-postgres,mcp,mcp-confirmacion,mcp-confirmacion-postgres,mcp-confirmacion-almacen-postgres,comercial-v1,comercial-tenants-postgres,comercial-bodega-postgres,api-v1,oauth,canal-credencial,ai-credentials}.test.ts` (las de Postgres crean y borran su propia base en el servidor local de `POSTGRES_PRUEBAS_URL`), más `etapa-borrado-postgres` y `e2e-preflight` y `scripts/e2e-api-mcp.mjs` (secciones 4b–4d y 7b; guion `tests/e2e/us-api-mcp.md`).
