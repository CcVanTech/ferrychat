# 101 — Navegación por áreas y camino al agente

- **Issue / criterios:** #14, integración transversal aprobada en la tanda 1.
- **Tipo:** spec ligera (registro de la integración; redactada el 2026-12-23 junto con la
  implementación). No toca modelo de datos ni contratos publicados.
- **Carril:** ligero (Principio VI).

## Problema

El menú mezclaba trabajo diario, operación comercial y administración, mostraba Agente y
Laboratorio aunque la IA del negocio estuviera apagada, y no ofrecía Campañas dentro de la app.
Quien administra también necesitaba un camino claro desde Ajustes para configurar y volver a
encender el agente aunque el grupo de IA esté oculto.

## Qué hace

Los menús de escritorio (lateral y barra superior) y el cajón móvil comparten un único modelo
(`appNavGroups`) con este orden y visibilidad:

| Grupo | Entradas |
|---|---|
| Operación | Bandeja, Contactos, Pipeline, Citas (solo con `AGENDA`) |
| Gestión comercial | Inventario y Pedidos (solo con `PEDIDOS`), Campañas (solo con simulación habilitada), Resultados |
| Inteligencia artificial | Agente y Laboratorio (solo con el interruptor real del agente encendido, resuelto por servidor) |
| Administración | Guía de inicio (solo si el rol puede configurar) y Ajustes al final |

- **Campañas** no depende de `PEDIDOS` ni del interruptor de IA; solo de `isMockEnabled()`.
- El grupo de IA aparece únicamente cuando `agent_profile.enabled` está encendido. No se
  confunde con tener proveedor de IA configurado ni con la pausa de una conversación concreta.
- No hay grupos vacíos ni entradas duplicadas; Ajustes cierra Administración y aparece una vez.
- En Ajustes, quien configura conserva los enlaces a **Agente** y **IA** aunque el grupo de IA
  esté oculto en el menú.
- Al alternar el interruptor del Agente, el layout se vuelve a resolver en servidor para que el
  menú refleje el estado sin recargar a mano.

## Criterios de aceptación

1. En escritorio lateral, barra superior y móvil el orden y las entradas visibles coinciden.
2. Con todo apagado y como miembro: Operación (Bandeja, Contactos, Pipeline), Gestión comercial
   (Resultados) y Administración (Ajustes).
3. `AGENDA` añade Citas al final de Operación; `PEDIDOS` añade Inventario y Pedidos antes de
   Campañas/Resultados; la simulación añade Campañas antes de Resultados.
4. Agente y Laboratorio desaparecen juntos si el interruptor real está apagado y aparecen si
   está encendido, aunque no haya proveedor de IA configurado o una conversación esté en pausa.
5. Guía de inicio solo aparece para owner/admin; Ajustes siempre es el último elemento y no se
   duplica en ningún menú.
6. Los contadores de Bandeja y de Pedidos con saldo se conservan; las rutas existentes siguen
   funcionando.
7. Desde Ajustes, owner/admin encuentran Agente e IA; al alternar el interruptor el menú se
   actualiza.

## Fuera de alcance

Cambiar permisos de rutas existentes, ocultar Agente/Laboratorio por rol, renombrar rutas,
reordenar enlaces dentro de Ajustes o alterar los contadores.
