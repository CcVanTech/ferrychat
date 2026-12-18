# Qué falta para que FERRYCHAT envíe y reciba con un número real

Hoy funciona en su PC en **modo de prueba**: los mensajes son simulados y nada sale a WhatsApp. No se ha creado ninguna cuenta ni publicado nada.

| Paso | Qué es | Quién | Costo |
|---|---|---|---|
| 1. Cuenta de empresa en Meta | Portafolio de negocio en business.facebook.com. Verificar la empresa (RUC) sube los límites de envío. | El dueño | Gratis |
| 2. Número | El negocio ya tiene un número de WhatsApp Business (Ecuador). Ver «Qué hacer con el número del negocio». | El dueño decide | — |
| 3. App de Meta y WhatsApp | En developers.facebook.com: crear la app, agregar WhatsApp y registrar el número. | Carlos (con el dueño presente) | Gratis |
| 4. Medio de pago en Meta | Tarjeta para lo que se cobre por mensaje. | El dueño (él mismo la ingresa) | Ver abajo |
| 5. Hosting | Servidor siempre encendido, con dominio, HTTPS y base de datos (el repo está preparado para Coolify o Docker con Caddy). | Carlos | Aprox. 5–15 USD al mes más dominio (no verificado) |
| 6. Llave de acceso (token) | Token permanente de la app. Se pega solo en Ajustes › WhatsApp; no se envía por chat. | Carlos / el dueño | Gratis |
| 7. Webhook | La dirección que la app muestra en Ajustes se registra en Meta para recibir mensajes. Necesita el hosting del paso 5. | Carlos | Gratis |
| 8. Plantillas | Mensajes aprobados por Meta para escribir fuera de las 24 h (pedido en camino, recordatorio de cobro). | El dueño redacta, Carlos o la app las envían a revisión | Gratis crearlas; se cobra al enviar |
| 9. Prueba real | Escribir desde otro celular, responder, probar una plantilla. | Los dos | — |

## Qué hacer con el número del negocio
Doc oficial de Meta: [coexistencia](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users) · [números](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/phone-numbers)

### (a) Pasar el número solo a la API
- Meta no deja registrar un número que está en la app, **salvo que se borre antes esa cuenta de WhatsApp** (confirmado).
- En la práctica deja de usar la app en el teléfono y pierde chats y grupos ahí (la página de Meta leída no detalla qué se pierde ni si se puede volver: **no confirmado**). Antes, hacer copia de seguridad.

### (b) Coexistencia: app del teléfono + API
- Requisitos confirmados: app WhatsApp Business 2.24.17 o superior, y conectar mediante un **proveedor autorizado por Meta** (Solution Partner o Tech Provider) con su pantalla de registro. No confirmado que un negocio pueda hacerlo solo con su propia app.
- **Ecuador:** la página no menciona países ni Ecuador: **no confirmado**; se sabe al intentar conectar.
- Se conserva la app. Se pueden copiar los contactos y hasta 6 meses de chats (hay 24 h para aceptar la copia).
- Cambios: grupos no pasan al CRM; en chats individuales se desactivan o limitan mensajes temporales, «ver una vez», ubicación en vivo y listas de difusión; llamadas y catálogo/perfil no funcionan desde el CRM; los dispositivos vinculados se desvinculan y hay que vincularlos de nuevo (no Windows ni reloj).
- Límite de 20 mensajes por segundo (de sobra para una tienda). Lo enviado desde la app sigue gratis; lo enviado desde el CRM se cobra.
- Si el teléfono principal pasa 14 días sin usarse puede desconectarse.
- Se puede desconectar desde la app: Ajustes › Cuenta › Plataforma de negocios.

### Recomendación
1. **Primero el número de prueba de Meta** (se crea solo al empezar; no toca el número del negocio ni pide tarjeta para plantillas). La llave temporal vence pronto, y para recibir mensajes hace falta una dirección pública (hosting o túnel). El límite de destinatarios de prueba no está confirmado en la doc leída (suele decirse 5). [Guía de inicio](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started)
2. **Después, coexistencia (b)** con el número del negocio: no pierde la app. Carlos debe resolver antes quién es el proveedor (su CRM trae la opción «Modo agencia / Tech Provider»; ser Tech Provider requiere aprobación de Meta) o contratar uno (costo no verificado).
3. La vía (a) solo si ya no quiere usar la app en ese número.

## Costo de los mensajes (NO verificado en la página oficial de Meta)
Según páginas de terceros, para Ecuador (grupo «Resto de Latinoamérica»): marketing ≈ 0,074 USD y utilidad/autenticación ≈ 0,0113 USD por mensaje. También dicen que desde el 1 de octubre de 2026 cambió el cobro dentro de la ventana de 24 h (con 1.000 mensajes de servicio gratis al mes por número). Una fuente da cifras distintas. **Confirmar antes de vender** en la página de precios de Meta.

Fuentes: [calypso.so](https://www.calypso.so/whatsapp-api-pricing) · [formbeep.com](https://formbeep.com/whatsapp-api-pricing/) · [usewhapi.com](https://usewhapi.com/whatsapp-api-pricing/) · [omnifox.io](https://omnifox.io/en/whatsapp-pricing-calculator) (la que difiere)

## Antes de publicar (Carlos)
- El modo de prueba no funciona en producción (está bloqueado en el código). No copiar `arrancar-prueba.cmd` al servidor.
- Aplicar las migraciones nuevas (abonos, direcciones, origen, recordatorio).
- Usar claves nuevas en el servidor, no las de la PC.
