# Spec 098 — Permisos por perfiles

**Carril:** ciclo completo (modelo de datos y contratos publicados). **Estado:** la
tanda 5A cablea 2.1.5–2.1.7 sobre `b180669`, usando el motor y la
migración preparados en las tandas anteriores. **No publicada.** Ver
[ficha de integración](../../docs/contratos/issue-14/ramas/permisos.md#tanda-5a--cableado-215217)
y [tareas](tasks.md).

La sesión, API v1, MCP, OAuth, páginas, navegación y SSE consultan acceso vigente.
Bodega opera envíos y existencias sin recibir cobros, chats ni fichas de contactos;
los filtros financieros tampoco son una vía para deducirlos. Una instalación nueva
aplica la política con el primer owner; en una previa hay compatibilidad hasta
aplicar la migración y aprobar expresamente la política completa en Equipo.
La confirmación histórica, meramente informativa, no activa nada.

D-4/D-5/D-10 pendientes: no se activa una migración ambigua ni se elige un tenant
por orden, y no se extiende anulación de abonos ni gestión de equipo más allá de las
guardas de sus servicios. No se cambia la lógica de devoluciones, cobros, entrega ni
impuestos. Quedan verificación integral, reversión y auditoría de acciones sensibles.

Comportamiento, reglas y criterios C10-01–12: [contrato v1](../../docs/contratos/permisos/contrato-v1.md). Aquí solo se ordenan como historias y requisitos.

## Problema

Cualquier persona del equipo puede hoy cambiar configuración, precios y existencias y exportar datos. El negocio necesita decidir qué hace cada quien y poder comprobarlo.

## Historias

1. **P1 · Restringir al equipo.** Como propietario asigno Vendedor o Bodega y esa persona no puede exceder su perfil ni con peticiones directas. *Prueba:* C10-01, 02, 07, 08.
2. **P1 · Actualizar sin parar de vender.** Como negocio instalado actualizo y el equipo sigue atendiendo, sin conservar configuración sensible, y veo qué revisar. *Prueba:* C10-11.
3. **P1 · Cortar acceso.** Retiro un permiso y deja de valer en sesión, tiempo real, API, MCP y OAuth. *Prueba:* C10-04, 09.
4. **P2 · Ajustar a una persona.** Clono un perfil o pongo una excepción heredar/permitir/denegar sin poder crear privilegios protegidos. *Prueba:* C10-05, 06.
5. **P2 · Saber qué cambió.** Consulto la auditoría sin datos personales. *Prueba:* C10-10.

## Requisitos

- **RF-01** Evaluador único en servidor según contrato §3.
- **RF-02** Perfiles y gestión según contrato §4 y [matriz](../../docs/contratos/permisos/matriz-permisos.md).
- **RF-03** Toda ruta, página, herramienta MCP y evento declara permiso o exención.
- **RF-04** Revocación según contrato §5.
- **RF-05** [Auditoría](../../docs/contratos/permisos/auditoria.md).
- **RF-06** [Migración y reversión](../../docs/contratos/permisos/compatibilidad.md).
- **RF-07** Identidad tras un puerto con pruebas de sustitución (contrato §2).
- **RF-08** `/api/bot/*` y webhooks sin cambios.

## Casos límite

Último propietario con cambios simultáneos; permiso retirado con la petición en curso; excepción sobre módulo apagado; perfil borrado con personas asignadas (se rechaza); perfil ilegible; llave creada por quien luego pierde permisos; filas de membresía repetidas; datos anómalos con varias organizaciones; alta que falla a medias.

## Éxito

Cero exportaciones de `route.ts` sin declaración; C10-01–12 con evidencia; instalación limpia y actualización verificadas; los cuatro gates en verde con banderas apagadas y encendidas.

## No se hace

Multi-tenant: una instalación es un negocio. Alcances Asignados/Equipo, proveedor de identidad propio, invitaciones por correo, transferencia de propiedad, habilitación del agente (2.2), permisos de funciones que aún no existen.

## Supuestos y decisiones abiertas

D-1 y D-2 resueltas y D-9 aplicada; D-3 a D-8 y D-10 abiertas en el [contrato](../../docs/contratos/permisos/contrato-v1.md#7-decisiones-antes-del-código). En la tanda 3A no se resuelve automáticamente ninguna: D-3 usa el default propuesto solo al aplicar de forma explícita; D-4 deja roles ilegibles bloqueados con motivo; D-5 no asigna con varias organizaciones o sin propietario; D-10 impide que personalizados, Vendedor o Bodega reciban `abonos.anular`. D-7 mantiene la auditoría sin purga automática.

## Dependencias entre permisos (#14)

Un permiso no surte efecto si a la persona le falta su requisito (perfil, excepciones y módulos). Se evalúa en el servidor (`evaluar()`, motivo `requisito_ausente`), solo recorta y no pide alcances extra a las llaves. El propietario no cambia. La tabla vive en `requiere` (`src/lib/permisos/catalogo.ts`) y en la [matriz](../../docs/contratos/permisos/matriz-permisos.md). No se escriben excepciones en cascada: denegar «ver» suspende lo dependiente y devolverlo lo restaura.

- Crear o editar un perfil personalizado sin sus requisitos responde 422 `perfil_invalido`.
- `POST /api/settings/team/permisos/miembros/:id/excepciones` guarda varias excepciones de forma atómica (solo Propietario, no a sí mismo); rechaza una «permitir» nueva sin requisito (422 `requisito_ausente`) y responde 409 `persona_cambiada` si la persona cambió. El `PUT` se conserva.

**Compatibilidad:** sin migración. Un perfil personalizado ya guardado sin «ver» sigue cargando pero **pierde lo dependiente** hasta corregirlo. Los predefinidos y «Equipo (transitorio)» no pierden nada.

## Alta de cuentas por Admin (26/12/2026, aprobado)

Sustituye la delegación por persona: Admin trae `equipo.alta`, retirable por excepción; nadie más puede tenerla. Admin crea solo Vendedor o Bodega; el propietario, cualquier perfil, y en la pantalla siempre lo elige. Con política aplicada el perfil es obligatorio (422 `perfil_obligatorio`). `GET /api/settings/team` añade `alta` (perfiles que se pueden asignar, o null). Pruebas: `tests/unit/permisos-alta-postgres.test.ts`.

## Enmienda — precios en CSV

El catálogo y el respaldo de inventario en CSV exigen, además de
`datos.exportar` e `inventario.ver`, poder ver precios (`pedidos.ver` o
`inventario.precios`), igual que la pantalla. No llevan costos.
