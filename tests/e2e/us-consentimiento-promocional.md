# 114 — Ficha de consentimiento promocional

Con una instalación desechable, un contacto ficticio y una persona que puede editar Contactos:

1. Abrir **Contactos → nombre del contacto**. En **Promociones** aparece **Sin registro** y se indica que no se incluye en promociones. Repetir con `PEDIDOS` apagado.
2. Elegir **Registrar consentimiento**, indicar origen y hora de ayer, añadir una nota breve y guardar. Ver el estado **Consentimiento otorgado**. En **Historial**, verificar origen, fecha del hecho, autor, fecha de registro y nota.
3. Registrar una **baja** con fecha posterior o con la misma fecha y hora: se conserva la aceptación en el historial y el estado cambia a **Baja**. Recargar la ficha.
4. Intentar registrar una fecha futura: no se agrega ningún registro. Cancelar con Esc y verificar que el foco vuelve al botón. Confirmar el recorrido a 390 px sin desplazamiento horizontal.
5. Comprobar que un perfil de solo lectura no ve los botones y que Bodega recibe 403 en la ruta interna. Ver pruebas independientes de Postgres para los permisos, aislamiento, reintentos e importación.

No enviar mensajes ni conectar Campañas durante esta prueba.
