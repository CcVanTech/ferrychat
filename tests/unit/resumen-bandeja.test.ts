import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  alPedirReconciliarResumen,
  marcarLeidoEnResumen,
  publicarResumen,
  reiniciarResumenParaPruebas,
  resumenVigente,
  type ResumenBandejaDto,
} from "@/lib/resumen-bandeja";
import { esperasDe } from "@/lib/esperando";
import { publicarParaEsperando } from "@/components/esperando/estado";

/** 113 — El resumen del menú y la forma reducida de «Esperando». */

const resumen = (): ResumenBandejaDto => ({
  noLeidos: 5,
  chatsSinLeer: 2,
  total: 10,
  porCanal: { whatsapp: 8, instagram: 2 },
  esperando: {
    total: 1,
    masAntiguoDesde: "2026-12-23T10:00:00.000Z",
    clientes: [
      {
        id: "cv_1",
        nombre: "Ana",
        desde: "2026-12-23T10:00:00.000Z",
        hasta: "2026-12-24T10:00:00.000Z",
      },
    ],
  },
});

describe("resumen compartido de la Bandeja", () => {
  beforeEach(() => {
    vi.stubGlobal("window", new EventTarget());
    reiniciarResumenParaPruebas();
  });
  afterEach(() => {
    reiniciarResumenParaPruebas();
    vi.unstubAllGlobals();
  });

  it("publica el resumen del servidor y conserva el último si no llega otro", () => {
    expect(resumenVigente()).toBeNull();
    publicarResumen(resumen());
    expect(resumenVigente()).toMatchObject({ noLeidos: 5, chatsSinLeer: 2, total: 10 });
    expect(resumenVigente()?.porCanal).toEqual({ whatsapp: 8, instagram: 2 });
  });

  it("marcar leído descuenta al momento, avisa para reconciliar y no resta dos veces", () => {
    publicarResumen(resumen());
    const reconciliar = vi.fn();
    const quitar = alPedirReconciliarResumen(reconciliar);
    marcarLeidoEnResumen("cv_1", 3);
    expect(resumenVigente()).toMatchObject({ noLeidos: 2, chatsSinLeer: 1 });
    expect(reconciliar).toHaveBeenCalledTimes(1);
    marcarLeidoEnResumen("cv_1", 3);
    expect(resumenVigente()).toMatchObject({ noLeidos: 2, chatsSinLeer: 1 });
    expect(reconciliar).toHaveBeenCalledTimes(1);
    marcarLeidoEnResumen("cv_2", 0);
    expect(resumenVigente()).toMatchObject({ noLeidos: 2, chatsSinLeer: 1 });
    quitar();
  });
});

describe("publicarParaEsperando acepta la forma reducida del resumen", () => {
  it("los clientes del resumen alimentan el cintillo y el aviso", () => {
    publicarParaEsperando(resumen().esperando.clientes);
    expect(esperasDe(resumen().esperando.clientes.map((c) => ({
      id: c.id,
      contact: { name: c.nombre },
      espera: { desde: c.desde, hasta: c.hasta },
    })), Date.parse("2026-12-23T10:30:00.000Z")).map((e) => e.id)).toEqual(["cv_1"]);
  });
});
