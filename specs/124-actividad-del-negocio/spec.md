# 124 · Actividad del negocio

Carril: ciclo completo (amplía el contrato de auditoría). Aprobado por el dueño con la maqueta «1 · Línea de tiempo».

## Qué pide
El Propietario quiere ver quién hizo qué, desde Ajustes → Mi negocio → «Actividad» (`/settings/activity`).

## Criterios de aceptación
1. Solo el Propietario: menú, página y `GET /api/settings/activity` (guardia `auditoria.ver`, protegido). Otros: sin enlace, 404 en la página, 403 en la API.
2. Une estados y cambios de pedido, abonos (registro y anulación), movimientos de inventario, etapas, consentimientos y la auditoría de autorización, sin contar dos veces el mismo hecho.
3. Paginación por cursor (hora en microsegundos, fuente, id). Filtros en servidor y en la URL: persona, área, periodo en la zona del negocio, solo importantes, búsqueda.
4. No inventa: «No consta», «Sistema», «API» o «Agente de IA» solo cuando la fuente lo prueba. Antes/después solo si existen.
5. Nunca teléfono, correo, dirección, texto de mensajes, notas, motivos, referencias, llaves ni tokens. Un nombre que sea teléfono o correo sale enmascarado.
6. Equipo → Actividad usa los mismos componentes y servicio con el área Equipo fijada.
7. Los cambios sensibles dejan constancia en la misma transacción (ver contrato).
