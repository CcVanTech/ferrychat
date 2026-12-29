# Registro técnico (logs del servidor)

Qué falló, dónde y con qué referencia, sin datos sensibles. Decisión: [ADR 0010](../adr/0010-registro-tecnico-propio.md).

## Leer y filtrar

Todo sale por la salida del contenedor. Una línea por evento:

```
[área] mensaje nivel=info|aviso|error clave=valor … error=… codigo=… en=archivo:línea ref=…
```

Ejemplos ficticios:

```
[boot] despacho al cerebro activo → nea:8000 nivel=info
[webhooks] el evento falló; se reintenta nivel=aviso evento=evt_demo1 intento=2 hora=2030-01-01T10:00:00.000Z error=PostgresError codigo=ECONNREFUSED en=worker.ts:118 ref=00000000-0000-4000-8000-000000000001
[api] error no controlado nivel=error error=DrizzleQueryError codigo=23505 restriccion=ejemplo_uq en=route.ts:42 ref=00000000-0000-4000-8000-000000000002
```

```bash
docker compose logs -t --since 24h app                      # con fecha y hora
docker compose logs app | grep 'nivel=error'                # solo errores
docker compose logs app | grep '^.*\[webhooks\]'            # un área
docker compose logs app | grep 'ref=00000000-0000-4000'     # una referencia
docker compose logs app | grep 'conversacion=conv_demo1'    # un id interno
```

En producción `en=` señala un archivo compilado (`3177.js:2`): orienta, pero manda el área, el código y la ruta. Un error no capturado sale en dos líneas: `[next]` (con método y ruta) y `[servidor]`.

Algunos errores de Next y Node llegan sin código ni archivo. Si su mensaje es uno de los fijos del catálogo (`CONOCIDOS` en `log-seguro.ts`) salen con `motivo=`, y los que son cosa del cliente bajan de nivel:

| `motivo=` | Nivel | Qué pasó |
|---|---|---|
| `accion_de_servidor_inexistente` | aviso | Un POST pidió una Server Action que esta versión no tiene (404): un escáner o una pestaña de otra versión |
| `cliente_corto_la_peticion` | info | Se fue antes de terminar de enviar |
| `cliente_corto_la_respuesta` | info | Se fue antes de recibir la página |
| `cabecera_de_router_invalida` | aviso | Cabecera interna del router de Next ilegible |

Los demás llevan `next=` (código de error de Next) o `digest=` si los traen.

`ref` es la referencia de un error; en los 500 de la API es la misma que la cabecera `X-Request-Id` de la respuesta.

## Identificadores externos

El `wa_message_id` lleva dentro (en base64) el teléfono del cliente: en el log va `mensajeExterno=` con los 12 primeros caracteres de su SHA-256 (se calcula con `huella()` de `src/server/registro/huella.ts`; un id sin huella sale como `?`). Si la huella son solo cifras se escribe `h:123…`: busca sin el `h:`. Para hallar el mensaje:

```sql
select id, conversation_id, created_at from message
where left(encode(sha256(convert_to(wa_message_id, 'UTF8')), 'hex'), 12) = '<mensajeExterno>';
```

`cuenta=` y `anuncio=` son ids de la cuenta o del anuncio **del negocio**, no de un contacto.

## Qué no se registra

Contraseñas, cookies, llaves, tokens, texto de mensajes, nombres, direcciones, cédula, cuerpos de petición o respuesta, parámetros SQL, `cause` ni mensajes crudos de errores o proveedores. De un proveedor quedan el estado HTTP (`http=`), su código (`codigoProveedor=`) y el tipo. El detalle que la app guarda en la base (p. ej. el error de un evento de webhook) no cambia.

## Escribir un registro

`import { log } from "@/lib/log-seguro"`; `log.info|aviso|error(area, "mensaje fijo", { clave: valor }, err)`. Lo variable entra solo por `datos` (lista cerrada en el módulo; `{clave}` lo coloca dentro del texto). `console.*` está prohibido: `tests/unit/consistencia-registro.test.ts`. Teléfono, correo y secretos tienen las claves `telefono`, `correo` y `secreto`, que enmascaran.

`protegerConsola()` (arranque del servidor) convierte en categoría cualquier objeto de error que impriman Next o una librería. No revisa textos sueltos.

Fuera del módulo: `scripts/` (migraciones, seed, CLI, doctor) escribe directo a la terminal. `migrate.mjs` no imprime el error entero: da código, tabla, columna, restricción, una pista y, si la falla es de un archivo de migración, el archivo y la sentencia con las cadenas como `'?'`.

La excepción al «sin mensajes» son los errores de configuración propios (`ErrorDeConfiguracion`): salen con `mensaje="…"`, p. ej. qué variable falta.

## Lo que no controla la app

- `next dev` anota cada petición con su URL, incluido el token que va en la ruta de los webhooks y el `hub.verify_token`. En producción (`node server.js`) Next no anota peticiones.
- El `Caddyfile` del repo oculta en sus registros el token de `/api/webhooks/*` y toda query (`[oculto]`); el método, la ruta, el estado y la causa se siguen viendo, y lo reenviado a la app no cambia. Con otro proxy (Traefik en Coolify, Nginx) esto no se aplica.
- El Postgres de `docker-compose.yml` arranca con `log_min_messages=log` y `log_min_error_statement=panic`: no anota valores de consultas fallidas. **Se pierden** en su log todos los `ERROR` y `WARNING` (consultas fallidas, duplicados, deadlocks, errores de autovacuum o de escritura en disco que no lleguen a `PANIC`). Se conservan arranque, checkpoints, `FATAL` (clave incorrecta, base inexistente) y `PANIC`. Para depurar un fallo de consulta, parte del código y la restricción que da el log de la app, o quita el `command:` temporalmente (volverán a salir valores).
- Ambos ajustes se aplican al recrear los contenedores (`docker compose up -d`), sin tocar datos. Si el de Caddy no se recreara: `docker compose restart caddy`.
- `docker-compose.dev.yml` no cambia Postgres: en desarrollo, con datos ficticios, los errores ayudan.
- Nea y MinIO tienen sus propios logs.
- Revisa los logs antes de enviarlos a terceros.

## Rotación (Docker)

`docker-compose.yml` y `docker-compose.dev.yml` limitan cada servicio a `json-file` con `max-size: "10m"` y `max-file: "5"` (unos 50 MB por contenedor). Se aplica **al recrear los contenedores** (`docker compose up -d` tras actualizar); los datos de la base y los adjuntos viven en volúmenes y no se borran. El historial de logs del contenedor anterior sí se va con él: guárdalo antes si lo necesitas.

Fuera de compose (Coolify con la imagen suelta, `docker run`) el límite no llega solo: `--log-opt max-size=10m --log-opt max-file=5`, o lo equivalente en tu plataforma.
