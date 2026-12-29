# Instalación de cero en Coolify sobre ARM64

Lista de comprobación para un servidor nuevo (imagen 3.0.0 o posterior, la
primera con `linux/arm64`). Los pasos generales están en
[`INSTALL-IA.md`](../INSTALL-IA.md); la lista de variables, en
[`.env.example`](../.env.example). Si usas docker compose en vez de Coolify:
[`despliegue-compose.md`](despliegue-compose.md).

## Antes

- [ ] El dominio apunta (registro A) a la IP del servidor.
- [ ] La etiqueta que vas a instalar ya está publicada, trae `linux/arm64` y se
      puede descargar **desde el servidor, con acceso** (la imagen es privada; ver
      [Acceso a la imagen privada](#acceso-a-la-imagen-privada)). Compruébalo
      desde el servidor con esa sesión: `docker manifest inspect ghcr.io/ccvantech/ferrychat:3.0.0`.
      Si responde `unauthorized`, falta el acceso o el login. Si dice que la
      etiqueta no existe, aún no está publicada. Sin acceso, construye desde el
      código (misma sección).
- [ ] Sabes dónde vas a guardar las copias, **fuera de este servidor**.

## Acceso a la imagen privada

El código de FerryChat es público; la imagen `ghcr.io/ccvantech/ferrychat` **no**.
Para descargarla hace falta una cuenta de GitHub con acceso al paquete, que
concede quien lo administra. Sin acceso, el registro responde `unauthorized` y
ni Docker ni Coolify pueden descargarla.

- **Token:** un token de GitHub **clásico** con solo el permiso `read:packages`.
  GitHub Packages no admite tokens de grano fino para el registro de contenedores.
- **Servidor con Docker o docker compose:** guarda el token en una variable y
  pásalo por la entrada estándar, no en la línea de comandos:

  ```sh
  echo "$GHCR_TOKEN" | docker login ghcr.io -u <usuario-de-github> --password-stdin
  ```

  Docker guarda el acceso en `~/.docker/config.json` del usuario que ejecuta el
  comando.
- **Coolify:** en **Registries** (barra lateral) o en **Servers → [servidor] →
  Registries**, elige **Log in**, selecciona el servidor y usa el mismo usuario
  y token. Comprueba que el login aparece antes de desplegar. Con varios
  servidores, repítelo en cada uno. Coolify no guarda el token en su base de datos.
- **Sin acceso:** construye la imagen desde el código, sin descargarla. Antes
  prepara el `.env` como en [despliegue con compose](despliegue-compose.md):

  ```sh
  git clone https://github.com/CcVanTech/ferrychat.git ferrychat && cd ferrychat
  docker compose up -d --build
  ```

  En Coolify, la variante «construir desde el repositorio» está en
  [`INSTALL-IA.md`](../INSTALL-IA.md#ruta-a--coolify-con-el-mcp-de-coolify). Si
  `docker compose up -d` falla al descargar, usa `--build` o revisa el login: esta
  no cuentes con que Compose construya por su cuenta en ese caso.

## Base de datos y aplicación

- [ ] PostgreSQL 16 **propio** de FerryChat, sin compartirlo con otra app y sin
      puerto público.
- [ ] Aplicación de tipo imagen Docker:
      `ghcr.io/ccvantech/ferrychat` (privada: login en Registries, ver arriba),
      etiqueta fija (`3.0.0`, no `latest`), puerto `3000`.
- [ ] Almacenamiento persistente montado en **`/data`** (adjuntos, logo e
      icono). No definas `MEDIA_DIR`.
- [ ] Sin comando previo al despliegue: las migraciones corren al arrancar.
- [ ] Plazo de parada del contenedor: 30 segundos o más, para no cortar un envío
      a medias.

## Variables obligatorias (en ejecución, no en el build)

| Variable | Valor |
|---|---|
| `APP_BASE_URL` | `https://` + tu dominio |
| `DATABASE_URL` | la de la base propia, por la red interna |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
| `ENCRYPTION_KEY` | `openssl rand -base64 32` (32 bytes) |
| `META_WEBHOOK_VERIFY_TOKEN` | `openssl rand -hex 32` |

Guarda `ENCRYPTION_KEY` también fuera del servidor: sin ella, los tokens
cifrados de una copia de la base no se pueden leer. Si la cambias o la pierdes,
la app arranca y `/api/health` sigue en `ok`, pero trae
`"secretsReadable":false`: se reciben mensajes, no se pueden enviar, y Ajustes →
WhatsApp lo avisa. Vuelve a poner la clave original (o pega un token nuevo).

## Variables recomendadas y opcionales

| Variable | Para qué sirve | Decisión |
|---|---|---|
| `CODIGO_INSTALACION` | El primer registro (propietario) pide este código | **Recomendada** (`openssl rand -hex 12`); después no se usa |
| `META_APP_SECRET` | Verifica la firma de cada aviso de WhatsApp | **Necesaria antes de conectar la línea real** si la app de Meta es del negocio; si la app es de un proveedor y no tienes su secreto, queda sin definir |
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
      `"commitVerified":true`, `"mediaWritable":true` y `"secretsReadable":true`.
- [ ] `features` muestra `agenda`, `channels`, `atribucion` y `media` como los
      configuraste. `PEDIDOS` no aparece ahí: compruébalo viendo Inventario y
      Pedidos en el menú.

## Elegir el disco de los archivos

Esto mueve **solo** la carpeta de archivos del CRM (`/data`: adjuntos, logo e
icono). No cambia PostgreSQL ni mueve un bucket. Si no configuras nada, Compose
conserva su volumen `ferrychat_data`.

1. **Comprueba el disco en el servidor.** Cambia `/mnt/disco` por donde montaste
   el tuyo. El primer comando debe mostrar el disco que esperas; **si no muestra
   nada o muestra otro disco, para**. No crees la carpeta antes de montar el disco.
   La imagen oficial usa el usuario `ferrychat` (`100:101`):

   ```sh
   findmnt --mountpoint /mnt/disco
   sudo install -d -m 0755 -o 100 -g 101 /mnt/disco/ferrychat/data
   ```

2. **Si ya hay archivos, cópialos antes del cambio.** Guarda la configuración
   anterior y anota el montaje `Source` de `/data` en `docker inspect` (sección
   `Mounts`). Pausa los despliegues automáticos. En el servidor pon en `APP` el
   nombre del contenedor actual (`docker ps`), detenlo **sin borrarlo** y copia
   todo `/data`, incluidas las carpetas ocultas. Usa una carpeta de destino
   vacía y conserva la copia y el volumen anterior hasta comprobar el cambio:

   ```sh
   docker stop "$APP"
   (umask 077; docker cp -a "$APP:/data/." - > ferrychat-data.tar)
   sudo tar --numeric-owner -xpf ferrychat-data.tar -C /mnt/disco/ferrychat/data
   ```

   Si algún comando falla, no sigas: vuelve a arrancar la app con el montaje
   anterior. **Cambiar la variable no copia nada**. No uses `down -v` ni borres
   el volumen anterior.

3. **Indica la ruta.** En **Docker Compose**, añade
   `FERRYCHAT_DATA_DIR=/mnt/disco/ferrychat/data` al `.env` junto al Compose.
   En **Coolify con un Compose que contiene esta línea**, añade la misma
   variable en **Environment Variables** del recurso. En Coolify
   4.7.13, si ya existe una entrada de almacenamiento para el volumen, puede
   conservarla e ignorar la nueva ruta, indicándolo en el log. No borres el
   almacenamiento: cambia en el Compose **solo** el montaje de `app` a `/data`
   por el montaje largo de abajo.
   Si creaste el recurso Coolify **desde la imagen, sin Compose**, la variable
   no cambia el montaje: en **Persistent Storage** usa una carpeta del servidor
   como origen para `/data`, en lugar del montaje anterior.

   **Si el disco no está montado**, el montaje corto puede crear una carpeta
   vacía en el disco del sistema y FerryChat arrancar sin los archivos. Comprueba
   `findmnt --mountpoint /mnt/disco` antes de cada despliegue manual. Para que
   Docker se niegue a arrancar si falta la carpeta, usa este montaje largo. En
   Coolify edita el Compose del recurso; con Docker Compose puedes guardar el
   bloque como `docker-compose.override.yml` junto al archivo principal. Cambia
   la ruta de ejemplo después de `:-` por la tuya; se usa si la variable está
   vacía:

   ```yaml
   services:
     app:
       volumes:
         - type: bind
           source: ${FERRYCHAT_DATA_DIR:-/mnt/disco/ferrychat/data}
           target: /data
           bind:
             create_host_path: false
   ```

   Esta protección funciona si la carpeta solo existe **en el disco montado**.
   Si el disco ya faltó alguna vez, puede haber archivos en una carpeta del
   sistema con el mismo nombre: revísala antes de confiar en esta protección.
   Con el disco confirmado, redespliega en Coolify o ejecuta
   `docker compose up -d --no-deps app` si la base ya está corriendo
   (`docker compose up -d` en una instalación nueva).

4. **Comprueba dónde escribe.** En `/api/health`, busca `ok: true` y
   `mediaWritable: true`. No prueban en qué disco está: pon en `APP` el nombre
   del contenedor nuevo y ejecuta esto en el servidor. El segundo comando debe
   mostrar tu disco; si no lo muestra, revisa el montaje antes de reanudar el uso.

   ```sh
   docker exec "$APP" su-exec ferrychat touch /data/media/.prueba-de-disco
   sudo test -f /mnt/disco/ferrychat/data/media/.prueba-de-disco &&
     sudo findmnt --target /mnt/disco/ferrychat/data/media/.prueba-de-disco
   docker exec "$APP" su-exec ferrychat rm /data/media/.prueba-de-disco
   ```

5. **Para volver atrás**, detén la app y guarda otra copia de `/data` si hay
   archivos nuevos. Quita la variable (y el montaje largo, si lo añadiste) o
   restaura el montaje anterior en Coolify. Si hubo archivos nuevos, recupera
   esa última copia en la carpeta anterior con `tar` o en el volumen anterior
   con el comando de adjuntos de [Copias y restauración](#copias-y-restauración).
   No restaures PostgreSQL. Recrea la app y vuelve a comprobar `/api/health` y
   un adjunto conocido.

## Primer registro

- [ ] Si definiste `CODIGO_INSTALACION`, la pantalla lo pide. Sin él, cualquiera
      que llegue antes queda como propietario.
- [ ] Regístrate **en cuanto responda**: el primero en hacerlo queda como
      propietario del negocio.
- [ ] Desde una ventana privada, intenta registrar otra cuenta: debe decir que
      el registro está cerrado.
- [ ] Las demás cuentas se crean en Ajustes → Equipo, con su perfil.

En una instalación nueva la política de permisos queda aplicada desde ese
primer registro (`src/server/auth/on-signup.ts`): no hay que migrar nada.

## Sin app de Meta todavía

**Se puede usar:** registro y equipo, contactos, pipeline, inventario, pedidos,
cobros, envíos, resultados, Actividad y los ajustes. Deja sin definir
`META_APP_ID`, `META_EMBEDDED_CONFIG_ID` y `META_APP_SECRET`;
`META_WEBHOOK_VERIFY_TOKEN` sí es obligatoria.

**No se puede:** recibir ni enviar WhatsApp, usar plantillas ni probar la
conexión. La Bandeja queda vacía; no cargues datos de demostración en la
instalación real.

**El día que esté:**

1. Define `META_APP_SECRET` (y, para «Conectar con Meta», `META_APP_ID` y
   `META_EMBEDDED_CONFIG_ID`) y redespliega.
2. Haz copia de la base y los adjuntos.
3. Sigue «Conectar WhatsApp», abajo.
4. Envía y recibe un mensaje de prueba antes de publicar el número.

## Conectar WhatsApp

- [ ] Antes: `META_APP_SECRET` definida (con tu propia app). Sin ella, Ajustes →
      WhatsApp avisa de que la firma no se verifica.
- [ ] Ajustes → WhatsApp: WABA ID, Phone Number ID y token; «Probar conexión» y
      guardar (README, «Conexión del número de WhatsApp»).
- [ ] Envía un mensaje desde un teléfono y respóndelo desde la Bandeja.

## Ajustes del primer día

- [ ] Ajustes → **Zona horaria** (p. ej. `America/Guayaquil`): se toma la del
      navegador al registrarte; confírmala.
- [ ] Ajustes → Marca: moneda (por defecto, USD).
- [ ] Inventario: el IVA es por artículo y por defecto no se calcula; en Ecuador
      pon 15 % donde corresponda.

## Contraseña olvidada

- **Cualquier persona que la conozca:** Ajustes → Mi cuenta → Contraseña.
- **Otra persona del equipo:** el Propietario la restablece en Ajustes → Equipo.
  Le da una temporal, que se muestra una vez; al entrar, la persona debe crear la suya.
- **El Propietario:** en la terminal del contenedor de la aplicación (ya trae
  `DATABASE_URL`):

```sh
read -rs NEW_PASSWORD && export NEW_PASSWORD   # escribe la nueva y Enter
node restablecer-contrasena.mjs correo@del-propietario
unset NEW_PASSWORD
```

Cambia la contraseña y cierra las sesiones de esa cuenta.

## Copias y restauración

- [ ] Copia **diaria** de Postgres (`pg_dump`) enviada fuera del servidor.
- [ ] Copia **diaria** de los adjuntos (`/data` o el bucket) fuera del servidor.
En el servidor, sustituye `<db>` y `<app>` por los nombres de `docker ps`:

```sh
docker exec <db> pg_dump -U postgres -Fc ferrychat > ferrychat-$(date +%F).dump
docker exec <app> tar -C /data -czf - . > data-$(date +%F).tar.gz
```

Restaurar, **en otra instancia** con la app detenida y la base vacía:

```sh
docker exec -i <db-nueva> pg_restore -U postgres -d ferrychat --no-owner --exit-on-error < ferrychat-AAAA-MM-DD.dump
docker run --rm -i -v <volumen-data-nuevo>:/data alpine tar -C /data -xzf - < data-AAAA-MM-DD.tar.gz
```

Si la base se creó con otro usuario o nombre, cámbialos en los comandos. Con
docker compose, los contenedores son `<proyecto>-postgres-1` y
`<proyecto>-app-1`, y el volumen `<proyecto>_ferrychat_data`. En la instancia
nueva no arranques la app antes de restaurar.

- [ ] **Prueba de restauración** antes de usarlo con clientes: restaura en una
      base vacía y en otra instancia aislada, con la misma `ENCRYPTION_KEY`;
      entra, abre una conversación con adjunto y revisa un pedido. Esa instancia
      no debe tener el dominio ni el webhook de producción.
      La copia conserva un token de WhatsApp válido: no respondas desde ella a
      clientes reales.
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
