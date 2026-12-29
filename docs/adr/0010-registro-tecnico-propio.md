# 0010 — Registro técnico: módulo propio frente a pino

**Estado:** Propuesto

## Contexto

Los errores de Drizzle y de los proveedores llevan teléfonos, direcciones y tokens, y el servidor los imprimía enteros.

## Decisión

Un módulo propio, `src/lib/log-seguro.ts`, como única puerta a la consola: mensaje fijo, datos por lista permitida y errores reducidos a categoría. Formato de texto de una línea, igual en desarrollo y producción.

## Consecuencias

- Sin dependencias nuevas y sirve en servidor, edge y navegador. `pino` redacta por rutas conocidas (lista de lo prohibido); aquí se necesita lo contrario, y habría que escribir la misma capa encima.
- No hay JSON, niveles configurables ni transportes. Si hicieran falta, se cambia la escritura dentro del módulo sin tocar las llamadas.
- Se pierde el mensaje crudo de los errores: se diagnostica con código, estado y archivo:línea.
