# 099 — Superficie interna de la tanda 5

- `GET /api/inventory/:id/impuestos`: sesión, `PEDIDOS`, artículo de la organización. Devuelve `zona`, `periodos`, `revision`. `PUT` (dueño/admin) sustituye la lista completa, con `revision` y una zona IANA explícita (o `null` si no se configura nada y aún no hay zona). Rechaza solapes y entradas inválidas (422) o revisión desactualizada (409).
- Detalle de pedido: `fiscal.preview` (borrador; `null` si es legado, o estado `bloqueada`/`revisable` con fotografía si se pudo estimar) y `fiscal.historial` (fotografías por confirmación; no calcula de nuevo). El detalle usa la misma instantánea lógica que la promoción.
- `POST /api/orders/:id/confirm`: `fiscalToken` aditivo; obligatorio solo con configuración explícita concordante. En caso de incoherencia, configuración incompleta o revisión vencida devuelve 409, no confirma y no deja efectos. `promoToken` sigue siendo independiente. El token no concede acceso ni sustituye sesión.
- Esta superficie no declara cumplimiento fiscal; los números estimados pueden diferir de los importes comerciales y no sustituyen el total a cobrar.
- Si la moneda de un borrador configurado difiere de la moneda actual del inventario, se pide un borrador nuevo: no se reasignan ni convierten importes.
