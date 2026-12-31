import { cedulaParaCsv, nombreEsElTelefono, telefonoParaCsv } from "@/lib/datos-contacto";
import { armarCsv, filaCsv } from "@/lib/inventario-csv";

/** 133 — El CSV de contactos: el importador reconoce estas columnas. PURO. */

export type ContactoCsv = {
  id: string; name: string; phone: string | null;
  cedula: string | null; email: string | null; city: string | null;
};

/** Sin permiso de ver la cédula, la columna no existe. */
export function contactosACsv(contactos: ContactoCsv[], conCedula: boolean): string {
  return armarCsv(
    ["id", "nombre", "telefono", ...(conCedula ? ["cedula"] : []), "correo", "ciudad"],
    contactos.map((c) => filaCsv([
      c.id,
      // El nombre que es el teléfono sale vacío: Excel lo volvería `5,93991E+11`.
      c.phone && nombreEsElTelefono(c.name, c.phone) ? "" : c.name,
      c.phone ? telefonoParaCsv(c.phone) : "",
      ...(conCedula ? [c.cedula ? cedulaParaCsv(c.cedula) : ""] : []),
      c.email,
      c.city,
    ]))
  );
}
