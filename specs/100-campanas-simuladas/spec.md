# 100 — Campañas simuladas (prototipo e integración autenticada)

- **Issue / criterios:** #14, épica C01, C02, C12, C13 y C14.
- **Tipo:** spec ligera. No cambia el modelo de datos ni ningún contrato publicado.
- **Contrato:** [docs/contratos/campanas/contrato-v1.md](../../docs/contratos/campanas/contrato-v1.md).
- **Integración transversal:** [spec 101](../101-navegacion-por-areas/spec.md) (menú y ruta autenticada).

## Problema

El negocio quiere ver cómo serían las campañas comerciales antes de que exista un envío real, y
poder abrirlas desde la app sin mezclar los datos ficticios con el CRM real.

## Qué hace

- `/demo/campanas` sigue siendo el prototipo público e independiente, con datos ficticios.
- `/campaigns` es la misma simulación dentro de la app autenticada y su `AppShell`, reutilizando
  el prototipo sin duplicar el cascarón ni el selector de tema. No lee la base ni llama a la API.
- En ambos casos, solo existe con `WA_MOCK_ENABLED=true` fuera de producción; en otro caso 404.
- En el menú, **Campañas** (icono `Megaphone`) aparece en **Gestión comercial**, antes de
  Resultados, solo si la simulación está habilitada. Es independiente de `PEDIDOS` y del
  interruptor de IA.

Con datos ficticios: listar, crear y editar campañas; crear y editar audiencias manuales (un
contacto puede estar en varias); buscar por nombre, teléfono ficticio o ciudad, filtrar, marcar
y aplicar la inclusión de destinatarios sin duplicados; editar los segmentos desde el contacto;
redactar con `{{nombre}}`, `{{primer_nombre}}`, `{{ciudad}}` y `{{segmento}}`; previsualizar por
destinatario; aplicar consentimiento, baja, frecuencia y ventana de 24 h; confirmar una
simulación y consultarla en un historial local.

## Criterios de aceptación

1. Un contacto presente en dos audiencias elegidas aparece una vez.
2. Quien pidió la baja, no consintió o superó el tope queda excluido con motivo visible.
3. Fuera de 24 h se muestra la plantilla simulada o se omite, según la elección.
4. El texto del historial es idéntico al de la vista previa al confirmar.
5. Nada sale del navegador hacia Meta, la API del CRM ni terceros.
6. Sin `WA_MOCK_ENABLED=true`, o en producción, `/demo/campanas` y `/campaigns` responden 404, en `/campaigns` incluso antes de pedir sesión.
7. Marcar, cancelar o pulsar Escape no cambia destinatarios, audiencias, borrador ni filtros.
8. En las tarjetas, «⋮» y casilla comparten la esquina superior derecha; área de 44 px; tocar el
   cuerpo alterna una vez.
9. En escritorio se ven a la vez destinatarios y mensaje; a 320 y 390 px no hay desborde horizontal.
10. `/campaigns` exige sesión (sin ella va al login), se ve dentro del `AppShell` una sola vez y
    conserva la señal clara de simulación: sin envíos ni clientes reales.
11. La entrada de menú solo existe con la simulación habilitada; `Campañas` no aparece por tener
    `PEDIDOS` ni por tener IA encendida, y `Inventario`/`Pedidos` no dependen de Campañas.
12. El menú de escritorio (lateral y barra superior) y el cajón móvil comparten orden y
    visibilidad; `Ajustes` queda al final, una sola vez.

## Fuera de alcance

Envío real, persistencia en base de datos, permisos nuevos, plantillas aprobadas reales,
programación, costos, segmentos dinámicos, registro de bajas y borrado de audiencias o campañas.

## Alternativa descartada

Montar Campañas reales dentro de `(app)` con sesión y base de datos: exigía esquema y permisos
que hoy llevan otros equipos, y mezclaba datos reales con una maqueta. La integración actual
reutiliza el prototipo simulado y lo aísla tras la bandera de mocks.
