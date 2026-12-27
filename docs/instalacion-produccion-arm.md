# Instalación de cero en Coolify sobre ARM64

Lista de comprobación para un servidor nuevo (imagen 3.0.0 o posterior, la
primera con `linux/arm64`). Los pasos generales están en
[`INSTALL-IA.md`](../INSTALL-IA.md); la lista de variables, en
[`.env.example`](../.env.example).

## Antes

- [ ] El dominio apunta (registro A) a la IP del servidor.
- [ ] La etiqueta que vas a instalar ya está publicada y trae `linux/arm64`.
- [ ] Sabes dónde vas a guardar las copias, **fuera de este servidor**.

## Base de datos y aplicación

- [ ] PostgreSQL 16 **propio** de FerryChat, sin compartirlo con otra app y sin
      puerto público.
- [ ] Aplicación de tipo imagen Docker:
      `ghcr.io/ccvantech/ferrychat`, etiqueta fija (`3.0.0`, no `latest`),
      puerto `3000`.
- [ ] Almacenamiento persistente montado en **`/data`** (adjuntos, logo e
      icono). No definas `MEDIA_DIR`.
- [ ] Sin comando previo al despliegue: las migraciones corren al arrancar.

## Variables obligatorias (en ejecución, no en el build)

| Variable | Valor |
|---|---|
| `APP_BASE_URL` | `https://` + tu dominio |
| `DATABASE_URL` | la de la base propia, por la red interna |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
| `ENCRYPTION_KEY` | `openssl rand -base64 32` (32 bytes) |
| `META_WEBHOOK_VERIFY_TOKEN` | `openssl rand -hex 32` |

Guarda `ENCRYPTION_KEY` también fuera del servidor: sin ella, los tokens
cifrados de una copia de la base no se pueden leer.

## Variables recomendadas y opcionales

| Variable | Para qué sirve | Decisión |
|---|---|---|
| `META_APP_SECRET` | Verifica la firma de cada aviso de WhatsApp | Recomendada si el negocio usa su propia app de Meta |
| `PEDIDOS=on` | Inventario, pedidos, cobros, envíos y promociones | Del dueño |
| `AGENDA=on` | Citas | Del dueño |
| `CHANNELS` | Instagram, Messenger o TikTok además de WhatsApp | Del dueño |
| `ATRIBUCION=on` | Informar a Meta el resultado de los anuncios | Del dueño |
| `API_V1=on` | API, llaves y MCP para apps externas | Del dueño |
| `AGENTE_IA=on` | Permite habilitar el agente de IA (ver abajo) | Del dueño |
| `BOT_API_KEY`, `BRAIN_DISPATCH_URL`, `BRAIN_HEALTH_URL` | Conectar el cerebro que contesta | Solo con agente |
| `MEDIA_STORE=bucket` y `MEDIA_BUCKET_*` | Guardar adjuntos en un bucket propio | Del dueño |

`ALLOW_SIGNUP` se deja **sin definir**: con `true`, el registro queda abierto.
`WA_MOCK_ENABLED` es solo de desarrollo.

**Agente de IA:** además de `AGENTE_IA=on`, el operador lo habilita **dentro del
contenedor** (su terminal), después del primer registro:

```bash
node agente-ia.mjs estado
node agente-ia.mjs habilitar   # revocar lo retira
```

Después el propietario lo activa en Ajustes. FerryChat no trae el agente que
contesta: la imagen pública `ghcr.io/kevinrivm/nea-agent:2.0.2` solo trae
`linux/amd64` (comprobado con `docker manifest inspect`). En ARM64 hay que
construir Nea para arm64 o conectar otro cerebro.

## Desplegar y comprobar

- [ ] Dominio configurado en la aplicación con HTTPS y certificado válido.
- [ ] `https://<dominio>/api/health` responde `"ok":true`, `"version":"3.0.0"`,
      `"commitVerified":true` y `"mediaWritable":true`.
- [ ] `features` muestra `agenda`, `channels`, `atribucion` y `media` como los
      configuraste. `PEDIDOS` no aparece ahí: compruébalo viendo Inventario y
      Pedidos en el menú.

## Primer registro

- [ ] Regístrate **en cuanto responda**: el primero en hacerlo queda como
      propietario del negocio.
- [ ] Desde una ventana privada, intenta registrar otra cuenta: debe decir que
      el registro está cerrado.
- [ ] Las demás cuentas se crean en Ajustes → Equipo, con su perfil.

En una instalación nueva la política de permisos queda aplicada desde ese
primer registro (`src/server/auth/on-signup.ts`): no hay que migrar nada.

## Conectar WhatsApp

- [ ] Ajustes → WhatsApp: WABA ID, Phone Number ID y token; «Probar conexión» y
      guardar (README, «Conexión del número de WhatsApp»).
- [ ] Envía un mensaje desde un teléfono y respóndelo desde la Bandeja.

## Copias y restauración

- [ ] Copia **diaria** de Postgres (`pg_dump`) enviada fuera del servidor.
- [ ] Copia **diaria** de los adjuntos (`/data` o el bucket) fuera del servidor.
- [ ] **Prueba de restauración** antes de usarlo con clientes: restaura en una
      base vacía y en otra instancia aislada, con la misma `ENCRYPTION_KEY`;
      entra, abre una conversación con adjunto y revisa un pedido. Esa instancia
      no debe tener el dominio ni el webhook de producción.
- [ ] Repite la prueba de vez en cuando y anota la fecha.

## Logs

En Coolify, la pestaña de logs del servicio. Cómo filtrar, buscar por referencia y rotar: [registro técnico](agents/registro.md).

Esta guía no usa compose, así que la rotación del repo no se aplica: en la aplicación y en la base, configura en Coolify (o en Docker) `json-file` con `max-size=10m` y `max-file=5`. Surte efecto al recrear los contenedores y no borra datos de la base.

```yaml
logging:
  driver: json-file
  options:
    max-size: "10m"
    max-file: "5"
```

Coolify usa su propio proxy y su propia base, así que los ajustes del `Caddyfile` y del compose del repo no llegan. Para que Postgres no anote datos de clientes, añade a la configuración de la base en Coolify `log_min_messages = log` y `log_min_error_statement = panic` y reiníciala (qué se pierde: [registro técnico](agents/registro.md)). Si activas logs de acceso en el proxy, ten en cuenta que la URI de los webhooks lleva su token.

## Volver atrás

- [ ] Antes de cada actualización: copia de la base y de los adjuntos, y anota
      la etiqueta en uso.
- **El esquema no retrocede.** Cambiar la etiqueta a una versión anterior no
  deshace migraciones. Prefiere corregir hacia delante; restaura la copia solo
  si hay daño de datos, sabiendo que se pierde lo ocurrido desde entonces.
- En ARM64 no hay una imagen publicada anterior a 3.0.0 a la que volver.
