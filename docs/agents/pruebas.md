# Pruebas: Vitest y E2E con mocks

> Referencia de AGENTS.md. Léela antes de escribir o correr pruebas, arneses E2E o depurar un fallo de verificación; conserva el detalle de opciones, aislamiento y capturas.

## Comandos de pruebas

| Comando | Qué hace |
|---|---|
| `pnpm typecheck` · `pnpm lint` · `pnpm test` · `pnpm build` | Los cuatro gates del CI, **una vez al terminar** (no tras cada ajuste). Mientras programas: `pnpm typecheck` y `pnpm test:cambios [base]`. `pnpm lint` usa caché en `node_modules/.cache/eslint/`; `pnpm test` es `vitest run` (`pnpm test:watch` para iterar). `pnpm build` en local solo si el CI no lo corre para la rama o si tocas configuración, dependencias, rutas o el build |
| `pnpm test:cambios [base]` | `vitest run --changed`: solo las pruebas afectadas por lo cambiado (sin commit y desde la base, p. ej. `pnpm test:cambios main` o `feat`) |
| `pnpm e2e <nombre> [args…]` | Corre `scripts/e2e-<nombre>.mjs` con `node --env-file=.env` contra la app viva con mocks (`pnpm e2e selftest` es el arnés general). Alias de nombres cortos: `fijar`, `no-se-pierda`. `--sin-ui` equivale a `E2E_SIN_UI=1` (omite el smoke de UI, p. ej. en `pedidos`). Desconocido → sugerencias y salida 2. La sesión se guarda por (URL base + correo) en `os.tmpdir()` con permisos 600 vía `scripts/aux-sesion.mjs`, se valida con `get-session` antes de reutilizarla y un 429 falla al momento sin dormir |
| `pnpm e2e <nombre> <nombre>… [--paralelo=N]` · `pnpm e2e --fallidos` | Varios guiones a la vez (`--paralelo=1` por defecto; solo acelera guiones independientes: sin `--aislado` estos nueve no, porque seis comparten ajustes y se turnan); con `N>1` cada uno escribe su log y cierra con tabla ✓/✗ y duración. Los del grupo `whatsapp` (`pedidos`, `envios`, `entrega`, `cobro`, `seguimiento-cobro`, `url-bandeja`) se turnan aunque haya paralelismo. `--fallidos` relanza solo los que fallaron la última vez contra la base de `.env` |
| `pnpm e2e … --aislado --paralelo=N` | Máximo 3 trabajadores; cada uno levanta su `next dev` en un puerto libre, con su `distDir` (`.next-e2e-*`), su `MEDIA_DIR` y su base `ferry_e2e_w_*` clonada de una plantilla migrada (`CREATE DATABASE … TEMPLATE`, solo en localhost/127.0.0.1). Con bases propias desaparecen los turnos del grupo `whatsapp`; al salir, con error o con Ctrl+C se matan las apps y se borran solo las bases y directorios de esa corrida |
| `pnpm e2e … --ver` · capturas de fallo | `--ver` solo con `--paralelo=1`: Chromium con ventana y `slowMo` (`headless:false`, `E2E_SLOWMO_MS`, por defecto 120 ms) en el ayudante común `scripts/aux-navegador.mjs` que usan los nueve guiones. Si un guion falla, se guarda una captura de cada página abierta en una carpeta temporal (`os.tmpdir()`) y su ruta sale en la tabla final; nada se escribe en el repositorio |
| `pnpm e2e --list` · `pnpm e2e --all [--yes] [--excluir=a,b]` | Lista los e2e y alias · corre todos en serie sin parar al primer fallo y cierra con tabla ✓/✗ (sale 1 si alguno falló). Crean datos de prueba en la base de `.env`: piden confirmación interactiva salvo `--yes`; sin TTY y sin `--yes` abortan |
| `pnpm test:pedidos:postgres --suite=orders\|movimientos\|import\|all` | Pruebas de 080 contra un Postgres aislado con migraciones. No usa `DATABASE_URL`: pasa `--db=<url>` o `ORDERS_TEST_DATABASE_URL`; `--list` enumera las suites |
| `POSTGRES_PRUEBAS_URL=<url> pnpm test` | Incluye las pruebas `*-postgres` que crean, migran y borran su propia base en ese servidor **local** (confirmaciones del MCP, etapas, lecturas comerciales). El CI las corre en `Tests` con un Postgres de servicio; sin la variable se saltan |

- E2E `--aislado`: Turbopack, `--max-old-space-size=1536` y tope de RSS 3 GB (reinicia la app entre guiones); topes de 5 min por guion y 90 s de arranque (`E2E_TIMEOUT_GUION_MS`, `E2E_TIMEOUT_APP_MS`, `E2E_APP_RSS_MB`, `E2E_APP_HEAP_MB`). `E2E_TIMEOUT_GUION_MS` manda sobre todos; sin él, `despacho` (12 min), `selftest` y `resultados` (10 min; miden ~4 min 15 s) tienen tope propio en `TOPES_POR_GUION` (`scripts/lib/e2e-recursos.mjs`) porque espera ventanas y reintentos reales y el Laboratorio. Una sola corrida E2E a la vez entre worktrees (bloqueo en `os.tmpdir()`, `E2E_BLOQUEO_ESPERA_MS`; `--sin-espera` falla al momento); con memoria libre < 4 GB o carga alta baja a `--paralelo=1` y el pico de RSS por trabajador sale en la tabla.
- `pnpm test` limita a `maxWorkers` 4 en local (`VITEST_MAX_WORKERS` para cambiarlo); en CI no hay límite.

- Mientras programas: `pnpm typecheck` y las pruebas de lo tocado (`pnpm test:cambios [base]`). Al terminar: una vez typecheck, lint y pruebas completas (ver «Verificación proporcional» en `AGENTS.md` o en `~/.config/opencode-profiles/Basic/AGENTS.md` si trabajas con OpenCode).

## Matriz de validaciones

| Qué cambias | Mientras iteras | Al cerrar (una vez) |
|---|---|---|
| Solo documentación o texto | Nada; revisa el diff | `pnpm typecheck && pnpm lint && pnpm test` |
| Lógica con pruebas unitarias | `pnpm typecheck` y `pnpm test:cambios [base]` (o el archivo de prueba tocado) | Lo mismo que arriba, más `pnpm build` solo con la regla de cierre de `AGENTS.md` |
| Comportamiento observable nuevo o cambiado | Las pruebas afectadas y el escenario E2E que lo cubra (`pnpm e2e <nombre> --solo=<escenario>`); si no hay, el guion afectado | Cierre completo de arriba + el guion afectado **completo** (sin `--solo`), una vez |
| Migraciones, auth, permisos, pagos, seguridad, contratos públicos o versiones | Pruebas afectadas y, si existe, `--solo=<escenario>` | **Completo siempre, con build incluido**; no se salta ni se relaja el CI |

Reglas de iteración:

- **Una sola repetición, solo tras diagnosticar**: si una prueba o E2E falla, lee su salida, corrige y repite ese escenario una vez. No relances a ciegas ni suites enteras.
- **Sin sleeps fijos**: espera con los ayudantes y condiciones de disponibilidad existentes; no uses `sleep` ni esperas arbitrarias.
- **Sin perder salida ni código por pipes**: no encadenes un comando cuya salida o estado importen a `| head`, `| tail` ni similares; redirige a un archivo temporal y revísalo, o conserva `pipefail`. Un fallo no se da por bueno.
- **Opciones**: usa solo las documentadas en esta página; no inventes banderas.
- El cierre se decide por riesgo y por las reglas vigentes (arriba y en `AGENTS.md`); ante duda, cierre completo. CI no se relaja.

### Guiones que piden algo más

- `primer-dueno`: `--aislado` y la app sin `ALLOW_SIGNUP=true` (`ALLOW_SIGNUP=false pnpm e2e primer-dueno --aislado` si tu `.env` la trae).
- `importar`: `AGENTE_IA=on`. `familias`: `E2E_FAMILIAS_SOLO_PRUEBA=1`. `familias-iconos`: `E2E_FAMILIAS_ICONOS_SOLO_PRUEBA=1`.
- `rafaga`: `AGENT_COALESCE_LARGO_MS` al menos 3 s mayor que `AGENT_COALESCE_MS` (`.env.e2e.example` las iguala): antepón `AGENT_COALESCE_LARGO_MS=6000` al comando.
- En una Mac, antepón `caffeinate -is` a las corridas largas: si el equipo se suspende, los topes y esperas vencen al despertar y parecen fallos o cuelgues del guion.
- `api-mcp`: la app y el guion con `API_V1=on` (ya viene en `.env.e2e.example`).
- `impuestos`: no usa `APP_BASE_URL` ni sirve `--aislado` (puerto al azar). Levanta tú una app con mocks y `PEDIDOS=on` sobre una base desechable recién migrada, en `127.0.0.1` y un puerto dedicado distinto de 3100, con su `FERRYCHAT_NEXT_DIST_DIR`, y corre `FISCAL_E2E_BASE=http://127.0.0.1:<puerto> node scripts/e2e-impuestos.mjs`. Opcional, para probar además el aislamiento entre organizaciones: `FISCAL_E2E_DATABASE_URL=postgresql://fiscal099:<clave>@127.0.0.1:<puerto-pg>/e2e_fiscal_<número>` (ese usuario y ese formato de nombre son obligatorios, y debe ser la base de la app). Al terminar, detén la app, borra su `distDir` y restaura `tsconfig.json` y `next-env.d.ts`.

### Escenarios E2E (`--solo`)

| Comando | Qué cubre |
|---|---|
| `pnpm e2e pedidos --solo=cajones` (alias `--solo-cajones`) | Vistas del cajón, selección y avisos (082) |
| `pnpm e2e pedidos --solo=seleccion` | Inventario: selección en tarjetas, interruptor «Selección múltiple» y miembro sin permisos |
| `pnpm e2e pedidos --solo=barra` | Barra y fila R2-b de Pedidos, y barra de Inventario |
| `pnpm e2e envios --solo=filtros` | Envíos: buscador, «N de M», «Con saldo», selección con filtros y anchos del buscador |

- Cada escenario prepara sus propios datos y usa las mismas aserciones que el guion completo; es para iterar y **no sustituye** la corrida completa del cierre. La definición está en `scripts/lib/e2e-escenarios.mjs`.
- Vale también la entrada directa (`node --env-file=.env scripts/e2e-envios.mjs --solo=filtros`). Se escribe siempre con `=`.
- Salen con código 2 sin ejecutar nada: un escenario o argumento mal escrito, más de un guion, `--all`, `--fallidos`, `--sin-ui`/`E2E_SIN_UI=1` o un guion sin escenarios. `pedidos` y `envios` no aceptan otros argumentos.
- Necesitan las mismas variables, app con mocks, base desechable y bloqueo de máquina que el guion completo (`--aislado` funciona igual).
- `--fallidos` anota solo el nombre del guion: tras fallar un escenario, repítelo con su `--solo`.
