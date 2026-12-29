# Rama: permisos · Autorización por perfiles (C10)

- Estado: **cableado 2.1.5–2.1.7 en `feat/14-t5-permisos`, sin publicar ni integrar** (base `b180669`). Las secciones de tandas anteriores son históricas: describen el estado de entonces, no el actual. Lo vigente está en «Tanda 5A». Responsable: `coder`. Base original: `350dd72`.
- Issue #14 · [contrato v1](../contrato-v1.md) C10 · [contrato de permisos](../../permisos/contrato-v1.md), C10-01–12 · [spec 098](../../../../specs/098-permisos-por-perfiles/spec.md) · [ADR 0005](../../../adr/0005-autorizacion-por-perfiles.md) (propuesto).
- Antes → después: tres roles y comprobaciones dispersas → perfiles, excepciones y un evaluador único en servidor. Alternativa descartada: ampliar los roles del plugin de organización (ver ADR).
- Diferencias respecto de v1: C10 menciona devoluciones y campañas; sus permisos se añadirán con esas funciones (2.4 y 4.x). «Perfiles editables» se concreta como predefinidos clonables y personalizados editables [propuesto].
- Alcance excluido en la integración: los cambios activos de rutas/identidad que dependan de D-4, D-5 o D-10 o bloqueen usuarios (ver «Integración en la tanda 1»). Fuera de 2.1: Asignados/Equipo, proveedor de identidad propio, transferencia de propiedad, habilitación del agente (2.2).
- Decisiones: D-1, D-2 resueltas; D-9 aplicada; D-3–D-8 y D-10 pendientes ([contrato](../../permisos/contrato-v1.md#7-decisiones-antes-del-código)). Una instalación = un negocio.
- Datos, migración y reversión: [compatibilidad](../../permisos/compatibilidad.md).
- Entradas, errores, permisos, eventos y consumidores: [matriz](../../permisos/matriz-permisos.md) y [auditoría](../../permisos/auditoria.md).

| Criterio | Dado / cuando / entonces | Prueba y evidencia | Resultado (tanda 5A, 23/12) |
|---|---|---|---|
| C10-01–04 | Matriz / petición directa / deniega o recorta | `permisos-negativas`, `permisos-superficies` | Pasa con handlers reales y base cortada |
| C10-05–07 | Admin, Vendedor o Supervisor / intentan exceder / 403 | Unitarias, `permisos-gestion-postgres`, negativas | Parcial: alta delegada sin hacer |
| C10-08–09 | Bodega o revocado / lee o escucha / sin datos | `permisos-negativas`, `permisos-http-postgres` (sesión, SSE abierto y llave reales) | Pasa; MCP list/call coincide por perfil; OAuth solo en `permisos-identidad`; sin E2E |
| C10-10–11 | Cambio o actualización / se aplica / auditado e idempotente | Pruebas PostgreSQL de migración, efectivos y HTTP | Pasa en base desechable |
| C10-12 | Proveedor sustituido / corre la batería / pasa | `permisos-identidad` (doble y Better Auth) | Pasa |

## Evidencia 2.1.2–2.1.3 (23/12/2026)

- `pnpm typecheck`, `pnpm lint`, `pnpm build`: sin errores.
- `pnpm test`: 255 archivos; 2792 pruebas pasan y 6 se omiten (incluye las que requieren base).
- `PERMISOS_TEST_DATABASE_URL=<postgres aislado migrado>` + `vitest run tests/unit/permisos tests/unit/auth-organizacion`: 67/67, con llave de API y OAuth reales, diagnóstico y aislamiento entre organizaciones sintéticas.
- Postgres 16 desechable en Docker (eliminado al terminar): migraciones desde cero y repetidas; actualización desde `0044` con datos conserva `member.role` y no crea asignaciones (comprobado antes del seguimiento de QA; el esquema no cambió después).

**Seguimiento de QA:** `rolVigente` ya no lee una sola fila; los roles compuestos o desconocidos no conceden en sesión, API v1, OAuth ni motor; se retiró la elección de organización por antigüedad; `abonos.anular` queda fuera de los personalizados (D-10).

**Cambios de comportamiento en la rama:** `/api/auth/organization/*` responde 404 y no se crean ni borran organizaciones por HTTP; quien solo tenga un rol ilegible pierde el acceso (D-4). **No publicar sin resolver D-4.**

**Sin verificar:** E2E con app viva y mocks, banderas encendidas como en CI, instalaciones reales. No publicar esta rama parcial.

## Cierre

Pendiente.

## Integración en la tanda 1 (2026-12-23)

**Incorporado en `feat/issue-14-tanda-1`:**

- Motor neutro puro: `src/lib/permisos/{catalogo,evaluar,identidad,membresia,perfiles}.ts`.
- Puerto y adaptador: `src/lib/auth/proveedor.ts` (lectura directa de membresías para no depender de `on-signup`), `src/server/auth/{organizacion-instancia,sesion}.ts` y diagnóstico de solo lectura `src/server/permisos/diagnostico.ts`. Ninguno está cableado a sesión, API v1, OAuth, bot, SSE ni rutas.
- Esquema y migraciones generadas `0045_miembro_organizacion_unico.sql` y `0046_permisos_por_perfiles.sql`, con sus snapshots y `_journal.json`; tablas vacías. El índice único de `member` se añade en `0045` antes de las FK compuestas que lo usan.
- Contratos `docs/contratos/permisos/`, ADR 0005 (propuesto) y specs 098.
- Pruebas incorporadas: `permisos-evaluador`, `permisos-membresia` y `permisos-identidad` (el tramo contra Better Auth/Postgres queda omitido salvo `PERMISOS_TEST_DATABASE_URL`; el tramo de API v1/OAuth y diagnóstico sobre base aún depende de los cambios activos excluidos).

**Dejado fuera a propósito (pendiente, sin aplicar):**

| Archivo de la rama origen | Qué queda pendiente | Motivo |
|---|---|---|
| `src/lib/auth/session.ts` | `requireSession` por `sesionDe`/puerto | Cambia resolución activa de sesión; depende de D-4/D-5 |
| `src/server/auth/on-signup.ts` | `membresiasDeUsuario`, `resolveMembership` con `resolverMembresia`/`organizacionUnica` | Cambia qué membresía vale y puede bloquear roles ilegibles (D-4) / elige la primera con varias organizaciones (D-5) |
| `src/server/api-v1/acceso.ts` | `rolVigente`/`rolPuede` con `resolverMembresia` y `esRolBase` | Concede/niega accesos existentes; roles compuestos o ilegibles perderían acceso (D-4) |
| `src/server/bot/auth.ts` | `resolveInstanceOrg` mediante `organizacionUnica.deLaInstancia` | Toca resolución activa del bot; selección de organización (D-5) |
| `src/lib/auth/index.ts` | Cierre HTTP de `/api/auth/organization/*` y opciones `allowUserToCreateOrganization`/`disableOrganizationDeletion` | Cambia rutas activas de identidad (D-9); se conserva hasta decidir la publicación |
| `tests/unit/auth-organizacion-cerrada.test.ts`, `tests/unit/permisos-acceso.test.ts` | Pruebas del cierre HTTP y del acceso API v1 | Dependen de los dos cambios activos anteriores; no se alteran reglas para hacerlas pasar |

Las decisiones D-3, D-4, D-5, D-7, D-8 y D-10 siguen abiertas. La Fase 2.1.4–2.1.10 no está iniciada. Mientras tanto los accesos actuales de la aplicación no cambian.


## Verificación final de la integración (tanda 1)

- Copia aislada sin `.env` real: `typecheck`, `lint`, `test` (258 archivos, 2890 pasan, 6 omitidas; incluye `permisos-evaluador` 29, `permisos-membresia` 7 y `permisos-identidad` 12 con 6 omitidas por depender de Postgres/API) y `build` en verde.
- Con `PERMISOS_TEST_DATABASE_URL` sobre `ferry_permisos` (Postgres 16 Docker desechable, migraciones `0000`–`0046`): `permisos-identidad.test.ts -t "puerto de identidad"` → 8 pasan y 4 omitidas (el bloque de API v1/OAuth/aislamiento no se ejecuta porque depende de los cambios activos excluidos).
- Migración desde cero: 47 migraciones aplicadas, 65 tablas; re-ejecución sin cambios. `drizzle-kit generate`: «No schema changes, nothing to migrate».
- Actualización desde `0044` con datos sintéticos (2 organizaciones, 7 filas de `member` con `owner`, `admin`, `member`, `owner,admin`, membresía repetida y `member` duplicado): las 7 filas conservan su rol exacto; tablas nuevas vacías; re-ejecución idempotente. Restricciones probadas: nombre de perfil único por organización (mismo nombre en otra organización permitido), FK compuestas rechazan cruces entre organizaciones, `member_org_id_uq` rechaza id de membresía repetido, checks rechazan resultado/actor de auditoría inválidos.
- No se ejecutaron E2E de permisos porque ninguna ruta los aplica todavía. Límites: los cambios activos de `session.ts`, `on-signup.ts`, `api-v1/acceso.ts`, `bot/auth.ts` y `auth/index.ts` siguen fuera hasta resolver D-4/D-5/D-10 y decidir la publicación; no se alteraron reglas para pruebas.


## Tanda 3A (2026-12-23)

**Incorporado (sin aplicar permisos a rutas de negocio):**

- **2.1.4 — Migración.** Plan puro `src/lib/permisos/migracion.ts`; ejecución `src/server/permisos/migracion.ts` con preflight diagnóstico por defecto y `--aplicar` explícito (transacción + bloqueo `permisos:gestion`, relectura dentro de la transacción, `onConflictDoNothing`, auditoría atómica por membresía, `permission_review`). CLI `scripts/permisos-migrar.ts` (diagnóstico por defecto; no elige organización, no asigna con varias organizaciones o sin `owner` exacto, no toca roles ilegibles/ambiguos y conserva varios propietarios con aviso). El perfil `Equipo (transitorio)` (`origin = migracion`) usa el default propuesto de D-3 solo al aplicar; D-4, D-5 y D-10 no se resuelven automáticamente. Los `owner` no reciben fila en `member_profile`; `member.role` no se reescribe.
- **Gestión owner-only.** `src/server/permisos/` (`gestion.ts`, `acceso.ts`, `transaccion.ts`, `auditoria.ts`, `entradas.ts`, `errores.ts`, `http.ts`): crear/editar/borrar perfiles personalizados, asignar/desasignar perfil, fijar/retirar excepciones (con los límites de `equipo.alta` y D-10), confirmar revisión y consultar auditoría paginada. Todas las mutaciones exigen Propietario (Admin/Member 403 con denegación auditada y limitada a 10 por actor/minuto), usan `scoped()`, protegen al propietario, rechazan auto-cambios y escriben auditoría en la misma transacción (si falla, revierte).
- **Rutas nuevas y pantalla de equipo.** `GET /api/settings/team/permisos`, `POST/PATCH/DELETE .../perfiles`, `PUT .../miembros/[id]`, `PUT .../miembros/[id]/excepciones`, `POST .../revision`, `GET .../auditoria`; panel `src/components/settings/team-permisos-client.tsx` dentro de Ajustes → Equipo (solo aparece si el servidor responde estado de Propietario).
- **Pruebas.** Unitarias puras (`permisos-auditoria`, `permisos-migracion`, `permisos-efectivos-aviso`) y de rutas (`permisos-gestion-http`); en focalizadas junto con las previas del evaluador/membresía. PostgreSQL 16 temporal con `node scripts/test-permisos-postgres.mjs`: 17/17 (migración 7 + gestión 6 + efectivos 4), incluyendo concurrencia, idempotencia, aislamiento, D-10, límite de denegaciones, auditoría atómica con trigger, ausencia de PII, cambio/revocación entre consultas sin caché, módulos, recorte de credencial y vista previa owner-only.

**2.1.5 preparatorio (misma tanda 3A):**

- **Cargador de permisos efectivos:** `src/server/permisos/efectivos.ts` (`cargarEfectivosDeMiembro`, `cargarEfectivosDeUsuario`): contexto validado con Zod estricto (organización/miembro/usuario/credencial), consultas con `scoped()`, resolución de filas repetidas igual que sesión/API/OAuth, perfil asignado y excepciones leídos en cada petición, módulos `PEDIDOS`/`AGENDA`/`API_V1` leídos en cada llamada, evaluador único y recorte de credencial (solo recorta, exige alcance admitido y módulo `api`). Sin caché de sujeto, perfil, módulos ni permisos.
- **Vista previa owner-only:** `vistaPreviaEfectivosDeMiembro` en `gestion.ts`, ruta `GET /api/settings/team/permisos/miembros/[id]/efectivos` y botón en el panel. Respuesta con `prevista: true`, `controlaOperaciones: false` y aviso; no selecciona nombres/correos ni datos de otro negocio (404 cruzado; 403 no propietario).
- **Aviso persistente:** `AVISO_PERMISOS_PREPARATORIO` (`src/lib/permisos/etiquetas.ts`) y `AvisoPreparatorioPermisos` (`src/components/settings/aviso-permisos-preparatorio.tsx`) se muestran siempre en el panel, antes y después de migrar o confirmar la revisión: «Las reglas de permisos se guardan, pero todavía no controlan operaciones comerciales: no restringen ventas, cobros ni inventario…». También la vista previa se rotula «prevista · todavía no controla operaciones comerciales».

**Límites y bloqueos reales:**

- **Los accesos de producción no cambian.** Las rutas existentes siguen usando `withAuth`/rol actual; asignar un perfil no altera `member.role` ni concede permisos todavía. El cargador 2.1.5 existe pero **ninguna ruta de negocio lo usa**: falta la guarda de rutas de sesión y el filtrado de respuestas (2.1.5), 2.1.6 (API v1/MCP/OAuth), 2.1.7 (SSE, páginas, menú y DTO de Bodega) y la verificación integral 2.1.10 (E2E, banderas, reversión).
- **Alta delegada Admin** (`equipo.alta` en UI/alta de equipo) y pulido de accesibilidad/móvil/E2E de la pantalla quedan pendientes (2.1.8 parcial); la consulta de auditoría y el aviso de revisión están en servidor + pantalla básica (2.1.9 parcial).
- **D-4, D-5, D-10 siguen abiertas** (también D-3/D-7 en su parte de acuerdo); el diagnóstico del arranque/`pnpm doctor` no se tocó por el alcance exclusivo de esta tanda y debe coordinarse al integrar.
- No se modificaron `src/lib/db/schema.ts`, `drizzle/`, navegación global, pedidos/envíos ni otras ramas. Sin commit, stage ni push.
## Tanda 5A — cableado 2.1.5–2.1.7

Base `b180669`. Sin cambios de tablas, migraciones, impuestos ni motores de cobro y entrega.

**Qué hace**

- **Sesión:** `withAuth` aplica `src/lib/permisos/superficies.ts` por ruta y método; el PATCH de inventario exige el permiso de cada campo. Envíos, existencias y movimientos devuelven DTO mínimo. `/api/auth/organization/*` responde 404.
- **Credenciales:** API v1 intersecta permiso y alcance; MCP lista y llama con la misma política; OAuth recorta al consentir, canjear y refrescar. `/api/bot/*` no cambia.
- **Páginas y SSE:** guarda de servidor, menú y atajos recortados; el SSE relee el acceso antes de cada lote y en cada latido (25 s) y cierra ante revocación.
- **Transición:** la política se aplica por organización con la marca `autorizacion.politica_aplicada`. Instalación nueva: al registrar el primer dueño. Instalación previa: solo cuando el propietario pulsa «Aplicar permisos revisados» con una sola organización y sin membresías pendientes. Migrar o confirmar la revisión no cambia accesos.

**Comprobado y corregido sobre lo heredado**

- Volvía a elegirse organización solo si había exactamente una (bloqueaba a todos, propietario incluido, en instalaciones anómalas y apagaba el bot): vuelve a ser como en `b180669` (D-5 abierta). Un rol ilegible único vuelve a verse tal cual sin aplicar (D-4 abierta).
- Con la bandera apagada se respondía 404 antes de autenticar y con otro cuerpo: ahora cada ruta conserva su propio 404 y orden.
- Un admin rebajado de perfil conservaba las devoluciones por su rol base.
- Quien agenda no podía ver los huecos (`calendar/availability` pedía configuración).
- La política podía aplicarse con varias organizaciones; la llave de quien quedaba con rol ilegible respondía 403 en vez de 401.
- El SSE abría una lectura por evento y cerraba con ráfagas de más de 64.
- Sin aplicar, `/onboarding` mandaba a un miembro a `/` en vez de `/inbox`; la ruta de revisión tenía una firma que rompía `pnpm build`.

**Límites**

- D-4/D-5/D-10 abiertas. Sin alta delegada. Anular abonos y registrar devoluciones siguen limitados además a owner/admin: la excepción `abonos.anular` de Supervisor no basta todavía.
- En una instalación nueva, quien se da de alta en Equipo queda **sin acceso hasta que el propietario le asigne perfil**.
- **Sin ejecutar E2E.** Previsiblemente fallan en base nueva (`--aislado`) los guiones que crean un miembro y esperan acceso sin asignarle perfil: `api-mcp`, `canales`, `eliminar`, `fijar-chats`, `notas-internas`, `pedidos`, `respuestas-rapidas`, `webhook-fallos`.
- Sin ensayo de reversión ni revisión visual o de accesibilidad de las vistas de Bodega.
- Interfaz: un personalizado con precios pero sin catálogo no tiene formulario para editarlos; a quien no puede, aún se le muestran algunos botones (demo de la bandeja vacía) que responden 403.

**Verificación (23/12/2026)**

- `pnpm typecheck`, `pnpm lint`, `pnpm build`: sin errores.
- `pnpm test` (2 workers): 278 archivos pasan y 4 se omiten; 3099 pruebas pasan y 25 se omiten.
- `node scripts/test-permisos-postgres.mjs` (Postgres 16 desechable, eliminado): 31/31 (efectivos, gestión, identidad, migración y HTTP).
