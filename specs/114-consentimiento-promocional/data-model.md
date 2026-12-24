# Modelo 114 — Eventos de consentimiento

`contact_consent_event`: organización, contacto, finalidad fija `promocional`, estado `otorgado`/`retirado`, instante del hecho, origen cerrado (`whatsapp`, `otro_canal_escrito`, `llamada`, `presencial`, `formulario`), nota opcional (≤240 caracteres), ID de autor de la sesión, fecha de registro y clave de idempotencia UUID del envío.

Único por organización, contacto y clave; la misma petición devuelve el mismo evento, el uso con otros datos devuelve 409. Índice org-first para el historial; claves foráneas a organización y contacto, y bloqueo del contacto dentro de la misma organización en la transacción de alta. El identificador del autor se conserva como atribución si el usuario deja de existir. El borrado del contacto existente puede hacer cascada sobre sus eventos; no hay retención ni supresión tras ese borrado en esta entrega.

No se rellena ningún registro previo. La API rechaza fechas futuras; la regla pura descarta cualquier fecha posterior al instante evaluado. Entre hechos del mismo instante, `retirado` prevalece. Los duplicados semánticos de distintas acciones explícitas se conservan; ni el orden de inserción ni el autor deciden la vigencia.
