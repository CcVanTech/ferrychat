# 125 — Primera salida a producción

Correcciones de auditoría antes de la primera instalación real (solo WhatsApp).

## Comportamiento

1. **Primer propietario.** Con `CODIGO_INSTALACION` definida y sin organización,
   el registro (pantalla y `POST /api/auth/sign-up/email`, cabecera
   `x-codigo-instalacion`, codificada como URL) exige el código: 403
   `CODIGO_INSTALACION`. Cuenta para el límite de 10 intentos / 10 min. Sin la
   variable, igual que antes, con un aviso al arrancar.
2. **Envío sin duplicados.** `clientKey` (opcional, 8-100) en texto, adjunto y
   plantilla. Repetir una clave enviada devuelve el mismo `messageId`; repetir
   una en duda no llama a la plataforma. Sin respuesta, 5xx, 2xx sin id o fallo
   al guardar: 409 `send_unknown` (el mensaje queda `pending` con el aviso) o
   `send_unknown_unsaved` (no se pudo anotar). Un rechazo confirmado libera la
   clave. Sin `clientKey` (bot, API v1 de siempre) nada cambia.
3. **Acuses.** El estado solo avanza, y la condición va en el `UPDATE`. Un acuse
   sin mensaje reintenta el evento dos veces (30 s, 2 min) y se cierra.
4. **Firma.** Sin `META_APP_SECRET`: aviso al arrancar y en Ajustes → WhatsApp.
5. **Adjuntos.** `private, no-cache` con ETag (304 tras autorizar). Los cuerpos
   se cortan al pasar el tope mientras se leen.
6. **Errores de webhook.** Se guarda y enseña categoría, código, restricción y
   `ref=` (id del evento); nunca el mensaje del error.
7. **Migración 0056.** Tabla `send_request` e índices de actividad. El arranque
   toma un advisory lock de sesión: dos a la vez no migran a la par.

## Segunda tanda

8. **Zona del negocio.** Al crear la organización se toma la del navegador
   (cabecera `x-zona-horaria`) si es IANA válida. Ajustes → Zona horaria
   (`/api/settings/timezone`, `negocio.configurar`, con o sin agenda) la cambia y
   deja constancia en Actividad. Misma columna, sin migración. La zona se elige
   en un campo con autocompletado (país, ciudad, nombre IANA o desfase), cada
   opción muestra su desfase actual y debajo se ve la hora en esa zona.
9. **Reenvíos** con `clientKey`. Si la duda no quedó anotada, se ofrece «Enviar
   de todos modos» (clave nueva). Las claves se purgan a los 7 días.
10. **Exportar selección** sin permiso de precios: celda vacía.
11. **`pnpm seed` sin `--reset`** se niega si hay conocimiento o casos que no son
    de la demo.
12. **Migraciones:** solo se reintenta lo transitorio (red, base arrancando).
13. **Contraseña olvidada:** `node restablecer-contrasena.mjs <correo>` en el
    contenedor cambia la clave y cierra las sesiones.
14. **Compose:** Nea tras el perfil `agente`, `BRAIN_*` vacías; referencia en
    `docs/despliegue-compose.md`.

15. **Portada y metadatos.** Sin el módulo de agente (`AGENTE_IA=off`, o ausente
    sin agente activo) no se promete un agente; con `PEDIDOS`, se anuncian
    pedidos e inventario. Se decide en servidor.
16. **Bandeja.** El hueco del hilo ocupa su sitio mientras carga.
17. **Zonas habituales** con nombre en español; los CSV llevan el día del negocio.

## No incluido

Instagram, Messenger y TikTok usan la misma clave pero no se ensayaron.

## Verificación

`tests/unit/produccion-canal.test.ts`, `tests/postgres/produccion-canal.test.ts`,
`scripts/e2e-send-failure.mjs`, `scripts/e2e-adjunto-perdido.mjs`,
`scripts/e2e-primer-dueno.mjs`.
