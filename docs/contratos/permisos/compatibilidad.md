# Permisos por perfiles · Compatibilidad, migración y reversión

23/12/2026. Las migraciones `0045` y `0046` solo crean estructura. La asignación de usuarios (2.1.4) ya está escrita en servidor y script dedicado, **en modo diagnóstico por defecto**: `pnpm run-ts scripts/permisos-migrar.ts` solo lee; aplicar exige `--aplicar` explícito. La clasificación de la tabla §2 vive en `src/lib/permisos/membresia.ts` + `src/lib/permisos/migracion.ts` y la ejecución transaccional en `src/server/permisos/migracion.ts`. Ninguna ruta de negocio aplica todavía los permisos. [Contrato](contrato-v1.md).

## 1. Principios

- Migración aditiva, idempotente y sin pasos manuales en el caso sin ambigüedad.
- Preservar la operación comercial habitual; no elevar; no mantener configuración sensible [A].
- `member.role` conserva su significado y no se reescribe.
- Los usuarios ya migrados o editados por el Propietario no se vuelven a tocar.
- Se migran personas, no sesiones ni llaves: su efecto cambia solo porque cambian los permisos de su persona.

## 1 bis. Estado de la implementación (tanda 3A, 23/12/2026)

- **Preflight y aplicación.** `ejecutarMigracion()` (servidor) y `scripts/permisos-migrar.ts` (CLI) corren en modo diagnóstico por defecto: no escriben nada. Con `--aplicar` abren una transacción con bloqueo (`permisos:gestion`), releen el estado dentro de ella, crean el perfil `Equipo (transitorio)` (`origin = migracion`) si hace falta, insertan `member_profile`, crean `permission_review` y auditan cada asignación/bloqueo en la misma transacción. Ejecutar dos veces no duplica filas ni auditoría; dos ejecuciones simultáneas se serializan.
- **Sin adivinar.** Varias organizaciones (`varias_organizaciones`), ningún `owner` exacto (`sin_propietario`), roles compuestos/desconocidos, membresías ambiguas/repetidas y nombre `Equipo (transitorio)` ocupado por un perfil personalizado no asignan nada y quedan visibles para revisión manual. El orden solo ordena la salida; nunca elige organización ni fila. Los `owner` existentes se conservan (aviso `varios_propietarios`) y no reciben fila en `member_profile`; `member.role` no se reescribe.
- **Revisión.** `permission_review` se crea al aplicar. El Propietario la confirma desde `POST /api/settings/team/permisos/revision` o la pantalla de equipo; la confirmación es idempotente y se audita.
- **D-3 sigue siendo default propuesto:** el perfil `Equipo (transitorio)` se usa tal como está en §2; aplicar exige confirmación explícita (`--aplicar`). D-4, D-5 y D-10 no se resuelven automáticamente.
- **2.1.5 preparatorio (tanda 3A, segunda parte).** `src/server/permisos/efectivos.ts` implementa el cargador de permisos efectivos por petición: valida el contexto (Zod estricto), lee membresía, asignación, concesiones y excepciones con `scoped()`, resuelve filas repetidas como sesión/API/OAuth, arma el `Sujeto` y evalúa todo el catálogo con el evaluador único, módulos de despliegue leídos en cada consulta y recorte de credencial cuando se pasa. **Sin caché.** Se usa solo para la vista previa owner-only (`GET /api/settings/team/permisos/miembros/[id]/efectivos` y botón en el panel), marcada explícitamente como `prevista: true`, `controlaOperaciones: false` y con aviso; no expone nombres, correos ni datos de otro negocio (organización de la sesión + 404 si el miembro es de otra). El panel muestra además un aviso persistente, antes y después de migrar o confirmar la revisión, de que las reglas se guardan pero **todavía no controlan operaciones comerciales ni restringen ventas, cobros o inventario**.
- **Pendiente para aplicar accesos a rutas:** 2.1.5 (guarda de rutas de sesión y filtrado de respuestas — el cargador existe, pero ninguna ruta de negocio lo usa todavía), 2.1.6 (API v1/MCP/OAuth), 2.1.7 (SSE, páginas, menú y DTO de Bodega) y 2.1.8/2.1.9 en UI/E2E. Mientras tanto, asignar un perfil en la gestión nueva **no** cambia `member.role` ni los accesos activos de producción: solo deja la asignación en `member_profile` y la vista previa es informativa, para cuando las rutas consulten el evaluador.

## 2. Correspondencia de usuarios

| Estado actual en la organización de la instancia | Destino | Marca |
|---|---|---|
| `owner` único y claro | Propietario | [A] |
| Varios `owner` | Todos se conservan; aviso | D-2 |
| `admin` | Admin, sin alta delegada; marca y canales no están en el perfil | [P] |
| `member` | **Equipo (transitorio)**, perfil personalizado de migración | D-3 |
| Rol compuesto (`a,b`), vacío o desconocido | No se asigna, con motivo | D-4 |
| Varias filas de la persona, con un `owner` | La fila `owner` es Propietario; las demás no se asignan | D-2 |
| Varias filas sin `owner` y con roles distintos | No se asignan; no se elige por orden ni fecha | D-4 |
| Ningún `owner` exacto | No se asigna nada; revisión manual; nadie asciende | D-5 |
| Varias organizaciones (anomalía de integridad, no un caso de uso) | No se asigna nada ni se elige una; revisión manual | D-5 |
| Cuenta sin membresía | Sin acceso, como hoy | — |

**Equipo (transitorio)** [P]: lo de Vendedor más `inventario.existencias`. No incluye precios, IVA, catálogo, importaciones, exportaciones, resultados globales, anulación de abonos ni configuración. No es el Vendedor nuevo, que no toca existencias [A]. Si el negocio considera habituales los precios, exportar o los resultados, se concede con excepción explícita tras la revisión.

Consecuencia que debe aceptarse antes de publicar: los miembros **pierden** capacidades que hoy tienen (H2–H4 del contrato). Las notas de versión deben listarlas.

Aviso de revisión: el Propietario ve en la aplicación cuántas personas quedaron transitorias o sin asignar, con enlace para asignarlas. Persiste hasta que confirme; la confirmación se audita. Si la persona propietaria resultara afectada por ambigüedad, el diagnóstico (`pnpm doctor`) y el arranque lo informan sin datos personales.

## 3. Compatibilidad

| Consumidor | Efecto |
|---|---|
| Sesiones abiertas | Siguen válidas; los permisos cambian en la siguiente petición |
| Llaves y apps OAuth | Se conservan; pueden empezar a recibir 403 `insufficient_scope` si su persona perdió el permiso |
| API v1 | Misma forma; `v1/me` puede devolver menos capacidades. Revisar `openapi.json` y versionar si cambia algún código publicado |
| SSE | Mismos eventos; llegan filtrados y la conexión puede cerrarse. El cliente no debe reconectar en bucle ante 401/403 |
| `/api/bot/*`, despacho, webhooks | Sin cambios |
| Instalación nueva | El primer registro crea Propietario |
| Banderas apagadas | Igual que hoy: 404 |
| Alta de equipo | Exige perfil; sin él la cuenta queda sin asignar |

## 4. Reversión

La versión anterior **no conoce perfiles**: volver a ella es seguro para los datos, pero devuelve a todo `member` sus capacidades amplias, incluidas las de Bodega, Vendedor y sin asignar.

1. Antes de actualizar: copia de la base y anotar la versión de imagen.
2. Preferir corregir hacia delante.
3. Si hay que volver: revisar primero quién quedaría ampliado; retirar membresías o cerrar sesiones y revocar llaves y apps de quienes no deban tener ese acceso; después desplegar la imagen anterior.
4. No borrar tablas nuevas: al reactualizar se respetan las asignaciones. Las cuentas creadas durante la reversión quedan sin asignar.
5. Mantener `member.role` coherente mientras exista reversión: `owner` para Propietario, `admin` solo para Admin, `member` para todo lo demás, incluidos personalizados clonados de Admin.
6. Restaurar la copia solo si hay daño de datos: pierde lo ocurrido desde entonces.

## 5. Criterios de salida de la migración

Probado en Postgres 16 aislado con `node scripts/test-permisos-postgres.mjs` (contenedor temporal, se elimina al salir; 17/17 en la última corrida): instalación vacía; actualización con `owner`, `admin`, `member`, rol compuesto, desconocido, membresía repetida/ambigua, nombre de perfil ocupado, dos organizaciones y sin propietario; ejecución repetida y dos ejecuciones simultáneas; confirmación de revisión; auditoría atómica (si falla la auditoría, se revierte la asignación); ausencia de PII; y para el cargador 2.1.5: sin perfil, owner, límites/D-10, roles ilegibles, cambio y revocación entre dos consultas sin caché, módulos apagados, recorte de credencial (solo recorta y exige módulo `api`), contexto inválido, filas repetidas, aislamiento entre organizaciones y vista previa owner-only. **Pendiente de verificación integral:** ensayo de reversión a la imagen anterior y nueva actualización, E2E con la app viva y banderas encendidas/apagadas.
