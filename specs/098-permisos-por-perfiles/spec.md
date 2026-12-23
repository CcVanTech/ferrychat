# Spec 098 — Permisos por perfiles

**Carril:** ciclo completo (modelo de datos y contratos publicados). **Estado:** integración parcial en la tanda 1 (`660f8cb`: motor, puerto, diagnóstico, esquema y migraciones), tanda 3A (2.1.4: migración con preflight diagnóstico por defecto y aplicación transaccional; gestión owner-only de perfiles/excepciones/revisión/consulta de auditoría en servidor, rutas nuevas y pantalla de equipo) y 2.1.5 preparatorio (cargador de permisos efectivos por petición sin caché, contexto validado, módulos y recorte de credencial; vista previa owner-only marcada como prevista; aviso persistente de que las reglas aún no controlan operaciones comerciales). **Ninguna ruta de negocio aplica aún los permisos**; los accesos de producción no cambian y los cambios activos de rutas/identidad quedan pendientes de D-4/D-5/D-10. **Fecha:** 2026-12-23. **Base:** `350dd72` (tanda 3A sobre `0390a0e`).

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
