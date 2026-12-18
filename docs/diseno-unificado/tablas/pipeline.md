# Pipeline FERRYCHAT: propuesta mix (para aprobar; nada programado)
Maqueta: `pipeline.png` (datos ficticios, solo PC)

| Zona | Viene de Vocero | Viene de Carlos | Se descarta |
|---|---|---|---|
| Tablero | 6 etapas con color, total por etapa, buscador, filtro de pago, abono/deuda en la tarjeta | Arrastrar tarjetas, etapas editables, «sin monto», prioridad | Etapas fijas sin edición; «Laboratorio» en la tarjeta |
| Oportunidad | Cobro, saldo, recordatorio, nuevo pedido | Panel lateral, historial de etapas, motivo de pérdida, abrir chat, un trato por cliente | Eliminar trato desde la tarjeta; varios tratos por cliente; aviso «recordatorio enviado» simulado |
| Promociones | Código, red social, % o $, productos, pausar, copiar, editar, eliminar, usos | — | — |
| Resultados | Métricas por etapa y canjes por código | Pantalla Resultados (periodo) y origen por anuncio | Métricas repetidas en dos sitios |

## Necesita base de datos nueva
- Códigos de promoción (red, tipo, valor, productos, vigencia, límite, estado).
- Código y descuento guardados en el pedido; conteo de usos.
- Origen del cliente en el contacto (lo de anuncios ya existe).
- Recordatorio de cobro. Enviarlo por WhatsApp exige una plantilla aprobada por Meta.

## Ya existe en Carlos
Etapas, trato con monto y prioridad, historial de etapas y motivo de pérdida. Abonos y saldo ya están hechos en la rama nuestra.

## Cuadre con lo aprobado
Promociones en Pipeline › Promociones; un código por pedido, antes del IVA; alerta de saldo en la barra superior; origen Facebook/Instagram/WhatsApp/TikTok como en Contactos.
