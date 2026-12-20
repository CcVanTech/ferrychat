import { describe, expect, it } from "vitest";
import { ETIQUETA_ORIGEN, ORIGENES_CONTACTO, esOrigenContacto, origenDeUrlDeAnuncio, origenPrellenado } from "@/lib/origen-contacto";
import { AvisoModoPrueba } from "@/components/avisos/modo-prueba";

describe("087 origen del cliente (PROV-04)", () => {
  it("la lista cerrada y sus etiquetas", () => {
    expect([...ORIGENES_CONTACTO]).toEqual(["instagram", "facebook", "tiktok", "whatsapp", "otro"]);
    expect(Object.keys(ETIQUETA_ORIGEN).sort()).toEqual([...ORIGENES_CONTACTO].sort());
    expect(esOrigenContacto("facebook")).toBe(true);
    expect(esOrigenContacto("myspace")).toBe(false);
    expect(esOrigenContacto(null)).toBe(false);
  });
  it("sin anuncio el origen sale del canal (Messenger es Facebook)", () => {
    expect(origenPrellenado({ canal: "whatsapp" })).toBe("whatsapp");
    expect(origenPrellenado({ canal: "instagram" })).toBe("instagram");
    expect(origenPrellenado({ canal: "messenger" })).toBe("facebook");
    expect(origenPrellenado({ canal: "tiktok" })).toBe("tiktok");
  });
  it("con un anuncio de Meta/Instagram gana la red del anuncio", () => {
    expect(origenPrellenado({ canal: "whatsapp", anuncioUrl: "https://www.instagram.com/p/abc" })).toBe("instagram");
    expect(origenPrellenado({ canal: "whatsapp", anuncioUrl: "https://fb.me/xyz" })).toBe("facebook");
    expect(origenPrellenado({ canal: "whatsapp", anuncioUrl: "https://m.facebook.com/ads/1" })).toBe("facebook");
  });
  it("una URL ajena, rota o parecida no cambia el origen del canal", () => {
    for (const url of ["https://notinstagram.com/x", "https://instagram.com.evil.io/x", "no es url", "", null, undefined]) {
      expect(origenDeUrlDeAnuncio(url)).toBeNull();
      expect(origenPrellenado({ canal: "whatsapp", anuncioUrl: url })).toBe("whatsapp");
    }
  });
});

describe("087 aviso «Modo de prueba»", () => {
  it("solo se pinta con los mocks activos", () => {
    expect(AvisoModoPrueba({ activo: false })).toBeNull();
    expect(AvisoModoPrueba({ activo: true })).not.toBeNull();
  });
});
