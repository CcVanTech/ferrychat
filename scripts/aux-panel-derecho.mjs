/**
 * 120 — Comprobaciones geométricas del panel de detalle (CajonDetalle) en
 * escritorio: tarjeta hermana de <main>, bajo menú/franja/avisos, mismo alto,
 * hueco igual al de la Bandeja (--hueco), divisor completo en el hueco, sin
 * scroll horizontal y dentro del ancho real disponible.
 */
export async function fijarMenuEscritorio(ctx, base, modo) {
  await ctx.addCookies([
    { name: "ferrychat-nav-escritorio", value: modo, url: base },
  ]);
}

/** Espera a que la ranura y el panel terminen su animación (~200 ms). */
export async function esperarPanelDerecho(page, ms = 260) {
  await page.locator("[data-cajon]").waitFor({ timeout: 15000 });
  await page.waitForFunction(() => {
    const slot = document.querySelector("[data-cajon-ranura]");
    const panel = document.querySelector("[data-cajon]");
    if (!slot || !panel || slot.dataset.abierto !== "true") return false;
    const w = panel.getBoundingClientRect().width;
    const prev = window.__panelAnchoPrevio;
    window.__panelAnchoPrevio = w;
    return prev !== undefined && Math.abs(prev - w) < 0.6 && w > 10;
  }, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(ms);
}

export async function esperarPanelCerrado(page) {
  await page.locator("[data-cajon]").waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
}

export async function verificarPanelDerecho(page, etiqueta, ok, opciones = {}) {
  const m = await page.evaluate((op) => {
    const vis = (el) => {
      if (!(el instanceof HTMLElement)) return false;
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && st.display !== "none" && st.visibility !== "hidden" && Number(st.opacity) > 0;
    };
    const panel = document.querySelector(op.panelSelector ?? "[data-cajon]");
    const main = document.querySelector("main");
    const slot = document.querySelector("[data-cajon-ranura]");
    const divisor = document.querySelector("[data-divisor-cajon]");
    const navSup = document.querySelector('[data-nav-escritorio="superior"]');
    const navLat = document.querySelector('[data-nav-escritorio="lateral"]');
    const cintillo = document.querySelector("[data-esperando-cintillo]");
    if (!(panel instanceof HTMLElement) || !(main instanceof HTMLElement) || !slot) {
      return { falta: true };
    }
    const pr = panel.getBoundingClientRect();
    const mr = main.getBoundingClientRect();
    const row = main.parentElement;
    const rr = row.getBoundingClientRect();
    const gap = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hueco")) || 12;
    const dr = divisor?.getBoundingClientRect();
    const solapa = (a, b) => a && b && a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
    const menuSup = vis(navSup) ? navSup.getBoundingClientRect() : null;
    const menuLat = vis(navLat) ? navLat.getBoundingClientRect() : null;
    const cint = vis(cintillo) ? cintillo.getBoundingClientRect() : null;
    const maxPanel = Math.min(760, Math.max(360, Math.floor(rr.width - gap - 480)));
    const selectorContenido = op.contenidoSelector ?? "[data-detalle-id], [data-trato-id], [data-contacto-id]";
    const enScrollX = (el) => {
      let p = el.parentElement;
      while (p && p !== main) {
        if (/(auto|scroll)/.test(getComputedStyle(p).overflowX)) return true;
        p = p.parentElement;
      }
      return false;
    };
    const contenidos = [...document.querySelectorAll(selectorContenido)]
      .filter((el) => vis(el) && !enScrollX(el))
      .map((el) => el.getBoundingClientRect());
    const maxRight = contenidos.length ? Math.max(...contenidos.map((r) => r.right)) : mr.right;
    return {
      panel: { left: pr.left, right: pr.right, top: pr.top, bottom: pr.bottom, width: pr.width, height: pr.height },
      main: { left: mr.left, right: mr.right, top: mr.top, bottom: mr.bottom, height: mr.height },
      rowW: rr.width, gap, maxPanel, maxRight,
      huecoReal: pr.left - mr.right,
      divisor: dr && vis(divisor) ? { left: dr.left, right: dr.right, top: dr.top, bottom: dr.bottom, width: dr.width, height: dr.height } : null,
      cruzaMenuSup: solapa(pr, menuSup),
      cruzaMenuLat: solapa(pr, menuLat),
      cruzaCintillo: solapa(pr, cint),
      scrollX: document.documentElement.scrollWidth > window.innerWidth + 1,
      slotAbierto: slot.dataset.abierto,
      slotWidth: slot.getBoundingClientRect().width,
    };
  }, opciones);
  if (m.falta) {
    ok(`${etiqueta}: el panel y la ranura existen`, false);
    return m;
  }
  const casi = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;
  ok(`${etiqueta}: panel junto al contenido (sin cruzar menú, franja ni lista)`,
    !m.cruzaMenuSup && !m.cruzaMenuLat && !m.cruzaCintillo &&
    m.panel.left >= m.main.right - 1 && m.maxRight <= m.main.right + 1 &&
    m.panel.top >= m.main.top - 1 && m.panel.bottom <= m.main.bottom + 1,
    JSON.stringify(m));
  ok(`${etiqueta}: hueco igual al de la Bandeja (--hueco)`, casi(m.huecoReal, m.gap), JSON.stringify({ hueco: m.huecoReal, gap: m.gap }));
  ok(`${etiqueta}: mismo alto que la tarjeta vecina`, casi(m.panel.top, m.main.top) && casi(m.panel.bottom, m.main.bottom) && casi(m.panel.height, m.main.height),
    JSON.stringify({ panel: m.panel, main: m.main }));
  ok(`${etiqueta}: divisor visible completo en el hueco`,
    Boolean(m.divisor) && m.divisor.width > 0 && m.divisor.height >= m.panel.height - 2 &&
    m.divisor.top <= m.panel.top + 2 && m.divisor.bottom >= m.panel.bottom - 2 &&
    m.divisor.left >= m.main.right - 2 && m.divisor.right <= m.panel.left + 2,
    JSON.stringify({ divisor: m.divisor, mainRight: m.main.right, panelLeft: m.panel.left }));
  ok(`${etiqueta}: sin desplazamiento horizontal de la página`, !m.scrollX, String(m.scrollX));
  ok(`${etiqueta}: ancho del panel dentro de lo que cabe de verdad`, m.panel.width <= m.maxPanel + 2 && m.panel.width >= Math.min(360, m.maxPanel) - 2,
    JSON.stringify({ width: m.panel.width, maxPanel: m.maxPanel, rowW: m.rowW }));
  return m;
}
