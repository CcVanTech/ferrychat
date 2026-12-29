# Tareas 114

- [x] Regla pura, validación y pruebas de vigencia, empates y fechas.
- [x] Generar 0051 y verificar instalación y actualización desde 0050.
- [x] Servicio y rutas con permisos, idempotencia, simultaneidad y aislamiento. Probar que importar no genera ni revierte.
- [x] Ficha con estado, acciones e historial; comprobar uso, fallo y capturas a 1440 y 390 px.
- [x] Gates finales: tipos, lint, suite completa (2 workers), build y registro de resultados.

PostgreSQL 16.15 desechable: instalación completa sin eventos y actualización 0050 → 0051 con un contacto previo intacto; 7 pruebas de integración. En navegador, con una sesión real de prueba y `PEDIDOS=off`: alta, rechazo de fecha futura, baja, historial y retorno de foco en móvil. Las capturas no se versionan; la revisión estética queda pendiente.

Tipos, lint y build en verde. Suite unitaria: 3182 aprobadas, 26 omitidas por la configuración predeterminada (2 workers).
