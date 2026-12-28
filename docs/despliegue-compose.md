# Despliegue con docker compose

Referencia de `docker-compose.yml` (producción en un VPS) y
`docker-compose.dev.yml` (solo Postgres para desarrollar). Los pasos de
instalación están en [`INSTALL-IA.md`](../INSTALL-IA.md) («Ruta B»); para Coolify
en ARM64, en [`instalacion-produccion-arm.md`](instalacion-produccion-arm.md).
Qué hace cada variable: [`.env.example`](../.env.example).

```bash
pnpm init-env --domain tu.dominio   # o: cp .env.example .env y rellenar a mano
pnpm run doctor
docker compose up -d                # imagen privada: requiere login (ver abajo)
docker compose up -d --build        # construida desde el código
git pull && docker compose up -d    # actualizar
```

## Imagen y versión

`app` declara `image` y `build` sin `pull_policy`: Compose intenta primero
descargar la imagen y solo la construye si no la encuentra en el registro ni en
la máquina ([especificación](https://docs.docker.com/reference/compose-file/build/)).

- Lo que construyes queda con el mismo nombre de la imagen oficial. En un fork
  con cambios propios usa siempre `--build` (o cambia `image:`): sin él, Compose
  puede correr la imagen oficial en vez de tus cambios.
- Otra versión publicada: `FERRYCHAT_VERSION=X.Y.Z` en `.env`.
- La imagen de FerryChat trae `linux/amd64` y `linux/arm64` desde 3.0.0.
- La imagen es **privada**: descargarla requiere acceso al paquete y un
  `docker login ghcr.io` previo ([acceso a la imagen](instalacion-produccion-arm.md#acceso-a-la-imagen-privada)).
  Sin acceso, usa `docker compose up -d --build`.

> **Seguridad (oct-2026):** las imágenes publicadas hasta la 2.5.2 traen next
> 15.5.27, sharp 0.34.5 y Node 22.23.3, vulnerables a ejecución remota sin
> autenticación en el optimizador de imágenes (CVE-2026-96889 /
> GHSA-2464-fhr4-w9xw) y en el decodificador Brotli de Node (CVE-2026-111497).
> Usa la 2.5.3 o posterior.

## Servicios y perfiles

| Servicio | Perfil | Para qué |
|---|---|---|
| `app` | — | El CRM. Migra al arrancar; su healthcheck está en el `Dockerfile` |
| `postgres` | — | La base, sin puerto publicado |
| `caddy` | — | HTTPS en 80 y 443 |
| `nea` | `agente` | El agente que contesta. Solo `linux/amd64` |
| `minio`, `minio-bucket` | `bucket` | Bucket propio para adjuntos; el segundo lo crea y termina |

**Agente (`nea`).** Usa la misma base que el CRM, en su esquema `nea`, sin
dominio público. En `.env`:

```
COMPOSE_PROFILES=agente
BRAIN_DISPATCH_URL=http://nea:8000/vocero/dispatch
BRAIN_HEALTH_URL=http://nea:8000/health
```

El CRM le despacha cada ráfaga y Nea contesta por `/api/bot/*` con
`BOT_API_KEY`. No lleva llave de IA: piensa por el CRM con la de Ajustes → IA.
`OPENROUTER_MODEL` es solo su modelo de respaldo. Mientras pruebas,
`ALLOWED_WA_IDS` limita a quién contesta (vacía = a todos). Para otro cerebro,
cambia las dos `BRAIN_*`; vacías, ninguno. Más: [`migrar-a-2.0.md`](migrar-a-2.0.md).

**Bucket.** `docker compose --profile bucket up -d` con `MEDIA_STORE=bucket`,
`MEDIA_BUCKET_*` y `MEDIA_BUCKET_ENDPOINT=http://minio:9000`. Las llaves son
las de administrador del MinIO (la secreta, 8 caracteres o más); no publica
puertos. Para R2, S3 o Backblaze no hace falta el perfil. La imagen es
`coollabsio/minio` porque las oficiales dejaron Docker Hub, y trae `mc`.

## Parada

`app` tiene `stop_grace_period: 30s`: al parar o reiniciar el contenedor
(`docker compose stop`, `down`, `restart`), Docker espera hasta 30 s a que un
envío en curso termine antes de matarlo. El defecto de Docker es 10 s, que lo
cortaría a mitad.

## Volúmenes

| Volumen | Contiene | Si se pierde |
|---|---|---|
| `ferrychat_pg` | La base | Todo |
| `ferrychat_data` (`/data`) | Adjuntos, logo e icono | Archivos; respáldalo aunque uses bucket |
| `ferrychat_minio` | Objetos del bucket propio | Adjuntos |
| `ferrychat_caddy_data`, `ferrychat_caddy_config` | Certificados y configuración | Se vuelven a emitir (ojo con los límites de Let's Encrypt) |

`docker compose down -v` los borra.

## Variables y valor por defecto en el compose

Se leen de `.env`; no se usa `env_file`, así que una variable que no esté en el
`environment` del servicio no llega al contenedor.

| Variables | Por defecto |
|---|---|
| `APP_BASE_URL`, `BETTER_AUTH_SECRET`, `ENCRYPTION_KEY`, `META_WEBHOOK_VERIFY_TOKEN`, `POSTGRES_PASSWORD`, `DOMAIN` | ninguno: obligatorias |
| `DATABASE_URL` | la arma el compose con `POSTGRES_PASSWORD` |
| `FERRYCHAT_VERSION` / `NEA_VERSION` | `3.0.0` / `2.0.2` |
| `META_GRAPH_API_VERSION` | `v25.0` |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api` |
| `AGENT_COALESCE_MS` / `AGENT_COALESCE_LARGO_MS` | `6000` / `8000` |
| `MEDIA_BUCKET_REGION` / `MEDIA_BUCKET_NAME` (crea el bucket) | `us-east-1` / `ferrychat` |
| `CHANNELS`, `AGENDA`, `ATRIBUCION`, `PEDIDOS`, `API_V1`, `AGENTE_IA` | vacías: módulos apagados. `AGENTE_IA` vacía = ausente (conserva un agente ya encendido); `off` lo veta |
| Resto (`META_APP_*`, `OPENROUTER_*`, `ALLOW_SIGNUP`, `CODIGO_INSTALACION`, `AUTH_TRUSTED_ORIGINS`, `BOT_API_KEY`, `BRAIN_*`, `MEDIA_*`) | vacías |

`CODIGO_INSTALACION` es recomendada antes de publicar: sin ella, el primero que
se registre queda como propietario.

## HTTPS

Caddy emite y renueva el certificado para `DOMAIN` (con el registro A apuntando
al servidor y los puertos 80 y 443 abiertos). `APP_BASE_URL` debe ser
`https://` + ese dominio. Su `Caddyfile` oculta en los registros el token de los
webhooks y las consultas.

## Registros

- Docker no rota por defecto: cada servicio limita a 5 archivos de 10 MB. Se
  aplica al recrear los contenedores (`docker compose up -d`).
- Postgres arranca con `log_min_messages=log` y
  `log_min_error_statement=panic`: no anota los `ERROR` de consultas, cuyo texto,
  `DETAIL` y `STATEMENT` pueden traer datos de clientes. Se pierden también los
  `WARNING`; se conservan arranque, checkpoints, `FATAL` y `PANIC`. Detalle:
  [registro técnico](agents/registro.md).

## Desarrollo (`docker-compose.dev.yml`)

`docker compose -f docker-compose.dev.yml up -d` levanta solo Postgres en el
puerto 5432, con clave `postgres` salvo que definas `POSTGRES_PASSWORD`. Tiene
`name` propio (`ferrychat-dev`) para no chocar con el proyecto de producción. No
silencia los errores: con datos ficticios ayudan. **No lo uses en un servidor:**
publica la base.
