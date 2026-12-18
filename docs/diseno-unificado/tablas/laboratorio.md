# Laboratorio FERRYCHAT (segmentos + mensaje personalizado): propuesta para aprobar; nada programado
Maqueta: `laboratorio.png` (datos ficticios; todo SIMULADO)

| Zona | Viene de Vocero (demo) | Viene de Carlos | Qué falta |
|---|---|---|---|
| Segmentos | Lista de «secciones» con color, descripción y conteo; crear, editar, eliminar. Ej.: «Comprador decidido» | Nada equivalente (su «Laboratorio» es otra cosa, ver abajo) | Tabla de segmentos y campo «segmento» en el contacto |
| Clientes del segmento | Al elegir un segmento, lista con buscador, marcar todos/ninguno, mover un cliente de segmento | Contactos y etiquetas existentes | Mostrar por cliente si está dentro o fuera de las 24 h (el dato ya existe en la bandeja) |
| Mensaje | UN texto con variables `{nombre}`, `{primer_nombre}`, `{ciudad}`; vista previa por cliente; se envía uno por uno personalizado | Envío por WhatsApp con guardia de pruebas (no sale nada real) | Envío masivo individual con ritmo controlado; guardarlo en la conversación de cada cliente |
| Reglas de Meta | (La demo lo ignoraba: mandaba a todos igual) | Ventana de 24 h y plantillas ya modeladas | Dentro de 24 h: texto libre. Fuera: solo plantilla aprobada por Meta (se elige en pantalla). El resumen «5 dentro / 7 fuera» se ve antes de enviar |
| Historial | Mensajes enviados con fecha y destinatarios | — | Registro de envíos (quién, cuándo, con qué plantilla) |
| Prueba | — | Modo de prueba con simulador, nada llega a WhatsApp real | Banner «SIMULADO» y envío al simulador; el envío real exige que Christian y Carlos lo activen |

## Aviso de nombre
En el menú «Más» de Carlos ya existe «Laboratorio» (`/lab`): prueba al agente de IA con clientes inventados. No es esto. Opciones: (a) llamar a este «Laboratorio» y mover el de Carlos a «Agente › Pruebas» (el de Carlos queda oculto mientras la IA esté apagada); (b) llamarlo «Segmentos y mensajes». Pido elegir a Christian.

## Necesita base de datos nueva
- Segmentos (nombre, color, descripción) y el segmento del contacto.
- Envíos masivos (título, texto, segmento, plantilla, fecha) y destinatarios (estado: enviado / sin permiso / fuera de ventana).
- Si se envían plantillas: usar las de Meta ya sincronizadas (verificar con Carlos).

## Reglas
- Nada se programa hasta que Christian apruebe esta maqueta.
- Mensajes por WhatsApp, no correos. Sin Meta real en pruebas.
- Cuenta de WhatsApp nueva o muy usada: Meta limita envíos masivos y pausa números con quejas; se recomienda solo clientes que ya escribieron.
