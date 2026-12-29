import { describe, expect, it } from "vitest";
import { readImportFile, prepareImport } from "@/lib/contact-import";
import { contactosACsv } from "@/lib/contactos-csv";
import { avisoDeCedula, buscaPorCedula, cedulaParaCsv, leerCedula, leerCorreo, telefonoParaCsv } from "@/lib/datos-contacto";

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

describe("133 — nombres que son el teléfono", () => {
  const base = { id: "ct_n", cedula: null, email: null, city: null };

  it("salen vacíos y se vuelven a aceptar sin avisos", () => {
    const csv = contactosACsv([
      { ...base, name: "593991234567", phone: "593991234567" },
      { ...base, id: "ct_mx", name: "+52 1 55 1234 5678", phone: "525512345678" },
    ], false);
    expect(csv).toContain("ct_n;;593 99 123 4567;");
    expect(csv).toContain("ct_mx;;525 51 234 5678;");
    const leido = readImportFile(csv);
    if (!leido.ok) throw new Error(leido.error);
    expect(leido.avisos).toEqual([]);
    expect(leido.valid.map((v) => v.name)).toEqual(["593991234567", "525512345678"]);
    expect(prepareImport(leido.valid).avisos).toEqual([]);
  });

  it("un número o notación científica en el nombre no es un nombre", () => {
    const r = readImportFile("id;nombre;telefono\nct_1;5,93991E+11;593 99 123 4567\nct_2;0991234567890;\nct_3;Casa 123;\n");
    if (!r.ok) throw new Error(r.error);
    expect(r.valid.map((v) => v.name)).toEqual(["593991234567", "", "Casa 123"]);
    expect(r.avisos.map((a) => a.line)).toEqual([2, 3]);
  });
});

describe("133 — una sola regla para buscar por cédula", () => {
  it("solo texto numérico de 3 o más", () => {
    for (const q of ["010", "010203040-0", "593 99"]) expect(buscaPorCedula(q), q).toBe(true);
    for (const q of ["01", "Casa 123", "ana", ""]) expect(buscaPorCedula(q), q).toBe(false);
  });
});
