# Verificación de la actualización a Better Auth 1.7

## Rondas separadas

- **Better Auth 1.6.35 (provisional):** se detuvo la corrida general por decisión de Carlos, con 19 de 81 guiones antes del corte, más `contadores-bandeja` que terminó al detenerla. No se computa como una ronda completa. Postgres pasó 52/52 y el OAuth propio 94/94. La imagen arm64 de **esa** ronda arrancó con 55 migraciones sobre Postgres vacío; pasó registro inicial y cerrado, login, alta con perfil y restablecimiento. No valida la imagen de 1.7.
- **Better Auth 1.7.32 (final):** la migración 0055 agrega solo `invitation.created_at`. Se aplicó el historial en una base vacía y desde una 0054 poblada; el segundo arranque conservó el historial de 56 migraciones. Una invitación anterior conservó sus campos y una nueva fila recibió fecha por defecto.

## Cierre local de 1.7.32

| Validación | Resultado |
|---|---|
| Acceso dirigido | Conserva la misma sesión y organización emitidas por 1.6; primer registro, registro cerrado, login, alta y perfil Vendedor, denegación de alta por un miembro, cambio y restablecimiento de contraseña, 429 al undécimo intento. No existe flujo público de invitaciones: 404 como antes; se verificó la persistencia en Postgres. |
| Tipos, lint, secretos, workflows y build de producción | Pasan. Lint conserva una advertencia previa en `cajon-detalle.tsx`. |
| Unitarias | 3.530 pasan; 29 omitidas en la corrida sin DB. |
| PostgreSQL 16 / C.UTF-8 | 26/26 archivos de Postgres (207 pruebas, incluye privacidad en su propio contenedor), 4/4 de permisos (21 pruebas), 22/22 suites del arnés de pedidos (214 comprobaciones Vitest, con solapamiento con Postgres; las demás suites del arnés no publican número de aserciones). |
| Auditoría `--prod` | 34 → 16 avisos; 5 → 4 críticos. Los críticos restantes son Vitest 2.1.9, Vite 5.4.21 y Tinypool 1.1.1, que entran por el *peer* opcional de pruebas de Better Auth pero no aparecen en `.next/standalone`. esbuild y Drizzle Kit tampoco aparecen. El riesgo sigue en desarrollo/CI que exponga servidores de prueba o procese entradas no confiables; no se cambian sus versiones mayores. |
| Imagen `linux/arm64` de 1.7.32 | No se reconstruyó en Mac por instrucción expresa; queda pendiente para GitHub. |

## E2E enfocados

Se usó una app, proceso y base por guion para no compartir cuentas del límite de login ni datos. Los fallos de la ronda provisional no se atribuyen a 1.7: había respuestas 429 del login compartido; contactos y contadores dependían de una base limpia; y se midieron respuestas 200 tardías de búsqueda (23,1 y 29,7 s), calendario (29,985 s) y apertura del hilo en Cobro (40,1 s). Las esperas revisadas observan la petición o la pantalla correspondiente sin eliminar aserciones. El filtro de anuncios espera a que se actualice la lista del servidor.

**Resultado final: 18/18 guiones.** Pasaron 16 en el primer pase y los otros dos en el único reintento.

| Guion | Resultado en 1.7.32 |
|---|---|
| `autorizacion-precio` | Verde (el guion no publica total) |
| `avisos` | 31/31 |
| `avisos-y-conexion` | 24/24 |
| `buscar-mensajes` | 23/23 |
| `calendario` | 54/54 |
| `cobro` | 9/9 bloques anunciados |
| `contactos-paginas` | 334 comprobaciones |
| `anuncio-origen-ui` | 30/30 marcas |
| `atajos` | 26/26 |
| `contadores-bandeja` | 37/37 marcas |
| `almacenamiento` | 52/52 en el reintento: 12/12 en disco, 29/29 en bucket y 11/11 de vuelta. |
| `api-mcp` | 94/94 |
| `sesion` | 12/12 marcas |
| `send-failure` | 16/16 marcas |
| `saldo-contactos` | Verde (el guion no publica total) |
| `url-bandeja` | 80/80 |
| `alta-manual` | 14/14 |
| `roles` | 15/15 en el reintento. |

Solo se repitieron `roles` (1/15 en el primer pase, pues el correo fijo no coincidía con la cuenta sembrada) y `almacenamiento` (12/12 en disco y 20/29 en bucket en el primer pase, sin alcanzar la vuelta: MinIO no volvió a responder en el puerto efímero tras reiniciarlo). El reintento usó las credenciales sembradas y un puerto local fijo, respectivamente.

### Guiones no ejecutados en 1.7.32

Quedan para una ronda completa opcional antes del tag:

`adjunto-perdido`, `apariencia`, `arrastrar-imagen`, `bitacora-etapas`, `borradores`, `canales`, `contactos`, `cuenta-de-mensajes`, `despacho`, `diseno-061`, `eliminar`, `embedded-signup`, `entrega`, `envio-instantaneo`, `envios`, `esperando`, `etapa`, `eventos-hilo`, `familias`, `familias-iconos`, `favicon`, `fechas`, `ficha-lead`, `fijar-chats`, `filtros-ventana`, `hilo-por-partes`, `imagenes`, `importar`, `impuestos`, `inventario-reposicion`, `la-ia-vuelve`, `ligas-clicables`, `lista-por-partes`, `messenger`, `monto-pipeline`, `navegacion-escritorio`, `notas-de-voz`, `notas-internas`, `pedidos`, `pipeline-filtros`, `pipeline-partes`, `prioridad`, `promociones-dialogo`, `pwa`, `que-no-se-pierda-nada`, `rafaga`, `reacciones`, `recuperar-webhook`, `reenviar-y-deslizar`, `responder-citando`, `responsive`, `respuestas-rapidas`, `resultados`, `search-filters`, `seguimiento-cobro`, `selector-emojis`, `selftest`, `templates-multivar`, `templates-sync`, `tiktok`, `una-respuesta`, `ventana-social`, `webhook-fallos`.
