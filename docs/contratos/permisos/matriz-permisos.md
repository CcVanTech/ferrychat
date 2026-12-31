# Permisos por perfiles · Matriz de permisos y rutas

Propuesta, 23/12/2026. «Hoy» describe lectura estática de `350dd72`; **no se ejecutó ninguna prueba**. Reglas en el [contrato](contrato-v1.md).

## 1. Cómo leer

✔A / ✘A = aprobado · ✔ / ✘ = default propuesto, **no acordado** (D-1) · `exc.` = solo con excepción explícita del Propietario · `prot.` = protegido.
El Propietario (**Prop**) tiene todo el catálogo dentro de los módulos habilitados [A].

## 2. Matriz por perfil

| Permiso | Prop | Admin | Supervisor | Vendedor | Bodega |
|---|---|---|---|---|---|
| `equipo.perfiles` (perfiles, asignación, excepciones) | prot. | ✘A | ✘A | ✘A | ✘A |
| `auditoria.ver` | prot. | ✘ | ✘ | ✘ | ✘ |
| `equipo.ver` | ✔ | ✔ | ✘ | ✘ | ✘ |
| `equipo.alta` (alta de cuentas; Admin la trae y se le puede retirar por excepción) | ✔ | ✔ | ✘A | ✘A | ✘A |
| `conversaciones.ver` · `.responder` | ✔ | ✔ | ✔ | ✔A | ✘ |
| `conversaciones.eliminar` | ✔ | ✔ | ✘ | ✘ | ✘ |
| `contactos.ver` · `.editar` | ✔ | ✔ | ✔ | ✔A | ✘ |
| `contactos.importar` | ✔ | ✔ | ✘ | ✘ | ✘ |
| `contactos.exportar` (133) | ✔ | ✔ | ✘ | ✘ | ✘ |
| `ventas.operar` (pipeline, citas) | ✔ | ✔ | ✔ | ✔A | ✘ |
| `pedidos.ver` · `.operar` | ✔ | ✔ | ✔ | ✔A | ✘ |
| `promociones.aplicar` | ✔ | ✔ | ✔ | ✔A | ✘ |
| `promociones.gestionar` | ✔ | ✔ | ✘ | ✘A | ✘ |
| `pedidos.autorizar_bajo_costo` (117; independiente de `inventario.costos`; Admin/Supervisor solo con excepción explícita) | ✔ | exc. A | exc. A | ✘ | ✘ |
| `abonos.registrar` | ✔ | ✔ | ✔ | ✔A | ✘ |
| `abonos.anular` (PROV-02) | ✔ | ✔ | exc. A | ✘A | ✘ |
| `envios.operar` (programar, estado, etiquetas) | ✔ | ✔ | ✔ | ✔A | ✔A |
| `etiquetas.ver_saldo` (128; saldo en la etiqueta de contraentrega; requiere `envios.operar`; no abre importes en ningún otro sitio) | ✔ | ✔ | ✔ A | ✔ A | ✔ A |
| `inventario.ver` | ✔ | ✔ | ✔ | ✔ | ✔ |
| `inventario.existencias` (ajustar, reponer, movimientos) | ✔ | ✔ | ✔ | ✘A | ✔A |
| `inventario.precios` (precio, IVA) | ✔ | ✔ | ✘ | ✘A | ✘ |
| `inventario.costos` (ver y editar costo y margen) | ✔ | ✔ | ✘ | ✘ | ✘ |
| `inventario.catalogo` (crear, activar, borrar, familias, categorías, fotos, importar) | ✔ | ✔ | ✘ | ✘ | ✘ |
| `datos.exportar` | ✔ | ✔ | ✘ | ✘A | ✘ |
| `resultados.ver` (globales) | ✔ | ✔ | ✔ | ✘A | ✘ |
| `respuestas.gestionar` | ✔ | ✔ | ✘ | ✘A | ✘ |
| `agente.configurar` (perfil, conocimiento, Laboratorio) | ✔ | ✔ | ✘ | ✘A | ✘ |
| `negocio.configurar` (empresa, pagos, impresión, apariencia, agenda, etapas, plantillas, demo) | ✔ | ✔ | ✘ | ✘A | ✘ |
| `marca.configurar` | ✔ | ✘ | ✘ | ✘A | ✘ |
| `canales.configurar` (Instagram, Messenger, TikTok) | ✔ | ✘ | ✘ | ✘A | ✘ |
| `integraciones.configurar` (IA, WhatsApp, webhook, CAPI, Zoom, Google, API y apps) | ✔ | ✔ | ✘ | ✘A | ✘ |

Sin asignar y perfil desconocido: ✘ en todo [A]. Plantillas: enviar una plantilla ya aprobada es `conversaciones.responder`.

`marca.configurar` y `canales.configurar` son claves aparte porque hoy solo las tiene `owner`: ningún predefinido las incluye. Excepciones: `equipo.alta` solo sobre Admin (ningún otro perfil, ni personalizado, puede tenerlo); `abonos.anular` nunca para Vendedor ni Bodega.

## 3. Pruebas negativas comunes (todas las filas de §4–§6)

| ID | Caso | Esperado |
|---|---|---|
| N1 | Sin credencial o sesión | 401 (o el código público actual) |
| N2 | Sin asignar o sin el permiso, llamando directo | 403, sin efectos ni datos |
| N3 | Excepción `denegar` sobre un perfil que permite | 403 |
| N4 | Recurso de otra organización | 404 |
| N5 | Bandera apagada con perfil que permite | 404 |
| N6 | Permiso retirado entre dos peticiones con la misma sesión | La segunda es 403 |
| N7 | Llave o token de la persona sin ese permiso | 403 |

## 4. Rutas de sesión

`ver → responder` indica GET → mutaciones. Todas pasan de «guarda propia o ninguna» a una guarda única por permiso.

| Rutas bajo `/api` | Hoy | Permiso | Negativa específica además de N |
|---|---|---|---|
| `conversations`, `conversations/search-messages`, `[id]/messages` GET, `[id]/eventos`, `[id]/notes` GET, `media/[assetId]` | miembro | `conversaciones.ver` | Bodega no descarga adjuntos ni busca en mensajes |
| `[id]/messages` POST, `media`, `template`, `forward`, `forward-image`, `reaction`, `notes` POST, `[id]` PATCH, `contacts/[id]/start-conversation` | miembro | `conversaciones.responder` | Sin permiso no sale tráfico al canal |
| `[id]/notes/[noteId]` DELETE | autor o configura | `.responder` + autor, o `negocio.configurar` | No borra nota ajena |
| `[id]/pin` | miembro (personal) | `conversaciones.ver` | — |
| `[id]` DELETE | configura | `conversaciones.eliminar` | Supervisor 403 |
| `contacts`, `contacts/[id]`, `addresses/**` | miembro | `contactos.ver` → `.editar` | Bodega 403 |
| `contacts/[id]/consentimiento` | nuevo (sin acceso por rol legado) | `contactos.ver` → `.editar` | Bodega 403 |
| `contacts/import` | miembro | `contactos.importar` | Vendedor 403, cero filas |
| `contacts/search` (133) | miembro | `contactos.ver` | La cédula solo se busca y viaja con `.editar` y sesión |
| `contacts/export.csv` (133) | propietario y Admin | `contactos.exportar` | Nunca por llave u OAuth; sin `.editar`, sin columna de cédula |
| `pipeline/board` · `pipeline/leads/**` | miembro | `ventas.operar` | — |
| `pipeline/stages/**` | miembro | GET `ventas.operar`; mutación `negocio.configurar` | Vendedor no crea ni borra etapas |
| `bookings/**` | miembro | `ventas.operar` | N5 con `AGENDA` |
| `orders` GET/POST, `orders/[id]` GET/PATCH, `confirm`, `status`, `payment-follow-up`, `pending-balances` | miembro | `pedidos.ver` → `.operar` | El cuerpo no admite precio ni IVA; Bodega 403 |
| `orders/[id]/promo` | miembro | `promociones.aplicar` | No crea ni edita códigos |
| `inventory/[id]/price-authorization` POST | Dueño o excepción Admin/Supervisor | `pedidos.autorizar_bajo_costo` (+ `PEDIDOS`) | Sin `inventario.costos` no recibe costos/margen ni motivo ajeno; referencia opaca de servidor; no autoriza descuentos |
| `orders/[id]/payments` POST | miembro | `abonos.registrar` | — |
| `payments/[paymentId]/void` | configura | `abonos.anular` | Supervisor sin excepción 403; con excepción 200 |
| `orders/[id]/refunds/**` | owner o admin | `abonos.anular` y rol owner/admin (sin permiso propio todavía) | Admin con perfil Vendedor 403 |
| `orders/shipments`, `orders/labels` | miembro | `envios.operar` | Respuesta sin importes ni notas (salvo, en etiquetas con `cobro=1`, el saldo a quien tiene `etiquetas.ver_saldo`); ID de pedido no enviable no revela datos |
| `promos/**` | GET miembro; mutación configura | GET `promociones.aplicar`; mutación `promociones.gestionar` | Vendedor 403 al crear |
| `inventory` GET, `categories` GET, `families` GET | miembro | `inventario.ver` | — |
| `inventory` POST, `[id]` DELETE, `active`, `image`, `categories/**`, `families/**`, `import/**` | mixto (alta y foto: miembro) | `inventario.catalogo` | Vendedor y Bodega 403 |
| `inventory/[id]` PATCH | miembro (`active`: configura) | Por campo: precio/IVA `.precios`; costo `.costos`; resto `.catalogo` | PATCH mezclado se rechaza entero |
| `[id]/adjust`, `[id]/restock`, `movements` | miembro | `inventario.existencias` | Vendedor 403, existencia intacta |
| `inventory/export.csv`, `movements/export.csv`, `imports/[id]/backup.csv` | miembro | `datos.exportar` | Vendedor 403 sin cuerpo CSV |
| `analytics/{sales,bot,ads,hygiene}` | miembro | `resultados.ver` | Vendedor 403 |
| `quick-replies/**` | GET miembro; mutación configura | `conversaciones.ver` → `respuestas.gestionar` | — |
| `agent/**`, `kb/**`, `lab/**` | miembro (preset: configura) | `agente.configurar` | Vendedor no enciende el agente ni gasta saldo en Laboratorio |
| `onboarding/status` | configura | `negocio.configurar` | — |
| `templates` GET · POST, `templates/sync` | miembro | `conversaciones.responder` · `negocio.configurar` | Vendedor no crea ni sincroniza |
| `calendar/**`, `seed/demo` | miembro | `negocio.configurar`; GET `calendar/availability`: `ventas.operar` (quien agenda ve los huecos) | Demo con base vacía: Vendedor 403 |
| `settings/{company,payments,printing}`, `settings/appearance` PUT | configura | `negocio.configurar` | Lecturas que necesite operar salen por DTO mínimo |
| `settings/appearance` GET | miembro | sesión con perfil | Sin asignar 403 |
| `settings/branding/**` PUT/DELETE/GET | `owner` en mutación | `marca.configurar` | Admin 403 |
| `settings/{channels,instagram,messenger,tiktok}` | mutación `owner` | `canales.configurar` | Admin 403; GET sin secretos |
| `settings/{ai,whatsapp,capi,zoom,google}/**` | **miembro** (embedded: configura) | `integraciones.configurar` | Vendedor no lee ni escribe credenciales |
| `settings/webhook/**` | **miembro** (recuperar, eventos: configura) | `integraciones.configurar` | Vendedor no recibe el verify token (H3) |
| `settings/api-keys/**`, `settings/oauth-apps/**` | configura | `integraciones.configurar` | La llave nueva no supera a quien la crea |
| `settings/team` GET · POST | miembro · `owner` | `equipo.ver` · `equipo.alta` | Admin solo crea Vendedor o Bodega; con la excepción retirada, 403 |
| Rutas nuevas de perfiles, excepciones y auditoría | — | `equipo.perfiles`, `auditoria.ver` | Admin 403; auto-cambio rechazado |

## 5. API v1, MCP, OAuth y eventos

| Superficie | Alcance hoy | Permiso de persona (además del alcance) | Negativa específica |
|---|---|---|---|
| `v1/me` | `read` | sesión con perfil; devuelve capacidades efectivas | Sin asignar 403 |
| `v1/conversations/**` | `read` · `send` · `operate` | `conversaciones.ver` · `.responder` | Llave `send` de Bodega 403 |
| `v1/contacts/**` | `read` · `operate` | `contactos.ver` · `.editar` | — |
| `v1/leads/[id]`, `v1/bookings` | `operate` / `read` | `ventas.operar` | — |
| `v1/pipeline/stages/**` | `read` · `configure` | `ventas.operar` · `negocio.configurar` | — |
| `v1/quick-replies/**` | `configure` | `respuestas.gestionar` | — |
| `v1/agent/**`, `v1/knowledge/**`, `v1/brain` | `configure` | `agente.configurar` | — |
| `v1/calendar/**` | `configure` | `negocio.configurar` | — |
| `v1/ai` | `configure` | `integraciones.configurar` | — |
| `v1/**` (137) | canal de la credencial: `api`, `mcp` o heredada | igual | OAuth por REST 403 `wrong_channel` |
| Credencial solo comercial (137) | sin `read` | el de cada lectura | Bodega: catálogo y existencias; `v1/me` sin `permissions`; contactos 403 |
| `v1/products`, `v1/categories`, `v1/families` (137) | `catalog_read` | `inventario.ver` | Llave `read` 403 |
| `v1/stock` · `v1/stock/movements` (137) | `stock_read` | `inventario.ver` · `.existencias` | Vendedor no lee movimientos |
| `v1/orders/**` (137) | `orders_read` | `pedidos.ver` | Bodega 403 |
| `v1/promotions` (137) | `promos_read` | `promociones.aplicar` | — |
| `v1/mcp` `tools/list` · `tools/call` | por alcance | el de la ruta v1 a la que llama | Herramienta listada antes de revocar falla al llamar; lista nueva la omite |
| `oauth/authorize`, página `/oauth/authorize` | sesión; recorta por rol | alcances ⊆ permisos vigentes | Sin asignar no concede |
| `oauth/token` (canje y refresco) | recorta por rol | igual | Refresco tras retirar permiso no lo conserva |
| `oauth/register`, `oauth/revoke`, `v1/openapi.json` | públicos | sin cambio | — |
| SSE `message.*`, `conversation.*`, `note.*`, `reaction.updated` | miembro | `conversaciones.ver` | Bodega no los recibe; revocado: conexión cerrada |
| SSE `booking.updated` · `lab.run` | miembro | `ventas.operar` · `agente.configurar` | — |

Traducción de alcances: `read`, `operate`, `send` y `configure` son techos, nunca concesiones. `configure` deja de significar «eres owner o admin»: habilita solo los permisos de configuración que la persona tenga.

## 6. Better Auth, páginas y rutas sin persona

| Superficie | Transición | Negativa |
|---|---|---|
| `/api/auth/sign-up/email` | Sigue cerrado tras la primera organización; una cuenta sin membresía (p. ej. `ALLOW_SIGNUP=true`) queda sin acceso | No obtiene organización ni datos |
| Registro inicial (`onUserCreated`) | Crea `owner` con perfil Propietario, en la misma transacción con lock | Dos registros simultáneos: un solo propietario |
| `/api/auth/sign-in`, `sign-out`, `get-session` | Sin cambio | — |
| `/api/auth/organization/{create,update,delete,leave}` | Cerradas | 403/404; no se borra ni crea organización |
| `…/{update-member-role,remove-member,invite-member,accept-invitation,cancel-invitation,reject-invitation}` | Cerradas | Admin no cambia roles ni invita |
| `…/{set-active,create-role,update-role,delete-role,*-team*}` y lecturas `list*`/`get*` | Cerradas (D-9, hecho en la rama) | No enumera miembros |
| Páginas `(app)`: `inbox`, `pipeline`, `contacts`, `inventory`, `orders`, `results`, `agent`, `lab`, `bookings`, `onboarding`, `settings/**`, menú | Guarda de servidor con el mismo evaluador y permiso de su API | URL directa sin permiso: redirección o 404, sin datos en el HTML |
| `/api/bot/**` | Identidad de servicio, contrato intacto | `BOT_API_KEY` no abre rutas de sesión ni v1; una llave `vk_` no abre bot |
| `webhooks/**`, `health`, `branding/{favicon,app-icon}`, `bot/openapi.json` | Sin cambio | Sin datos nuevos |
| `dev/**` | Sin cambio: 404 en producción | — |
| Scripts del operador (`seed`, `reset-password`, migración) | Acceso al servidor, fuera de la autorización de la app | — |

Antes de dar por cerrada la cobertura, una prueba automatizada debe enumerar `src/app/api/**/route.ts` y fallar si alguna exportación no declara su permiso o su exención.


## 117 — Limitaciones de autorización de precio y filtro

- `GET /api/inventory?perdida=true` exige `inventario.costos`; sin permiso responde 403 y la UI no ofrece el filtro. El filtro se resuelve en SQL por catálogo completo, no sobre la página cargada.
- `priceAuthorization` solo se expone con `pedidos.autorizar_bajo_costo`; sin `inventario.costos` es estado neutro (`requerida`, `vigente`, `referencia`) sin importes ni motivo. La acción «Autorizar precio» puede mostrarse sin ver costos, sin lenguaje financiero.
- Autorizar precio no aprueba descuentos adicionales: un descuento que aumente la pérdida exige autorización puntual del pedido.
- Pendiente de revisión/E2E: API v1/MCP/bot no exponen estas rutas ni amplían permisos.

## Dependencias (#14)

Sin el requisito, el permiso se deniega aunque el perfil o una excepción lo den. Se sigue la cadena.

| Permiso | Requiere |
|---|---|
| `conversaciones.responder`, `conversaciones.eliminar`, `respuestas.gestionar` | `conversaciones.ver` |
| `contactos.editar`, `contactos.importar`, `contactos.exportar` | `contactos.ver` |
| `pedidos.operar`, `promociones.aplicar`, `abonos.registrar`, `abonos.anular`, `pedidos.autorizar_bajo_costo` | `pedidos.ver` |
| `promociones.gestionar` | `promociones.aplicar` |
| `inventario.existencias`, `.precios`, `.costos`, `.catalogo` | `inventario.ver` |
| `equipo.alta` | `equipo.ver` |

`envios.operar` no depende de `pedidos.ver` (Bodega). Las exportaciones CSV de inventario exigen `datos.exportar` **e** `inventario.ver`. `pedidos.autorizar_bajo_costo` también gobierna «Autorizar precio» en Inventario, así que sin «Ver pedidos» no se autoriza.

**Compatibilidad:** un perfil personalizado sin «ver» pierde lo dependiente; se corrige en Ajustes → Equipo → Perfiles.

## Campañas (simulación, spec 100)

No es un permiso del catálogo (así ni un perfil propio ni una excepción pueden darlo): `puedeVerCampanas` deja pasar solo al propietario y al perfil predefinido Admin; sin política aplicada, a los roles `owner`/`admin`. Vale para la página, el menú y la pestaña «Menú» de Equipo. No tiene API ni acciones de servidor.
