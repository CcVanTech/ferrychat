import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ICONOS_DE_GRUPO, TituloDeGrupo } from "@/components/settings/settings-nav";
import {
  appNavGroups,
  isNavActive,
  SETTINGS_ITEM,
  settingsSections,
} from "@/lib/nav";
import { PERMISOS } from "@/lib/permisos/catalogo";

/**
 * #87 — El menú agrupado y Ajustes en tres secciones. Lo que aparece y lo
 * que no lo deciden las banderas (`AGENDA`, `CHANNELS`, `ATRIBUCION`,
 * `PEDIDOS`, mocks de Campañas), el interruptor real del agente y el rol;
 * aquí se afirma sobre el modelo, sin dibujar nada.
 */

const labels = (groups: { items: { label: string }[] }[]) =>
  groups.map((g) => g.items.map((i) => i.label));

const hrefs = (groups: { items: { href: string }[] }[]) =>
  groups.flatMap((g) => g.items.map((i) => i.href));

describe("menú agrupado", () => {
  it("por defecto, sin IA ni flags, muestra Operación, Gestión comercial y Administración", () => {
    const groups = appNavGroups({ role: "member" });
    expect(groups.map((g) => g.title)).toEqual([
      "Operación",
      "Gestión comercial",
      "Administración",
    ]);
    expect(labels(groups)).toEqual([
      ["Bandeja", "Contactos", "Pipeline"],
      ["Resultados"],
      ["Ajustes"],
    ]);
  });

  it("todas las combinaciones de flags, IA y rol dejan grupos con entradas", () => {
    for (const agenda of [false, true]) {
      for (const pedidos of [false, true]) {
        for (const campanas of [false, true]) {
          for (const agente of [false, true]) {
            for (const role of ["owner", "admin", "member", null]) {
              const groups = appNavGroups({ agenda, pedidos, campanas, agente, role });
              expect(groups.length).toBeGreaterThanOrEqual(3);
              expect(groups.every((g) => g.items.length > 0)).toBe(true);
              expect(groups.map((g) => g.title)).not.toContain(undefined);
              // La IA solo aparece con el interruptor real encendido.
              expect(groups.some((g) => g.title === "Inteligencia artificial")).toBe(agente);
              // Campañas es independiente de PEDIDOS y de IA.
              expect(hrefs(groups).includes("/campaigns")).toBe(campanas);
              expect(hrefs(groups).includes("/agent")).toBe(agente);
              expect(hrefs(groups).includes("/lab")).toBe(agente);
              // Nada duplicado.
              const todos = hrefs(groups);
              expect(new Set(todos).size).toBe(todos.length);
              // Ajustes siempre al final y una sola vez.
              expect(todos.at(-1)).toBe("/settings");
              expect(todos.filter((h) => h === "/settings")).toHaveLength(1);
            }
          }
        }
      }
    }
  });

  it("AGENDA añade Citas al final de Operación", () => {
    const [operacion] = appNavGroups({ agenda: true, role: "member" });
    expect(operacion!.items.map((i) => i.label)).toEqual([
      "Bandeja",
      "Contactos",
      "Pipeline",
      "Citas",
    ]);
    expect(operacion!.items.at(-1)!.href).toBe("/bookings");
  });

  it("PEDIDOS añade Inventario, Pedidos y Promociones antes de Resultados", () => {
    const sin = appNavGroups({ role: "member" });
    expect(hrefs(sin)).not.toContain("/inventory");
    expect(hrefs(sin)).not.toContain("/orders");
    expect(hrefs(sin)).not.toContain("/promotions");

    const con = appNavGroups({ pedidos: true, role: "member" });
    const comercial = con.find((g) => g.title === "Gestión comercial")!;
    expect(comercial.items.map((i) => i.label)).toEqual([
      "Inventario",
      "Pedidos",
      "Promociones",
      "Resultados",
    ]);
    expect(comercial.items.find((i) => i.href === "/orders")?.badge).toBe("saldos");
    expect(comercial.items.find((i) => i.href === "/promotions")).toMatchObject({
      label: "Promociones",
    });
    expect(comercial.items.find((i) => i.href === "/promotions")?.icon).toBeDefined();
  });

  it("Promociones exige promociones.aplicar cuando hay permisos efectivos; sin política basta PEDIDOS", () => {
    const sinPermiso = PERMISOS.filter((p) => p !== "promociones.aplicar");
    expect(hrefs(appNavGroups({ pedidos: true, permisos: sinPermiso }))).not.toContain("/promotions");
    expect(hrefs(appNavGroups({ pedidos: true, permisos: PERMISOS }))).toContain("/promotions");
    // Sin permisos efectivos (legado) el ítem sigue visible con PEDIDOS.
    expect(hrefs(appNavGroups({ pedidos: true, role: "member" }))).toContain("/promotions");
    // Sin PEDIDOS no aparece ni con todos los permisos.
    expect(hrefs(appNavGroups({ permisos: PERMISOS }))).not.toContain("/promotions");
  });

  it("Campañas va en Gestión comercial antes de Resultados, aunque PEDIDOS e IA estén apagados", () => {
    const groups = appNavGroups({ campanas: true, role: "member" });
    const comercial = groups.find((g) => g.title === "Gestión comercial")!;
    expect(comercial.items.map((i) => i.label)).toEqual(["Campañas", "Resultados"]);
    expect(comercial.items[0]).toMatchObject({ href: "/campaigns", label: "Campañas" });
    expect(comercial.items[0]!.icon).toBeDefined();
    expect(groups.flatMap((g) => g.items).map((i) => i.href)).not.toContain("/agent");
    // También se admite el sinónimo puro `simulacion`.
    expect(hrefs(appNavGroups({ simulacion: true }))).toContain("/campaigns");
  });

  it("con PEDIDOS y Campañas: Inventario, Pedidos, Promociones, Campañas y Resultados, en ese orden", () => {
    const comercial = appNavGroups({ pedidos: true, campanas: true }).find(
      (g) => g.title === "Gestión comercial"
    )!;
    expect(comercial.items.map((i) => i.label)).toEqual([
      "Inventario",
      "Pedidos",
      "Promociones",
      "Campañas",
      "Resultados",
    ]);
  });

  it("2.2 — la IA solo aparece con el módulo activado y se ubica antes de Administración", () => {
    const sin = appNavGroups({ role: "owner" });
    expect(sin.map((g) => g.title)).not.toContain("Inteligencia artificial");
    expect(hrefs(sin)).not.toContain("/agent");
    expect(hrefs(sin)).not.toContain("/lab");
    // Deshabilitado: Ajustes ni siquiera menciona Agente/IA.
    expect(settingsSections({ role: "owner" }).find((s) => s.title === "Agente")).toBeUndefined();

    const con = appNavGroups({ agente: true, role: "owner" });
    expect(con.map((g) => g.title)).toEqual([
      "Operación",
      "Gestión comercial",
      "Inteligencia artificial",
      "Administración",
    ]);
    expect(con[2]!.items.map((i) => i.label)).toEqual(["Agente", "Laboratorio"]);
    expect(con.at(-1)!.items.map((i) => i.label)).toEqual(["Guía de inicio", "Ajustes"]);
    expect(settingsSections({ role: "owner", agente: true }).find((s) => s.title === "Agente")?.links)
      .toContainEqual({ href: "/agent", label: "Agente" });
    // El alias `ia` es equivalente.
    expect(hrefs(appNavGroups({ ia: true }))).toContain("/agent");
  });

  it("la guía de inicio solo la ve quien configura y con el módulo de IA activado; Ajustes al final para todos", () => {
    for (const role of ["owner", "admin"]) {
      const sinIa = appNavGroups({ role }).at(-1)!;
      expect(sinIa.items.map((i) => i.href)).toEqual(["/settings"]);
      const conIa = appNavGroups({ role, agente: true }).at(-1)!;
      expect(conIa.items).toEqual([
        expect.objectContaining({ href: "/onboarding", label: "Guía de inicio" }),
        SETTINGS_ITEM,
      ]);
    }
    for (const role of ["member", null, undefined]) {
      const admin = appNavGroups({ role, agente: true }).at(-1)!;
      expect(admin.items.map((i) => i.href)).toEqual(["/settings"]);
      expect(admin.items.map((i) => i.label)).not.toContain("Guía de inicio");
    }
    expect(SETTINGS_ITEM).toMatchObject({ href: "/settings", label: "Ajustes" });
  });

  it("contadores: solo Bandeja y Pedidos llevan insignia", () => {
    const todos = appNavGroups({ agenda: true, pedidos: true, campanas: true, agente: true, role: "owner" })
      .flatMap((g) => g.items);
    expect(todos.filter((i) => i.badge).map((i) => [i.href, i.badge])).toEqual([
      ["/inbox", true],
      ["/orders", "saldos"],
    ]);
    // Cada entrada trae su icono: el renglón lo pinta sin condicionar.
    for (const item of [...todos, SETTINGS_ITEM]) expect(item.icon).toBeDefined();
  });

  it("todas las combinaciones con todo encendido respetan el orden completo", () => {
    const groups = appNavGroups({
      agenda: true,
      pedidos: true,
      campanas: true,
      agente: true,
      role: "owner",
    });
    expect(groups.map((g) => g.title)).toEqual([
      "Operación",
      "Gestión comercial",
      "Inteligencia artificial",
      "Administración",
    ]);
    expect(labels(groups)).toEqual([
      ["Bandeja", "Contactos", "Pipeline", "Citas"],
      ["Inventario", "Pedidos", "Promociones", "Campañas", "Resultados"],
      ["Agente", "Laboratorio"],
      ["Guía de inicio", "Ajustes"],
    ]);
  });

  it("una ruta hija activa su entrada, y /settings no activa nada más", () => {
    expect(isNavActive("/inbox/cv_123", "/inbox")).toBe(true);
    expect(isNavActive("/inbox", "/inbox")).toBe(true);
    expect(isNavActive("/inboxes", "/inbox")).toBe(false);
    expect(isNavActive("/campaigns/cmp_1", "/campaigns")).toBe(true);
    expect(isNavActive("/settings/ai", "/settings")).toBe(true);
    expect(isNavActive("/settings/ai", "/agent")).toBe(false);
  });
});

describe("ajustes por grupos", () => {
  const links = (s: { title: string; links: { label: string }[] }[]) =>
    Object.fromEntries(s.map((x) => [x.title, x.links.map((l) => l.label)]));

  it("2.2 — con el módulo deshabilitado no hay sección Agente; con el módulo activado sigue la sección", () => {
    const sections = settingsSections({});
    expect(sections.map((s) => s.title)).toEqual(["Canales", "Mi negocio", "Mensajes", "Mi cuenta"]);
    expect(links(sections)).toEqual({
      Canales: ["WhatsApp"],
      "Mi negocio": ["Marca", "Zona horaria", "Equipo"],
      Mensajes: ["Plantillas", "Respuestas rápidas"],
      "Mi cuenta": ["Apariencia", "Contraseña"],
    });
  });

  it("2.2 — activado, quien configura ve Agente e IA; un miembro solo IA", () => {
    for (const role of ["owner", "admin"]) {
      const agente = settingsSections({ role, agente: true }).find((s) => s.title === "Agente")!;
      expect(agente.links.map((l) => l.href)).toEqual(["/agent", "/settings/ai"]);
    }
    for (const role of ["member", null, undefined]) {
      const agente = settingsSections({ role, agente: true }).find((s) => s.title === "Agente")!;
      expect(agente.links.map((l) => l.href)).toEqual(["/settings/ai"]);
    }
    expect(settingsSections({ configura: true, agente: true }).find((s) => s.title === "Agente")?.links[0])
      .toEqual({ href: "/agent", label: "Agente" });
  });

  it("2.2 — habilitado sin activar: solo el responsable ve el camino a activar", () => {
    expect(settingsSections({ activarAgente: true, role: "owner" })).toEqual([
      { title: "Canales", links: [{ href: "/settings/whatsapp", label: "WhatsApp" }] },
      { title: "Agente", links: [{ href: "/settings/agent", label: "Activar agente" }] },
      {
        title: "Mi negocio",
        links: [
          { href: "/settings/branding", label: "Marca" },
          { href: "/settings/timezone", label: "Zona horaria" },
          { href: "/settings/team", label: "Equipo" },
          { href: "/settings/activity", label: "Actividad" },
        ],
      },
      {
        title: "Mensajes",
        links: [
          { href: "/settings/templates", label: "Plantillas" },
          { href: "/settings/quick-replies", label: "Respuestas rápidas" },
        ],
      },
      { title: "Mi cuenta", links: [
        { href: "/settings/appearance", label: "Apariencia" },
        { href: "/settings/password", label: "Contraseña" },
      ] },
    ]);
    // Sin ser responsable no se ofrece el enlace.
    expect(links(settingsSections({ activarAgente: true, role: "member" }))).not.toHaveProperty("Agente");
  });

  it("cada bandera añade su enlace en su sección y en ninguna otra", () => {
    // 023: con un canal social, "Estado" abre la sección.
    expect(links(settingsSections({ messenger: true }))).toEqual({
      Canales: ["Estado", "WhatsApp", "Messenger"],
      "Mi negocio": ["Marca", "Zona horaria", "Equipo"],
      Mensajes: ["Plantillas", "Respuestas rápidas"],
      "Mi cuenta": ["Apariencia", "Contraseña"],
    });
    expect(links(settingsSections({ instagram: true })).Canales).toEqual([
      "Estado",
      "WhatsApp",
      "Instagram",
    ]);
    expect(
      links(settingsSections({ instagram: true, messenger: true, tiktok: true })).Canales
    ).toEqual(["Estado", "WhatsApp", "Instagram", "Messenger", "TikTok"]);
    // 2.2 — Agenda sigue existiendo como módulo aparte aunque el agente no.
    expect(links(settingsSections({ agenda: true }))).toEqual({
      Canales: ["WhatsApp"],
      Agenda: ["Agenda"],
      "Mi negocio": ["Marca", "Zona horaria", "Equipo"],
      Mensajes: ["Plantillas", "Respuestas rápidas"],
      "Mi cuenta": ["Apariencia", "Contraseña"],
    });
    expect(links(settingsSections({ agenda: true, agente: true }))).toEqual({
      Canales: ["WhatsApp"],
      Agente: ["IA", "Agenda"],
      "Mi negocio": ["Marca", "Zona horaria", "Equipo"],
      Mensajes: ["Plantillas", "Respuestas rápidas"],
      "Mi cuenta": ["Apariencia", "Contraseña"],
    });
    expect(links(settingsSections({ atribucion: true })).Canales).toEqual(["WhatsApp", "Anuncios"]);
  });

  it("123 — pedidos, integraciones y orden de los grupos", () => {
    const todo = settingsSections({ agente: true, envios: true, pagos: true, api: true, role: "owner" });
    expect(todo.map((s) => s.title)).toEqual([
      "Canales", "Agente", "Mi negocio", "Mensajes", "Pedidos", "Integraciones", "Mi cuenta",
    ]);
    expect(links(todo)).toMatchObject({
      "Mi negocio": ["Empresa", "Marca", "Zona horaria", "Equipo", "Actividad"],
      Pedidos: ["Pagos", "Impresión"],
      Integraciones: ["API y MCP"],
    });
    expect(settingsSections({ permisos: [] }).every((s) => s.links.length > 0)).toBe(true);
  });

  it("con todo encendido, cada pantalla de Ajustes tiene exactamente un enlace", () => {
    const all = settingsSections({
      agenda: true,
      atribucion: true,
      instagram: true,
      messenger: true,
      tiktok: true,
      role: "owner",
      agente: true,
    })
      .flatMap((s) => s.links)
      .map((l) => l.href);
    expect(new Set(all).size).toBe(all.length);
    expect(all.sort()).toEqual(
      [
        "/settings/channels",
        "/settings/whatsapp",
        "/settings/instagram",
        "/settings/messenger",
        "/settings/tiktok",
        "/agent",
        "/settings/ai",
        "/settings/calendar",
        "/settings/branding",
        "/settings/timezone",
        "/settings/appearance",
        "/settings/password",
        "/settings/templates",
        "/settings/quick-replies",
        "/settings/team",
        "/settings/activity",
        "/settings/ads",
      ].sort()
    );
  });

  it("el Laboratorio no está en Ajustes: sigue en el menú principal cuando la IA está activa", () => {
    const hrefsAjustes = settingsSections({ agenda: true, atribucion: true, messenger: true })
      .flatMap((s) => s.links)
      .map((l) => l.href);
    expect(hrefsAjustes).not.toContain("/lab");
    expect(hrefsAjustes).not.toContain("/agent");
    expect(hrefsAjustes).not.toContain("/settings/ai");
    expect(hrefs(appNavGroups({ agente: true, role: "owner" }))).toContain("/lab");
  });
});

describe("iconos de los grupos de Ajustes", () => {
  it("cada título que settingsSections puede devolver tiene icono", () => {
    const titulos = new Set(
      [
        { agenda: true },
        { agente: true, envios: true, pagos: true, api: true, role: "owner" },
      ].flatMap((o) => settingsSections(o).map((s) => s.title)),
    );
    expect([...titulos].sort()).toEqual(Object.keys(ICONOS_DE_GRUPO).sort());
  });

  it("el icono es decorativo y un título desconocido se pinta sin él", () => {
    const pintar = (title: string) => renderToStaticMarkup(createElement(TituloDeGrupo, { title }));
    expect(pintar("Canales")).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(pintar("Otro grupo")).toContain("Otro grupo");
    expect(pintar("Otro grupo")).not.toContain("<svg");
  });
});
