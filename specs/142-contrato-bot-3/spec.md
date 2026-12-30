# 142 — Contrato del cerebro 3.0.0: el proxy de IA no redirige ni repite al proveedor

**Fecha:** 2026-12-30. **Carril:** ciclo completo (contrato publicado `/api/bot/*`). Sin migración.

Amplía [036](../036-un-solo-cerebro/spec.md) (proxy `/api/bot/llm`) y [137](../137-mcp-permisos-y-lecturas/spec.md) (llave de IA y destino). Decisión: [ADR-0015](../../docs/adr/0015-proxy-de-ia-sin-redirecciones.md).

## Historias

1. **P1.** Como dueño, quiero que la llave de IA no viaje a una dirección a la que el proveedor me redirija.
2. **P1.** Como dueño, quiero que lo que el proveedor conteste en un error no acabe en mis Ajustes, en los registros ni en la base: puede repetir secretos de una dirección guardada antes.
3. **P2.** Como quien escribe un cerebro, quiero saber qué cambió del contrato y en qué versión.

## Requisitos

- **RF-01** Ninguna petición con la llave de IA sigue una redirección. Redirección es 301, 302, 303, 307 o 308 **con `Location`**.
- **RF-02** En `POST /api/bot/llm/{ruta}` una redirección responde `502 {"error":{"code":"direccion_del_proveedor","message":…}}`, igual que una dirección guardada con usuario o contraseña. No se reenvía el `Location` ni el cuerpo, no hay segundo envío y la llave no se pausa.
- **RF-03** Todo lo demás pasa como antes, con su código y su cuerpo: incluidos 300, 304, 305 y un 301/302/303/307/308 sin `Location`.
- **RF-04** El contrato servido en `GET /api/bot/openapi.json` pasa a **3.0.0** y documenta la excepción. La versión del producto no cambia (3.0.0, sin publicar).
- **RF-05** Los errores de «Probar conexión», del adaptador (lo que guarda el Laboratorio) y el motivo de pausa son textos propios elegidos por el código. Nunca texto del proveedor.
- **RF-06** Un motivo guardado antes con texto del proveedor no se enseña: se enseña el propio según el estado.

## Fuera de alcance

El cuerpo que el proxy entrega **al cerebro** sigue siendo el del proveedor, tal cual (contrato de la 036): con una dirección heredada con secretos, un proveedor que la repita se la enseña a quien tiene `BOT_API_KEY`.

## Aceptación

`tests/unit/{ai-redirecciones,ai-errores-sin-secretos,ai-probe,ai-credentials,bot-llm-proxy,openapi}.test.ts`, guion `tests/e2e/us-bot-api.md` (51–56) y `scripts/e2e-bot-api.mjs`.
