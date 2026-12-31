# specs/

Especificaciones de Vocero CRM. **Esta carpeta no es el mapa completo del
producto** — y saberlo antes de leerla ahorra una confusión.

## Qué hay aquí

| | Carril | Artefactos |
|---|---|---|
| `001-vocero-core` | Ciclo completo | spec, plan, research, data-model, 5 contratos, tasks, checklist |
| `002-diseno-atlas-white-label` | — | spec + plan |
| `003-paridad-inbox-whatsapp` | — | spec |
| `014-canal-instagram` | Ciclo completo | spec |
| `015-motor-agenda-universal` | Ciclo completo | spec, plan, research, data-model, 2 contratos, quickstart, checklist, tasks + la enmienda constitucional que habilitó los conectores |
| `016-atribucion-capi` | Ciclo completo | spec, plan, research, data-model, 2 contratos, quickstart, checklist, tasks |
| `017-canal-messenger` | Ciclo completo | spec (sobre los cimientos de 014: mismo adaptador-por-canal y bandera) |
| `018-anuncio-de-origen` | Ciclo completo | spec, plan, data-model, tasks (puerto de la spec 212 de Vocero Cloud; enmienda la captura de 016) |
| `019-resultados` | Ligero | spec (puerto de la pantalla Resultados de Vocero Cloud, sin gasto publicitario ni migración) |
| `020-token-ia-ui` | Ligero, con el modelo de datos dentro | spec (puerto de `ai_credentials` de Vocero Cloud, #85: Ajustes → IA, migración aditiva `0015`, sin registro de llamadas) |
| `021-despacho-estandar` | Ciclo completo | spec, plan, data-model, 1 contrato, tasks (#89: el CRM le despacha cada turno al cerebro; puerto del despachador de Vocero Cloud, migración aditiva `0016`) |
| `022-canal-tiktok` | Ciclo completo | spec, plan, tasks (TikTok por Zernio sobre los cimientos de 014 y 017; migración aditiva `0018`; la ventana y los límites pasan a declararse por canal) |
| `023-ajustes-canales` | Ligero | spec (pantalla de Instagram, Ajustes → Estado, la cuenta de Zernio resuelta contra la llave, un secreto de firma para todos los canales y el webhook dado de alta por el CRM; puerto de cuatro arreglos de un CRM de cliente, sin migración) |
| `024-texto-social-ventana-humana` | Ligero | spec (el texto de la IA sale sin formato en redes; la ventana humana de 7 días de Instagram y Messenger pasa a ser una capacidad del canal con una sola puerta; puerto de dos specs de un CRM de cliente, sin migración) |
| `026-eliminar-conversacion` | Ciclo completo | spec, plan, tasks (eliminar una conversación o el contacto entero y pedirle al cerebro que la olvide; puerto de Vocero Cloud #106; sin migración, enmienda el contrato del 021 con el evento `conversation.deleted`) |
| `028-pulido-visual` | Ligero | spec (el compositor solo ofrece lo que el canal manda; bandeja vacía y filtro por canal; «multicanal» en menú, pestaña y entrada; un compositor por conversación) |
| `029-agente-no-calla` | Ligero | spec (el agente incluido contesta saludos y «hola, prueba»; solo calla ante un cierre; recordatorio de formato al final del turno; `pnpm eval:silencios` mide contra el modelo real) |
| `027-importar-contactos` | Ligero, con el modelo de datos dentro | spec (importar un CSV de contactos con vista previa y marcar contactos «sin agente»; puerto de Vocero Cloud #108, migración aditiva `0019`) |
| `030-secreto-zernio-cifrado` | Ciclo completo | spec, plan, tasks (el secreto de firma de Zernio de los tres canales sociales pasa a AES-256-GCM; migración aditiva `0020` y los secretos ya guardados se cifran al arrancar la app) |
| `025-despacho-recuerda` | Ciclo completo | spec, plan, tasks (el despacho anota qué mensajes debe; puerto de Vocero Cloud #111, #116 y #117, migración aditiva `0017`; enmienda el contrato del 021) |
| `046-referencias-2.2` | Exento (estudio) | research (lo que se aprendió de siete CRM y bandejas open source, licencias verificadas, ranking y plan de la 2.2; la elección de Kevin) |
| `047-webhook-a-prueba-de-fallos` | Ciclo completo | spec, plan, tasks (el evento del webhook se guarda antes del 200 y se reintenta si falla; migración aditiva `0023`; enmienda el contrato del webhook: 503 si no se pudo guardar) |
| `048-pwa` | Ligero | spec (Vocero instalable en el celular con la marca de la organización: manifest, iconos PNG con `next/og`, service worker que no guarda nada y botón «Instalar app»; sin Web Push) |
| `049-respuestas-rapidas` | Ciclo completo | spec, plan, tasks (respuestas rápidas con «/» en el compositor, administradas en Ajustes; migración aditiva `0024`) |
| `050-notas-internas` | Ciclo completo | spec, plan, tasks (notas internas en el hilo, en su propia tabla; migración aditiva `0025`; enmienda el contrato SSE con `note.new` y `note.deleted`) |
| `051-borrador-por-conversacion` | Ligero | spec (lo escrito en una conversación vuelve al regresar; en el navegador, se borra al enviar, a los 7 días y al cerrar sesión) |
| `061-diseno-tarjetas` | Ligero | spec (diseño de tarjetas inspirado en la referencia 6: marco, riel de iconos, Bandeja en tarjetas, cliente en burbuja oscura, compositor en cápsula; tema Menta / Noche) |
| `062-apariencia` | Ligero | spec (Ajustes → Apariencia: temas listos, tema propio, letra, tamaño y densidad; predeterminado del negocio y elección por persona) |
| `063-fondo-chat-dibujos` | Ligero | spec (fondo del chat con dibujos a la WhatsApp, con el carnero, el pulpo, el plato de DJ y la diosa de AISHIA; Alto contraste sin dibujos) |
| `064-lista-conversaciones-rapida` | Ligero | spec (la vista previa de la lista usa el índice de `message` y una ráfaga de mensajes recarga la lista una vez por pestaña, no cuatro; menú y Ctrl+K toman la lista de la Bandeja; sin migración) |
| `065-cuenta-de-mensajes` | Ciclo completo | spec, plan, tasks, migrar (el split de Meta de 2026: se guarda también la Cuenta de mensajes, las plantillas se crean y sincronizan ahí y el webhook se registra en las dos; el sync importa `hello_world` y las creadas fuera de Vocero; migración aditiva `0026`) |
| `066-embedded-signup` | Ciclo completo | spec, plan, tasks («Conectar con Meta»: Embedded Signup v4 en Ajustes → WhatsApp con `META_APP_ID` + `META_EMBEDDED_CONFIG_ID` + `META_APP_SECRET`; canje del code, registro del número con PIN, webhook en las dos cuentas; `2388339` en la cuenta de WhatsApp ya no es fatal; sin migración; sin coexistencia) |
| `068-ia-no-habla-encima` | Ligero | spec (contestar desde la Bandeja pausa la IA con `manual_reply`, igual que desde el teléfono; 131009 con cita se reintenta como texto simple; `key` por conversación en el panel del contacto) |
| `069-api-mcp` | Ciclo completo | spec (puerto de la API v1, el MCP y su OAuth de Vocero Cloud tras `API_V1=on`; migración `0027`; simulación por el camino del Laboratorio; sin versiones, recordatorios ni plantillas por API) |
| `070-fijar-chats` | Ciclo completo | spec (fijar hasta 3 chats arriba de la Bandeja, de cada usuario; tabla `conversation_pin`, migración `0028`; chincheta en la fila y en la cabecera del celular; la API v1 no los trae) |
| `071-simulacion-traspaso-tardio` | Ligero | spec (la simulación del MCP y el Laboratorio cierran el turno tras 4 s sin novedades, con tope de 20 s, en vez de un margen fijo de 1.5 s; un traspaso lento o una despedida después del traspaso quedan en su turno) |
| `072-reacciones` | Ciclo completo | spec (reacciones del cliente y del equipo bajo la burbuja, en vivo; reaccionar desde la Bandeja en WhatsApp e Instagram/Messenger por Zernio; tabla `message_reaction`, migración `0029_reacciones`) |
| `073-sesion-siete-dias` | Ligero | spec (la sesión ya no se cae a los 7 días del login: el servidor la lee sin renovar y el navegador la renueva con base y cookie juntas; guardián unitario contra lecturas que renuevan; sin migración) |
| `074-que-no-se-pierda-nada` | Ciclo completo | spec (todos los adjuntos de Instagram, Messenger y TikTok, por Meta directo y por Zernio, copiados a `MEDIA_DIR` al llegar y un solo turno por grupo; «Editado» y «Ver el original» en WhatsApp; lo no soportado se guarda sin contenido con «Revísalo desde el teléfono»; migración `0030`) |
| `075-una-respuesta` | Ligero | spec (el despacho anuncia `dispatch_superado` y `/api/bot/messages` contesta 409 a la respuesta de un turno que el cliente ya dejó atrás, solo si el cerebro manda `dispatchId` y `dropIfSuperseded`; red de seguridad cada 60 s que relanza dos veces lo que nadie contestó y luego traspasa con `sin_respuesta`; migración `0031`) |
| `076-la-ia-vuelve-sola` | Ciclo completo | spec (la IA vuelve sola cuando el cliente escribe y el equipo lleva N horas sin escribir, ajuste por negocio en Agente, API v1 y MCP; pausa manual de 1 hora, hasta mañana a las 9:00 o indefinida; nota `humanAttention` al cerebro; migración `0032_la_ia_vuelve_sola`) |
| `077-esperando-a-una-persona` | Ligero | spec (pestaña «Esperando» en la Bandeja con semáforo de minutos, cintillo en toda la app y aviso con sonido a los 15 min; cada persona elige qué ve en Ajustes → Apariencia; `espera` y `?filter=esperando` en la API v1, `esperando` en el MCP; sin migración) |
| `078-rafaga-adaptable` | Ligero | spec (la espera antes de despachar la decide el último mensaje: saludo, «ok», texto de anuncio, ≤3 palabras, foto o sticker → `AGENT_COALESCE_LARGO_MS`, 8 s; lo demás → `AGENT_COALESCE_MS`; «escribiendo…» al encolar; sin migración) |
| `079-buscar-en-mensajes` | Ligero | spec (desde 3 letras el buscador de la Bandeja enseña «Mensajes» —texto o pie de foto, sin acentos, 30 más recientes, coincidencia resaltada— sin filtrar los chats; tocar uno abre la conversación centrada en ese mensaje; `GET /api/conversations/search-messages`; sin migración) |
| `082-cajon-pedido-vistas` | Ligero | spec (cajones «Nuevo pedido» y detalle: vistas Cómoda y Lista con chip ×N, selección con barra «Quitar» y Deshacer, avisos de catálogo en el encabezado y el pie, solo lectura, tema y móvil; diseño en `docs/design/cajon-pedido-final.html`; sin migración ni API) |
| `083-pedidos-fijar-catalogo-lista` | Ligero | spec (filas de pedido del panel en una línea con fecha y cliente debajo; fijar pedidos arriba, guardado en el navegador; «Buscar en catálogo» abre en Lista y recuerda la vista; sin migración ni API) |
| `084-catalogo-filas-compactas` | Ligero | spec («Buscar en catálogo»: Lista compacta sin foto con chip ×N que abre el editor; Tarjetas con foto, borde de 2 px, nombre completo y stepper a la izquierda; en ambas, casilla que agrega/quita y precio sin cortes; sin migración ni API) |
| [`085-articulos-cajon-como-catalogo`](085-articulos-cajon-como-catalogo/spec.md) | Ligero | spec (los «Artículos» del cajón reutilizan las piezas del catálogo: Tarjetas con foto, casilla arriba a la derecha, nombre completo y stepper a la izquierda; Lista compacta con la casilla a la izquierda; selección, topes, «Quitar», «Deshacer», avisos y «Actualizar» intactos; sin migración ni API) |
| [`086-esquema-tanda-1-issue-14`](086-esquema-tanda-1-issue-14/spec.md) | Ligero | spec (esquema aditivo único de la tanda 1 del #14: direcciones de contacto, origen, fechas y estado de envío del pedido, abonos, ajustes del negocio y descripción/reposición del artículo; migración 0040 y `resumenDeCobro`; sin UI ni API) |
| [`088-inventario-ficha-y-reposicion`](088-inventario-ficha-y-reposicion/spec.md) | Ligero | spec (precios con/sin IVA, descripción, filtros de stock y reposición con o sin movimiento; usa 0040 sin migraciones nuevas) |
| `086-pedido-menu-orders` | Ligero | spec (menú ⋮ a la derecha de «← Volver a la lista» en el detalle de `/orders`: «Copiar folio», «Repetir pedido» —solo si no es borrador— y «Cancelar pedido…» con confirmación, deshabilitada en entregado/cancelado; reutiliza `MenuMasPanel`; no se duplica en la Bandeja; sin migración ni API) |
| [`087-entrega-y-direcciones`](087-entrega-y-direcciones/spec.md) | Ligero | spec (sección Entrega del pedido: fecha Hoy/Mañana/Otra, direcciones guardadas del cliente con principal y copia de texto en el pedido; origen del cliente prellenado por canal; aviso «Modo de prueba»; sin migración: usa el esquema 086) |
| [`089-pipeline-filtros-y-nuevo-trato`](089-pipeline-filtros-y-nuevo-trato/spec.md) | Ligero | spec (filtros por prioridad y origen con chips y «Limpiar», totales por columna respetando filtros, «Nuevo trato» con buscador de contacto y etapa inicial, y color por columna derivado del tipo y la posición; `POST /api/pipeline/leads`; sin migración) |
| [`090-cobro-y-abonos`](090-cobro-y-abonos/spec.md) | Ligero | spec (abonos manuales, anulación, saldo, pestañas del pedido, alerta en Bandeja y Ajustes › Pagos; sin migración) |
| [`091-contactos-directorio-y-ficha`](091-contactos-directorio-y-ficha/spec.md) | Ligero | spec (directorio ampliado con ciudad, origen y pedidos calculados en SQL sin N+1; sección Direcciones en la ficha del contacto con crear/editar/eliminar/marcar principal; sin migración: usa el esquema 086; el saldo queda para T2) |
| [`092-envios-y-etiquetas`](092-envios-y-etiquetas/spec.md) | Ligero | spec (pestaña Envíos en Pedidos por día de despacho con estado de envío independiente, etiquetas individuales y hojas A4 de 4 a 16 o térmica 10×15, y Ajustes › Empresa e Impresión; sin migración: usa el esquema 086; la leyenda de cobro llegó con 128) |
| [`094-codigos-de-descuento`](094-codigos-de-descuento/spec.md) | Ciclo completo | spec, plan, tasks, pruebas (primera entrega de códigos de descuento de #14: un código por pedido, alcance por catálogo/productos/familias recursivas, porcentaje o fijo con moneda, cupo/revisión transaccional, reversión, histórico, columna Promo en Inventario y Pipeline → Promociones; migración aditiva `0043_illegal_maggott`) |
| [`095-recordatorio-interno-cobro`](095-recordatorio-interno-cobro/spec.md) | Ciclo completo | spec (fecha civil de seguimiento de cobro por pedido elegible con saldo, editable en Cobro y marcada como «Cobro por revisar» en Pedidos → Con saldo; migración aditiva `0044_happy_nemesis`) |
| [`096-familias-con-icono`](096-familias-con-icono/spec.md) | Ciclo completo | spec, plan, tasks (ícono opcional por familia: lista reutilizada de Categorías, emoji con búsqueda o sin ícono; columna aditiva `inventory_family.icon`, validación Zod de claves/emoji y omisión vs `null`, árbol y selector de familia; sin CSV ni cambios de jerarquía/permisos) |
| [`098-permisos-por-perfiles`](098-permisos-por-perfiles/spec.md) | Ciclo completo | spec, plan, data-model, tasks (perfiles, excepciones y auditoría; contratos en `docs/contratos/permisos/`; motor, puerto, diagnóstico, esquema y migraciones `0045`–`0046` integrados en la tanda 1; tanda 3A: migración 2.1.4, gestión owner-only, panel de equipo y cargador 2.1.5 preparatorio sin caché, parciales 2.1.8/2.1.9; sin aplicar rutas de negocio ni cambiar accesos activos; pendientes D-4/D-5/D-10 y verificación UI/E2E) |
| [`099-impuestos-por-articulo`](099-impuestos-por-articulo/spec.md) | Ciclo completo | spec, plan, tasks (contrato en `docs/contratos/impuestos/`; motor fiscal puro por artículo/línea, periodos por día civil, exento distinto de 0, redondeo por línea y fotografía versionada; adaptador puro `venta-fiscal` sin consumidores ni conexión a ventas; no cambia la fiscalidad aplicada) |
| [`100-campanas-simuladas`](100-campanas-simuladas/spec.md) | Ligero | spec (prototipo público `/demo/campanas` y simulación autenticada `/campaigns` dentro de `AppShell`; datos ficticios en el navegador, señal clara de simulación, cero envíos y 404 sin mocks o en producción) |
| [`101-navegacion-por-areas`](101-navegacion-por-areas/spec.md) | Ligero | spec (menú de escritorio lateral/superior y móvil con Operación, Gestión comercial, Inteligencia artificial y Administración; IA solo con el interruptor real del agente; Campañas solo con simulación; Ajustes al final y camino desde Ajustes para administradores) |
| [`102-paginacion-pedidos-y-envios`](102-paginacion-pedidos-y-envios/spec.md) | Ligero | spec (3.5a–b: filtros, búsqueda, orden y totales de Pedidos y Envíos en servidor antes de paginar; `ref` con corte estable; pie compartido; compatibilidad de cursor/legado; sin migración; prueba Postgres con 551 pedidos y 531 envíos; smoke UI/E2E pendiente de cierre) |
| [`108-paginacion-inventario-movimientos`](108-paginacion-inventario-movimientos/spec.md) | Ligero | spec (3.5c–d: paginación real de Inventario y Movimientos; filtros, orden, totales y referencia estable de 102 en servidor; sin migración; pruebas Postgres aislado en la rama local; smoke UI/E2E pendiente) |
| [`109-devoluciones-manuales`](109-devoluciones-manuales/spec.md) | Ciclo completo | spec, plan, tasks, data-model, contrato técnico (C05/P5: devoluciones manuales solo en cancelados, parciales/totales, anulación auditada sin borrar, idempotencia y concurrencia, guarda de `anularAbono`; migración aditiva `0048_next_gabe_jones`; UI/Rutas/DTO/eventos/auditoría; 0048 solo en pruebas efímeras y demo 3100 con 0047; pendiente E2E C05 y permisos efectivos) |
| [`128-iva-y-cobro-en-etiquetas`](128-iva-y-cobro-en-etiquetas/spec.md) | Ligero | spec (IVA del artículo en un desplegable con «Sin definir» distinto de 0 %, desglose y precio final; filtro por tarifa; instrucción de cobro opcional en etiquetas de contraentrega con permiso «Ver saldo en etiquetas de contraentrega»; sin migración) |
| [`129-cuentas-del-equipo`](129-cuentas-del-equipo/spec.md) | Completo | spec, plan, tasks, contracts (quitar del equipo sin borrar la cuenta, restablecer y cambiar contraseñas; migración `0058`) |
| [`131-importar-con-plantilla`](131-importar-con-plantilla/spec.md) | Ligero | spec (plantilla CSV para Excel y selector de archivo al importar inventario y contactos; lectura de Windows-1252 y UTF-16; la notación científica se rechaza; sin migración; escrito junto con la implementación) |
| [`110-modulo-agente-ia`](110-modulo-agente-ia/spec.md) | Ciclo completo | spec, plan, data-model, tasks (2.2/C04/P4: `AGENTE_IA` off/on/ausente + habilitación comercial local por operador + activación del responsable; `agent_profile.enabled` sigue solo como respuestas automáticas; 404/ocultar módulo deshabilitado; Bandeja manual sin tarjetas/acciones IA; corte de despacho/pendientes/proveedor/red con pendientes y sin reenviar obsoletos; migración aditiva `0047_agente_ia_modulo` con backfill solo de instalaciones activas, aplicada en demo 3100; ADR 0006 propuesto) |
| `113-bandeja-por-cursor` | Ligero | spec (paginación por cursor de mensajes y conversaciones en servidor, fase A; fase B del hilo: últimos 50, `antes`/`despues`/`alrededor`/`since`, dedup y estados monotónicos, ancla de scroll, saltos a citas/búsqueda, notas/eventos sin amontonarse; lista y menú pendientes; sin migración: índice pospuesto) |
| [`112-skeletons-listas`](112-skeletons-listas/spec.md) | Ligero | spec (skeletons con la forma y el alto reales en la primera carga de Pedidos, Envíos, Inventario, Movimientos, Bandeja, Contactos, Pipeline y detalle de pedido; al cambiar filtro o página se conservan las filas anteriores atenuadas con `aria-busy`/`inert`; sin migración) |
| `055-atajos-de-teclado` | Ligero | spec (Ctrl+K para ir a una pantalla o conversación, «?» para la ayuda; Alt+J/K, «/», Alt+R y Alt+N en la Bandeja) |
| `054-eventos-en-el-hilo` | Ligero | spec (cambios de etapa y traspaso a una persona pintados en el hilo, con lo que ya se guarda; `GET …/eventos`) |
| `056-avisos-y-sin-conexion` | Ligero | spec (avisos del sistema con Vocero oculto, sin push; banda «sin conexión» y reconexión del SSE con espera creciente) |
| `059-reenviar-y-deslizar` | Ligero | spec (reenviar cualquier mensaje con `POST …/messages/forward`; en el celular, deslizar para responder y mantener presionado para el menú) |
| `052-filtros-ventana` | Ligero | spec (filtro «Por vencer» con el chip «Vence en…»; enmienda del 2026-10-23: «Todas | No leídas» y un solo botón «Filtrar», sin «Sin responder») |
| [`138-color-de-etapa`](138-color-de-etapa/spec.md) | Ciclo completo | spec, plan, tasks, data-model (color opcional de etapa guardado en `pipeline_stage.color` con la lista cerrada `neutral|brand|warning|success|danger`; `PATCH /api/pipeline/stages/:id` lo valida y `StageDto` lo expone; sin color se deriva como antes; migración aditiva `0062_color_etapa`) |
| [`139-pipeline-diseno-limpio`](139-pipeline-diseno-limpio/spec.md) | Ligero | spec (tablero del Pipeline con la variante «limpia»: superficie `--bg-raised`/`--bg-subtle`, columnas teñidas por tono con contador circular y `data-contador-etapa`, tarjetas blancas con prioridad como punto, botón de conversación discreto y actividad compacta; sin migración ni cambios de contrato) |
| [`140-promociones-en-gestion-comercial`](140-promociones-en-gestion-comercial/spec.md) | Ligero | spec (Promociones deja de ser pestaña de Pipeline y pasa a `/promotions` en «Gestión comercial» con su icono y permisos; `/pipeline?vista=promociones` redirige servidor-side; Pipeline queda solo con el tablero; sin migración) |
| [`141-etapas-arrastrar-y-ordenar`](141-etapas-arrastrar-y-ordenar/spec.md) | Ligero | spec («Gestionar etapas» reordena arrastrando el asa o con teclado vía `@dnd-kit`, sin flechas Subir/Bajar; filas con asa, color a la izquierda, nombre y carril fijo con papelera o píldora ganado/perdido; anuncios accesibles en español; `src/lib/etapas-orden.ts` y su prueba; sin migración) |

Los tres carriles —ciclo completo, ligero y exento— están definidos en el
[Principio VI de la constitución](../.specify/memory/constitution.md). El
criterio no es el tamaño de la feature: es si toca el **modelo de datos** o un
**contrato publicado**.

Lo que se ve arriba es esa gradación en la práctica, antes de que estuviera
escrita: `001` era el producto entero y llevó el ciclo completo; los siguientes
fueron acotándose.

## Dónde está el resto

Entre `003` y la versión 1.2.0 de la app entraron doce features con
comportamiento observable —la API de servicio para un cerebro externo, bitácora
de etapas, alta manual de prospectos, monto, prioridad, ficha del lead, tema
oscuro, responsividad, plantillas multivariable, envío instantáneo, icono de la
pestaña y versión visible— **sin spec en esta carpeta**. Se implementaron antes
de que el Principio VI tuviera un carril intermedio, y esa es la razón, no una
excusa.

Su comportamiento sí está especificado, en dos sitios mejores que un documento
escrito a posteriori:

- **[`tests/e2e/`](../tests/e2e/)** — el comportamiento observable, con sus
  criterios de aceptación. A diferencia de un spec, estos guiones **se
  ejecutan**: cada uno tiene su `scripts/e2e-*.mjs` o se conduce con Playwright.
  Si el código deja de cumplirlos, se pone rojo.
- **El historial de PRs** — el problema que resolvía cada feature, las
  decisiones de diseño con su motivo, y qué se descartó y por qué.

No se van a escribir specs retroactivos para esas trece. Serían una cuarta copia
de algo ya documentado, y la única que nadie ejecuta: la que envejece hasta
contradecir a las otras tres, con el agravante de estar en la carpeta donde uno
espera encontrar la verdad.

## De aquí en adelante

Toda feature declara su carril **antes** de escribir código y deja su `spec.md`
aquí, ciclo completo o ligero. Un spec escrito después de implementar se marca
como tal en su encabezado: es documentación, no diseño, y confundirlos hace
creer dentro de un año que esas decisiones se tomaron antes de programar.
