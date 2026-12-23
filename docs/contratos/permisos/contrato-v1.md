# Permisos por perfiles · Contrato v1

**23/12/2026.** En `feat/issue-14-tanda-1` se integraron motor, puerto, diagnóstico, esquema y migraciones `0045`/`0046`, y en la tanda 3A la asignación de usuarios (2.1.4: preflight diagnóstico por defecto, aplicación transaccional/idempotente con auditoría atómica) más la gestión owner-only de perfiles, excepciones, revisión y consulta de auditoría en servidor, rutas nuevas `/api/settings/team/permisos/**` y pantalla de equipo. En la segunda parte de la tanda 3A se añadió el cargador de permisos efectivos por petición (`src/server/permisos/efectivos.ts`, sin caché, contexto validado, `scoped()`, módulos y recorte de credencial) usado solo por la vista previa owner-only de la gestión, claramente marcada como prevista, y un aviso persistente en el panel de que las reglas todavía no controlan operaciones comerciales; ninguna ruta de negocio lo usa todavía. El cierre HTTP de `/organization/*` y los cambios activos de sesión, API v1, OAuth y bot quedan pendientes en `feat/14-permisos` (ver [ficha de la rama](../issue-14/ramas/permisos.md#integración-en-la-tanda-1-2026-12-23)). **Ninguna ruta de negocio aplica todavía estos permisos y la gestión nueva no modifica `member.role` ni accesos activos.** Concreta [C10](../issue-14/contrato-v1.md#c04-y-c10--acceso) y P10 de [decisiones](../issue-14/decisiones.md).
Anexos: [matriz de permisos y rutas](matriz-permisos.md) · [auditoría](auditoria.md) · [compatibilidad](compatibilidad.md) · [ADR 0005](../../adr/0005-autorizacion-por-perfiles.md) · [spec 098](../../../specs/098-permisos-por-perfiles/spec.md).

Marcas: **[A]** decisión aprobada · **[P]** default propuesto, no acordado · **D-n** decisión abierta (§7).

## 1. Situación actual (lectura estática del código en `350dd72`, sin pruebas en vivo)

| # | Hallazgo | Fuente |
|---|---|---|
| H1 | Solo hay `owner`, `admin` (nadie lo asigna desde la aplicación) y `member`; la regla es `canConfigure` o comparar con `"owner"`, repartida por rutas. | `src/lib/auth/roles.ts` |
| H2 | Varias rutas de configuración solo exigen sesión: IA, WhatsApp, CAPI, Zoom, Google, plantillas, perfil del agente, conocimiento, Laboratorio, etapas, agenda, importación de contactos y demo. | [matriz §4](matriz-permisos.md#4-rutas-de-sesión) |
| H3 | `GET /api/settings/webhook` entrega `META_WEBHOOK_VERIFY_TOKEN` a cualquier miembro. | `src/app/api/settings/webhook/route.ts` |
| H4 | Cualquier miembro cambia precios, IVA y existencias, crea artículos y exporta. | `src/app/api/inventory/**` |
| H5 | El plugin `organization` publica `/api/auth/organization/*`, una segunda vía para membresías y roles. Con los valores por defecto de 1.6.23, cualquier usuario autenticado puede crear otra organización. | `src/lib/auth/index.ts`, `src/app/api/auth/[...all]/route.ts` |
| H6 | La membresía y la organización de la instancia se resuelven con `limit(1)` sin orden: con varias, la elección es arbitraria. | `src/server/auth/on-signup.ts`, `src/server/bot/auth.ts` |
| H7 | SSE comprueba la sesión solo al abrir; después emite todos los eventos de la organización. | `src/app/api/events/route.ts` |
| H8 | API v1 y OAuth vuelven a leer el rol en cada petición (bien), pero expresan el recorte degradando el rol a `member`, que no sirve para perfiles. | `src/server/api-v1/handler.ts` |
| H9 | El alta de equipo crea la cuenta y la membresía en pasos separados. | `src/app/api/settings/team/route.ts` |

En la rama (2.1.3), H5 queda corregido y H6 solo en parte: las filas repetidas ya se resuelven igual en todas partes, pero con varias organizaciones (anomalía) se sigue tomando la primera fila (D-5). El resto sigue vigente.

## 2. Identidad: frontera y contrato neutral [A]

Better Auth sigue siendo la fuente de identidad, sesión y membresía. El dominio y el evaluador no importan su SDK: hablan con un puerto. No se implementa otro proveedor, credenciales nuevas ni paquete externo.

```ts
// Definido en src/lib/permisos/identidad.ts; adaptador en src/lib/auth/proveedor.ts.
type Identidad = { usuarioId: string };
type Membresia = { membresiaId: string; organizacionId: string; rolBase: string };

interface PuertoIdentidad {
  identidadDe(cabeceras: Headers): Promise<Identidad | null>; // no renueva la sesión (073)
  membresiasDe(usuarioId: string): Promise<Membresia[]>;      // todas, sin elegir
  crearCuenta(datos: { nombre: string; correo: string; clave: string }): Promise<Identidad>;
  cerrarSesiones(usuarioId: string): Promise<void>;
}
```

- Único lugar autorizado a importar `better-auth`: `src/lib/auth/` (adaptador, handler y cliente). `scripts/reset-password.mjs` queda como excepción operativa declarada.
- El adaptador no decide permisos. `rolBase` es el texto crudo de `member.role`; lo interpreta el dominio.
- Las llaves API y OAuth no son otro proveedor de identidad: apuntan a un `usuarioId`.

**Pruebas de sustitución** (2.1.2 y 2.1.3):

1. Una batería de conformidad del puerto que corre igual contra el adaptador Better Auth (Postgres aislado) y contra un doble en memoria: sin sesión, sesión caducada o revocada, cero, una y varias membresías, correo duplicado.
2. El evaluador y la guarda de rutas pasan sus pruebas solo con el doble.
3. Una prueba que escanea `src/` y falla si `better-auth` se importa fuera de la frontera.

Límite conocido: las tablas `user`, `session`, `account` y `member` conservan la forma de Better Auth. Cambiar de proveedor exigiría migrar datos y credenciales; este contrato solo evita reescribir el dominio.

## 3. Evaluador de permisos [A]

Función pura, sin base de datos, sin Next y sin SDK:

```ts
evaluar(sujeto, permiso, instancia): { permitido: boolean; motivo: Motivo; alcance?: "todos" }
```

Orden de evaluación; el primero que deniega gana:

1. Identidad autenticada.
2. Membresía válida en la organización de la instancia, con rol base legible.
3. Permiso conocido en el catálogo.
4. Módulo habilitado: bandera de despliegue y habilitación de la organización. Con bandera apagada se mantiene el **404** actual.
5. Permiso protegido: solo por rol base; ni perfil ni excepción lo conceden.
6. Excepción individual: `denegar` > `permitir` > `heredar` (valor del perfil).
7. Credencial (llave u OAuth): solo recorta. Permisos efectivos = permisos vigentes de la persona ∩ alcances de la credencial.
8. Alcance: solo `todos`, siempre dentro de la organización.

Límites de las excepciones: `equipo.alta` solo sobre Admin; `abonos.anular` no puede concederse a Vendedor ni a Bodega.

**Una instalación = un negocio con varios empleados.** No hay selector, administración de varios negocios ni membresías entre organizaciones como función. `organization_id` y `scoped()` se conservan por constitución. Qué organización es lo responde un único límite reemplazable, [`organizacion-instancia.ts`](../../../src/server/auth/organizacion-instancia.ts); el motor y los repositorios de permisos la reciben explícita y validada por el servidor, nunca del cliente ni elegida en el dominio. Varias organizaciones son una anomalía de integridad: el diagnóstico no asigna nada y pide revisión manual.

Roles base legibles: `owner`, `admin`, `member`, exactos. Sesión, API v1 y OAuth resuelven igual las filas repetidas: gana `owner`; si no, discrepar da `member`; sin ninguna fila legible no hay acceso.

Después se aplican las reglas del recurso (estado del pedido, ventana del canal, autoría de una nota), que no cambian.

- Perfil, permiso, efecto o alcance desconocido o ilegible → denegado.
- `asignados` y `equipo` están reservados: la API responde 422 al intentar guardarlos y el evaluador deniega si los encuentra. Nunca se interpretan como `todos`.
- La validación es del servidor, en cada petición. La UI solo oculta.
- Respuestas: 401 sin sesión, 403 `forbidden` sin permiso, 404 para módulo apagado o recurso de otra organización. Un 403 no produce efectos.
- Las respuestas filtran además los campos que el permiso no cubre (p. ej. abonos e importes para Bodega).

## 4. Perfiles

| Perfil | Naturaleza |
|---|---|
| Propietario [A] | Protegido por rol base `owner`. No editable, no clonable, no asignable como perfil, sin excepciones. |
| Admin, Supervisor, Vendedor, Bodega [A] | Predefinidos. [P] No se editan ni borran: se clonan. |
| Personalizados [A] | Clon de un perfil no protegido o combinación de permisos delegables. Nunca incluyen protegidos. |
| Sin asignar [A] | Estado, no perfil: sin permisos de negocio; solo ve un aviso y puede cerrar sesión. |

[P] Un perfil por membresía más excepciones individuales. No se componen varios perfiles.

Gestión:

- Solo el Propietario crea perfiles, asigna, cambia permisos y excepciones [A].
- Admin puede hacer **alta operativa** solo si el Propietario se lo delega a esa persona (excepción `equipo.alta`) [A]. [P] Solo asigna Vendedor o Bodega, y únicamente si no exceden sus propios permisos. No edita cuentas existentes, excepciones ni perfiles.
- Nadie cambia su propio perfil o excepciones. No hay autoelevación [A].
- Nunca queda la organización sin un `owner` válido: la comprobación y el cambio van en la misma transacción con bloqueo [A].
- El rol base `owner` no se concede ni se retira desde la UI de perfiles. Transferir la propiedad queda fuera de 2.1 (D-2).
- Alta: cuenta, membresía, perfil y auditoría deben quedar coherentes; si fallan, la cuenta queda sin asignar y se puede reintentar sin duplicar.

## 5. Revocación, tiempo real y superficies

| Superficie | Regla |
|---|---|
| Sesión de navegador | El cambio rige en la **siguiente petición**; no se cachean permisos en la sesión ni en la cookie. |
| SSE abierto | Antes de emitir cada evento y en cada latido (≤25 s) se revalida; si perdió el acceso se cierra la conexión. Cada tipo de evento exige su permiso. Se puede cachear en proceso solo con invalidación en la misma transacción de cambio. |
| API v1 | Cada petición: permiso de la ruta ∩ alcances de la llave o token. |
| MCP | `tools/list` muestra solo lo permitido en ese momento; `tools/call` vuelve a comprobar, aunque la lista ya se hubiera pedido. |
| OAuth | El consentimiento, el canje y el refresco no conceden más que lo vigente; el uso del token se comprueba de nuevo. |
| Bot (`/api/bot/*`) | Identidad de servicio separada (`BOT_API_KEY`), sin perfil de persona. Mantiene formas, códigos y límites actuales; no puede gestionar personas, perfiles ni configuración nueva. |
| Trabajo en segundo plano | Lo iniciado antes de revocar puede terminar (un envío ya aceptado); no se inicia trabajo nuevo a nombre de la persona. |

`/api/auth/organization/*` se cierra con lista de permitidos vacía salvo necesidad demostrada, y la creación de organizaciones se desactiva [P, requisito para cumplir §4].

## 6. Criterios de aceptación

| ID | Criterio |
|---|---|
| C10-01 | Una petición directa sin permiso recibe 403 y no cambia datos, aunque se manipule la UI. |
| C10-02 | Desconocido (permiso, perfil, rol, alcance) deniega. |
| C10-03 | Bandera u organización apagan el acceso aunque el perfil lo permita. |
| C10-04 | Una llave u OAuth nunca supera a la persona; si la persona pierde un permiso, la credencial también en la siguiente petición. |
| C10-05 | Solo el Propietario gestiona perfiles; ni Admin ni un personalizado consiguen permisos protegidos por clon, excepción, alta o ruta de Better Auth. |
| C10-06 | No se puede perder el último Propietario, tampoco con dos peticiones simultáneas. |
| C10-07 | Vendedor no cambia precios, IVA ni existencias, no exporta, no ve resultados globales, no configura y no anula abonos. |
| C10-08 | Bodega no recibe conversaciones, importes, abonos ni datos de contacto que el envío no necesite, por ruta, SSE, API v1 o MCP. |
| C10-09 | Un SSE abierto no entrega ningún evento posterior a la revocación y se cierra. |
| C10-10 | Cada cambio de perfil o excepción y cada acción sensible queda auditado sin PII ni secretos. |
| C10-11 | Migrar dos veces da el mismo resultado; nadie gana permisos; los casos ambiguos quedan sin asignar y visibles. |
| C10-12 | El dominio pasa sus pruebas con el proveedor de identidad sustituido. |

## 7. Decisiones antes del código

| ID | Decisión | Default propuesto [P] | Bloquea |
|---|---|---|---|
| D-1 | Celdas [P] de la [matriz](matriz-permisos.md#2-matriz-por-perfil) | **Resuelta:** defaults propuestos sin ampliar lo actual | — |
| D-2 | ¿Varios propietarios o transferencia? | **Resuelta:** se conservan los existentes; sin alta ni transferencia | — |
| D-3 | ¿Qué conserva un miembro actual en stock, precios, exportar, importar contactos y resultados? | [Perfil transitorio](compatibilidad.md#2-correspondencia-de-usuarios) | 2.1.4 |
| D-4 | Rol compuesto, desconocido o filas que discrepan | **Abierta** (ver abajo) | 2.1.4 y publicación |
| D-5 | Datos anómalos: varias organizaciones o ningún `owner` | **Abierta** (ver abajo); hoy solo se diagnostica | 2.1.4 |
| D-6 | ¿Bandera de despliegue para aplicar permisos? | No; se activa con la versión y se prueba antes | 2.1.5 |
| D-7 | Retención y consulta de auditoría | Sin purga automática; solo Propietario | 2.1.4 |
| D-8 | Campos mínimos de envío para Bodega | Nombre del destinatario, dirección de entrega, teléfono, folio, artículos, cantidades y fechas | 2.1.7 |
| D-9 | ¿Se puede cerrar el plugin HTTP de organización? | **Aplicada en la rama:** todo `/organization/*` responde 404; reversible | — |
| D-10 | ¿Un clon o personalizado puede anular abonos? | **Abierta** (ver abajo); hoy no | 2.1.8 |

### D-4 · Roles ilegibles

En la rama un rol ilegible no concede nada (instrucción de QA). En `main` quien lo tiene actúa como miembro, así que **publicar le quitaría el acceso**, incluido a un `owner,admin`, que no cuenta como propietario exacto. La aplicación no escribe esos valores; no se revisaron instalaciones reales.

- a) Mantener sin acceso y corregir a mano antes de actualizar.
- b) Tratarlos como `member` hasta revisarlos (concede por un texto ilegible).
- c) No actualizar mientras el diagnóstico los encuentre.

Preguntas: ¿se acepta a) para publicar? Con `admin` + `member` repetidos, ¿`member` (actual) o sin acceso?

### D-5 · Datos anómalos

- a) Revisión manual con el diagnóstico antes de asignar (actual para la asignación).
- b) Además, impedir la actualización hasta corregir.

Preguntas: ¿quién corrige y con qué procedimiento? Mientras haya varias organizaciones, sesión, bot y OAuth siguen tomando la primera fila, como en `main`: ¿se acepta hasta la revisión?

### D-10 · `abonos.anular` en perfiles no predefinidos

El contrato decía que un personalizado combina permisos delegables y que clonar Admin es válido; a la vez, anular abonos es de dueño o admin (PROV-02) y del Supervisor solo con habilitación explícita. Un clon permitía saltarse el límite de Vendedor y Bodega. Hasta decidir, ningún personalizado lo recibe: ni al clonar, ni por concesión, ni por excepción. Opciones: a) mantenerlo; b) permitirlo en clones de Admin; c) permitir que el Propietario lo conceda a cualquier personalizado.

Fuera de alcance: alcances Asignados/Equipo, equipos, proveedor de identidad propio, invitaciones por correo, permisos para costos, devoluciones y campañas (se añadirán al catálogo cuando existan esas funciones).
