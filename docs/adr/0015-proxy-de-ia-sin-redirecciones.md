# 0015 — El proxy de IA no sigue redirecciones

- **Fecha:** 2026-12-30
- **Estado:** Propuesto
- **Decisores:** responsable del producto

## Contexto

`POST /api/bot/llm/{ruta}` (036) prometía devolver la respuesta del proveedor tal cual. `fetch` seguía las redirecciones antes de entregarla, con la llave del negocio en las del mismo origen: la llave acababa en una dirección que nadie escribió.

## Decisión

Las peticiones con la llave de IA no siguen redirecciones (301, 302, 303, 307, 308 con `Location`). El proxy responde `502 direccion_del_proveedor`. Es la única excepción al reenvío tal cual y sube el contrato del cerebro a 3.0.0.

## Alternativas consideradas

- **Seguirlas solo en el mismo origen** — la llave sigue yendo a una ruta no escrita, y el origen no basta tras un proxy compartido.
- **Seguirlas sin la llave** — el proveedor contestaría 401 y la llave quedaría pausada sin motivo.
- **Reenviar el 3xx al cerebro** — su SDK la seguiría contra una dirección ajena al CRM.

## Consecuencias

- Quien use una dirección que redirige debe escribir la final.
- El cuerpo del proveedor sigue llegando al cerebro tal cual en todo lo demás.
