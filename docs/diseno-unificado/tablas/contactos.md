# Contactos: propuesta mix (para aprobar; nada programado)
Maqueta: `contactos.png`

| Zona | De Vocero | De Carlos | Se descarta |
|---|---|---|---|
| Directorio | Cédula/RUC, ciudad, pedidos, búsqueda por cédula, nuevo contacto | Importar CSV, archivados, filtro por etapa, abrir chat | Clasificación por arquetipos del Laboratorio |
| Ficha | Direcciones múltiples con etiqueta y principal, correo, cobrar | Notas, teléfono de WhatsApp, archivar | Campos sueltos de una sola dirección |
| Historial de compras | Búsqueda por cliente/cédula/pedido/producto, pago y por enviar, cobrar | Pedidos y estados reales, abonos ya hechos | — |
| Histórico de ventas | Por cliente y por fecha, "Volver a hoy" | Resultados existentes (embudo, ventas) | — |
| Saldo y origen | — | Abonos/saldo (Fase 3b) | — |
Nuevo: chip de saldo en todo el directorio, filtro "Con saldo", origen del cliente y ventas por origen, exportar.

## Necesita base de datos nueva (tocar lo de Carlos; avisarle)
- Cédula/RUC, correo y ciudad en el contacto.
- Tabla de direcciones del contacto (la misma que la Bandeja).
- Origen del cliente (red social).
Ya existen en Carlos: nombre, teléfono, notas, archivado, etapa, pedidos y abonos. Saldo, historial e histórico salen de pedidos y abonos sin tabla nueva.

## Por confirmar
Son datos personales (cédula, direcciones): quién los ve y exporta. ¿Cédula obligatoria o opcional? (recomiendo opcional).
