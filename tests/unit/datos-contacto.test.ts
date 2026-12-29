import { describe, expect, it } from "vitest";
import { readImportFile, prepareImport } from "@/lib/contact-import";
import { contactosACsv } from "@/lib/contactos-csv";
import { avisoDeCedula, cedulaParaCsv, leerCedula, leerCorreo, telefonoParaCsv } from "@/lib/datos-contacto";

describe("133 — cédula/RUC", () => {
  it("admite 10 o 13 dígitos con separadores y rechaza lo demás", () => {
    expect(leerCedula("171003406-5")).toEqual({ ok: true, valor: "1710034065", completada: false });
    expect(leerCedula("1790012345 001")).toMatchObject({ valor: "1790012345001" });
    expect(leerCedula("")).toMatchObject({ valor: null });
    for (const malo of ["17100340651", "AB123456", "123"]) expect(leerCedula(malo)).toEqual({ ok: false, motivo: "formato" });
    expect(leerCedula("1,79001E+12")).toEqual({ ok: false, motivo: "cientifica" });
  });

  it("el verificador solo avisa, y solo en cédulas", () => {
    expect(avisoDeCedula("1710034065")).toBeNull();
    expect(avisoDeCedula("1710034060")).toMatch(/verificador/);
    expect(avisoDeCedula("1710034060001")).toBeNull();
    expect(leerCedula("1710034060")).toMatchObject({ ok: true });
  });

  it("repone el cero que Excel quita solo si el verificador lo confirma", () => {
    expect(leerCedula("102030400")).toEqual({ ok: true, valor: "0102030400", completada: true });
    expect(leerCedula("102030400001")).toMatchObject({ valor: "0102030400001" });
    expect(leerCedula("102030401")).toMatchObject({ ok: false });
  });

  it("valida el correo", () => {
    expect(leerCorreo(" ana@example.com ")).toEqual({ ok: true, valor: "ana@example.com" });
    expect(leerCorreo("ana@")).toEqual({ ok: false });
  });
});

describe("133 — CSV de contactos", () => {
  const contacto = {
    id: "ct_1", name: "=Ana; la \"jefa\"", phone: "593991234567",
    cedula: "0102030400", email: "ana@example.com", city: "Cuenca",
  };

  it("escribe lo que Excel deja como texto y protege contra fórmulas", () => {
    expect(telefonoParaCsv("593991234567")).toBe("593 99 123 4567");
    expect(cedulaParaCsv("0102030400")).toBe("010203040-0");
    expect(cedulaParaCsv("0102030400001")).toBe("010203040-0001");
    const csv = contactosACsv([contacto], true);
    expect(csv.startsWith("\uFEFFid;nombre;telefono;cedula;correo;ciudad\r\n")).toBe(true);
    expect(csv).toContain(`"'=Ana; la ""jefa""";593 99 123 4567;010203040-0;`);
  });

  it("sin permiso no existe la columna de cédula", () => {
    const csv = contactosACsv([contacto], false);
    expect(csv).toContain("telefono;correo;ciudad");
    expect(csv).not.toContain("010203040");
  });

  it("ida y vuelta: el importador recupera los mismos datos, también sin teléfono", () => {
    const sin = { ...contacto, id: "ct_2", name: "Sin número", phone: null, cedula: "1790012345001", city: null };
    const leido = readImportFile(contactosACsv([contacto, sin], true));
    if (!leido.ok) throw new Error(leido.error);
    expect(leido.problems).toEqual([]);
    expect(leido.avisos).toEqual([]);
    expect(leido.valid).toEqual([
      { id: "ct_1", line: 2, name: contacto.name, phone: "593991234567", cedula: "0102030400", email: "ana@example.com", city: "Cuenca" },
      { id: "ct_2", line: 3, name: "Sin número", phone: "", cedula: "1790012345001", email: "ana@example.com" },
    ]);
    // El servidor vuelve a pasar lo mismo.
    expect(prepareImport(leido.valid).valid).toEqual(leido.valid);
  });

  it("una celda mala no descarta el renglón", () => {
    const r = readImportFile("nombre;telefono;cedula;correo\nAna;593991234567;1,7E+12;mal@\n");
    if (!r.ok) throw new Error(r.error);
    expect(r.valid).toEqual([{ name: "Ana", phone: "593991234567" }]);
    expect(r.avisos).toHaveLength(2);
  });
});
