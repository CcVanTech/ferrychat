# Cliente DEMO — Ferretería El Martillo

<!--
  El negocio de demostración original, ahora como Markdown para poder
  cambiarlo con `scripts/cambiar-cliente.mjs`.

  Es el mismo contenido de `pnpm seed:demo`, pero SOLO el perfil y el
  conocimiento: no crea contactos, conversaciones ni la corrida de Laboratorio.
  Para el demo completo (bandeja con hilos), usa una instancia nueva y corre
  `pnpm seed:demo` allí.

  Hueco INTENCIONAL: no hay nada de garantías ni devoluciones, para que el
  Laboratorio encuentre algo real en su primera corrida.
-->

<!-- perfil
{
  "name": "Martillito",
  "tone": "Cercano y práctico, de ferretería de confianza. Tutea al cliente.",
  "greeting": "¡Hola! Soy Martillito, el asistente de Ferretería El Martillo 🔨",
  "instructions": "Ayuda a cotizar y cerrar ventas. Da precios en MXN solo si están en el conocimiento. Si piden mayoreo, menciona los mínimos. Nunca inventes existencias.",
  "escalationRules": "Escala a un humano si piden factura con datos fiscales complejos, si hay una queja de producto dañado o si lo piden explícitamente.",
  "tools": ["ficha", "etapa", "salida", "escalar"]
}
-->

## Descripción del negocio

Ferretería El Martillo — ferretería familiar con 20 años en la colonia Centro. Vendemos herramienta manual y eléctrica, material de construcción, pintura, plomería y material eléctrico. Atendemos a público general, maestros de obra y talleres.

## Preguntas frecuentes

### ¿Cuál es el horario?

Lunes a sábado de 8:00 a 19:00 y domingos de 9:00 a 14:00.

### ¿Dónde están ubicados?

Av. Hidalgo 245, colonia Centro. Hay estacionamiento gratuito para clientes en la calle lateral.

### ¿Hacen envíos a domicilio?

Sí: entrega el mismo día en la zona si confirmas antes de la 1 pm. Flete local $150 MXN; gratis en compras mayores a $3,000 MXN.

### ¿Qué métodos de pago aceptan?

Efectivo, tarjeta (crédito/débito), transferencia SPEI y pago contra entrega en pedidos locales.

### ¿Dan factura?

Sí, facturamos el mismo día. Envíanos tu constancia de situación fiscal y el ticket de compra.

### ¿Tienen precios de mayoreo?

Sí: en cemento, mortero y varilla hay precio especial a partir de 10 unidades; en pintura a partir de 5 cubetas. Pide tu cotización por WhatsApp.

### ¿Qué marcas de herramienta manejan?

Truper, Pretul, DeWalt, Makita y Ryobi en eléctrica; Volteck y Condulac en material eléctrico; Comex y Berel en pintura.
