# 114 — Consentimiento promocional y bajas

**Carril:** ciclo completo (modelo de datos) · **Base:** `f5eb994` · **Issue #14, paso 2.3:** [C11-07 y C11-09 parcial](../../docs/contratos/privacidad/contrato-v1.md), P11/P12 y prerrequisito de C14.

En la ficha del contacto, quien puede leer contactos ve «Sin registro», «Otorgado» o «Baja» y el historial. Quien puede editar registra la decisión explícita de la persona con fecha y origen; la nota es opcional y corta. El sistema añade el autor y la fecha de registro. Bodega no accede.

- No hay consentimiento por tener teléfono, historial de conversación o por importar. Reimportar no cambia la baja.
- Se usa la fecha de lo ocurrido, no la de registro. A igual instante gana la baja. Solo una aceptación explícita de fecha posterior la supera. Las fechas futuras se rechazan.
- Reenviar el mismo registro no duplica el historial; un intento de reutilizar su identificador con otros datos se rechaza.
- La evaluación para promociones devuelve verdadero solo para un otorgamiento vigente. No se conecta a las campañas.

**D-5 sigue abierta:** se exige registro manual de una decisión explícita, sin inferencia ni importación de consentimientos. No se certifica suficiencia legal de la evidencia. No se guardan documentos, datos sensibles ni ubicación; no hay cambios en borrado, exportación, anonimización, cifrado ni supresión tras borrado.
