/**
 * Afirmación automática 119/119: ningún importe, chip ni botón queda recortado
 * por un antepasado que recorta, y Saldo, conversación y ⋮ siguen visibles.
 */
export async function verificarRecortes(page, etiqueta, ok, opciones = {}) {
  const op = {
    contenedor: "[data-contacto-id]",
    tarjeta: ".contactos-tarjeta",
    filas: "main tr[data-contacto-id], main li.contactos-tarjeta",
    ignorarScrollX: false,
    ...opciones,
  };
  const fallos = await page.evaluate((op) => {
    const problemas = [];
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && st.display !== "none" && st.visibility !== "hidden" && Number(st.opacity) > 0;
    };
    const esImporte = (t) => /(?:USD|MXN|EUR|\$)\s?\d[\d.,]*/.test(t);
    const esChip = (el) => {
      const cls = typeof el.className === "string" ? el.className : "";
      const txt = (el.textContent ?? "").trim();
      return /rounded-full|badge|chip/i.test(cls) || /^(ALTA|MEDIA|BAJA|Alta|Media|Baja|Nuevo|Archivado|Sin agente)$/i.test(txt);
    };
    const candidatos = [...document.querySelectorAll("main *, [data-cajon] *")]
      .filter((el) => el instanceof HTMLElement && visible(el) && !el.closest('[role="menu"]') && !el.closest(".sr-only"))
      .filter((el) => {
        const tag = el.tagName;
        const txt = (el.textContent ?? "").trim();
        if (!txt) return false;
        if (tag === "BUTTON" || tag === "A" || el.getAttribute("role") === "button") return true;
        if (el.children.length > 0) return false;
        if (esImporte(txt)) return true;
        if (esChip(el)) return true;
        return false;
      });
    for (const el of candidatos) {
      const r = el.getBoundingClientRect();
      const txt = (el.textContent ?? "").trim().slice(0, 40);
      let enScrollX = false;
      if (op.ignorarScrollX) {
        let p = el.parentElement;
        while (p && p !== document.body) {
          if (/(auto|scroll)/.test(getComputedStyle(p).overflowX)) { enScrollX = true; break; }
          p = p.parentElement;
        }
      }
      if (!enScrollX && (r.left < -0.5 || r.right > window.innerWidth + 0.5)) {
        problemas.push(`fuera de ventana: «${txt}» (${Math.round(r.left)},${Math.round(r.right)} / ${window.innerWidth})`);
        continue;
      }
      const stEl = getComputedStyle(el);
      if (el.clientWidth > 0 && stEl.textOverflow !== "ellipsis" && /(hidden|clip)/.test(stEl.overflowX) && el.scrollWidth > el.clientWidth + 1) {
        problemas.push(`scrollWidth propio: «${txt}» ${el.scrollWidth}>${el.clientWidth}`);
      }
      if (el.clientHeight > 0 && /(hidden|clip)/.test(stEl.overflowY) && el.scrollHeight > el.clientHeight + 1) {
        problemas.push(`scrollHeight propio: «${txt}» ${el.scrollHeight}>${el.clientHeight}`);
      }
      let a = el.parentElement;
      while (a && a !== document.body) {
        const st = getComputedStyle(a);
        const ar = a.getBoundingClientRect();
        const recortaX = /(hidden|clip)/.test(st.overflowX);
        const recortaY = /(hidden|clip)/.test(st.overflowY);
        if (recortaX && (r.left < ar.left - 1 || r.right > ar.right + 1)) {
          problemas.push(`recortado en X: «${txt}» (${Math.round(r.left)}..${Math.round(r.right)}) en <${a.tagName}.${a.className}> (${Math.round(ar.left)}..${Math.round(ar.right)})`);
        }
        if (recortaY && (r.top < ar.top - 1 || r.bottom > ar.bottom + 1)) {
          problemas.push(`recortado en Y: «${txt}» (${Math.round(r.top)}..${Math.round(r.bottom)}) en <${a.tagName}.${a.className}> (${Math.round(ar.top)}..${Math.round(ar.bottom)})`);
        }
        // El contenedor que desplaza (la lista o la página) no es un recorte: lo de abajo se alcanza con scroll.
        if (/(auto|scroll)/.test(st.overflowY) || /(auto|scroll)/.test(st.overflowX)) break;
        if (a.tagName === "MAIN") break;
        a = a.parentElement;
      }
      const contenedor = op.contenedor ? el.closest(op.contenedor) : null;
      if (contenedor) {
        const cr = contenedor.getBoundingClientRect();
        if (r.left < cr.left - 1 || r.right > cr.right + 1 || r.top < cr.top - 1 || r.bottom > cr.bottom + 1) {
          problemas.push(`fuera de su fila/tarjeta: «${txt}» (${Math.round(r.left)},${Math.round(r.top)}..${Math.round(r.right)},${Math.round(r.bottom)}) vs (${Math.round(cr.left)},${Math.round(cr.top)}..${Math.round(cr.right)},${Math.round(cr.bottom)})`);
        }
      }
    }
    // Las tarjetas no deben tener contenido más alto que su caja visible.
    if (op.tarjeta) {
      for (const card of document.querySelectorAll(op.tarjeta)) {
        if (!visible(card)) continue;
        if (card.scrollHeight > card.clientHeight + 1 || card.scrollWidth > card.clientWidth + 1) {
          problemas.push(`tarjeta desbordada: ${card.scrollHeight}>${card.clientHeight} / ${card.scrollWidth}>${card.clientWidth}`);
        }
      }
    }
    if (op.filas) {
      // Saldo, conversación y ⋮ visibles dentro de su fila o tarjeta visible.
      const filas = [...document.querySelectorAll(op.filas)]
        .filter((el) => visible(el) && el.getBoundingClientRect().width > 0);
      for (const fila of filas) {
        const fr = fila.getBoundingClientRect();
        const saldo = fila.querySelector("[data-contacto-saldo], td.col-saldo");
        const conv = fila.querySelector("[data-accion-conversacion]");
        const menu = fila.querySelector("[data-puntos]");
        for (const [nombre, el] of [["Saldo", saldo], ["conversación", conv], ["⋮", menu]]) {
          if (!el || !visible(el)) { problemas.push(`${nombre} no visible en fila ${fila.getAttribute("data-contacto-id")}`); continue; }
          const r = el.getBoundingClientRect();
          if (r.left < fr.left - 1 || r.right > fr.right + 1 || r.top < fr.top - 1 || r.bottom > fr.bottom + 1 || r.right > window.innerWidth + 1) {
            problemas.push(`${nombre} fuera de su fila: ${Math.round(r.left)}..${Math.round(r.right)} vs ${Math.round(fr.left)}..${Math.round(fr.right)}`);
          }
        }
      }
    }
    return [...new Set(problemas)].slice(0, 8);
  }, op);
  ok(`${etiqueta}: sin textos, chips ni botones recortados`, fallos.length === 0, fallos.join(" | "));
  return fallos;
}

