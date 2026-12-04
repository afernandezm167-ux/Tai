/*
 * Da estructura a los apuntes: convierte el texto plano de cada página de
 * estudio/temas/*.json en HTML con títulos, listas anidadas, definiciones en
 * negrita, recuadros de «focos de examen» y esquemas.
 * Se usa desde app.js (TAI_FORMAT.readingHTML) y también desde Node.
 */
(function (root) {
  "use strict";

  const STARTERS = new Set(("El La Los Las Un Una Unos Unas Este Esta Estos Estas Ese Esa Es Son Se En Con Para Por Como Cada Su Sus Tras " +
    "Durante Desde Hay Existe Existen Debe Deben Puede Pueden Tiene Tienen Permite Permiten Presenta Presentan Define Establece Consiste " +
    "Constituye Representa Describe Incluye Examina Estudio Análisis Aquí Ahora Antes Después Cuando Mientras Aunque Además También No Si " +
    "Todo Todos Toda Todas Lo Al Del Ambos Ambas Otro Otra Otros Otras Dentro Frente Según Sobre Entre Hasta Bajo Ante Conviene Resulta " +
    "Supone Corresponde Comprende Abarca Regula Contempla Recoge Reúne Ofrece Proporciona Cubre Resume Muestra Detalla Explica Introduce " +
    "Analiza Revisa Parte Dado Dada Gracias Pese Aunque Desarrolla Reglamenta Trata Aborda Dispone Impone Obliga Garantiza Funciona " +
    "Opera Utiliza Emplea Sirve Actúa Surge Nace Cuenta Contiene Implementa Describen Define Proporcionan Presenta Mide Evalúa").split(" "));
  const CONNECTORS = new Set("de del la el en y o u e a al por para con los las un una vs vs. sobre entre sin su sus que como".split(" "));
  const HIGHLIGHT = /^(Ojo(?: al dato)?|Atención|Importante|Trampa|Truco|Nota|Consejo|Mnemotecnia|Pregunta (?:tipo|clásica|recurrente|frecuente|real)|Clave de respuesta|Respuesta)\b/i;
  const EXAM = /^(?:[\d.]+\s+)?(?:probables?\s+focos?\s+de\s+examen|focos?\s+de\s+examen)\b/i;
  const NUM = /^(\d+(?:\.\d+)*)(?:\.|\))?\s+(?=\S)/;
  const ROMAN = /^([IVXL]+)\.\s+(?=\S)/;
  const BULLET = /^([•·▪◦●]|[–—]|-)\s+/;

  function words(s) { return s.split(/\s+/).filter(Boolean); }
  function isCap(w) { return /^[A-ZÁÉÍÓÚÑ]/.test(w); }

  // Separa «Título del apartado Primera frase…» cuando el PDF los pegó en una línea.
  function splitTitle(rest) {
    const w = words(rest);
    if (w.length >= 2 && w[0] === w[1] && /^[A-Za-zÁÉÍÓÚáéíóú]/.test(w[0])) return [w[0], w.slice(1).join(" ")];
    let len = 0;
    for (let i = 0; i < w.length && i <= 18; i++) {
      if (i >= 1) {
        const prev = w[i - 1], cur = w[i];
        if (STARTERS.has(cur) && !CONNECTORS.has(prev.toLowerCase()) && !/[.:;,¿]$/.test(prev)) {
          const title = w.slice(0, i).join(" ");
          if (title.length <= 130 && !/\.\s/.test(title.replace(/\b(?:Arts?|Cap|Sec|art|arts|núm|apdo|ej|vs)\.\s/g, "x ")) ) return [title, w.slice(i).join(" ")];
        }
      }
      len += w[i].length + 1;
      if (len > 140) break;
    }
    return null;
  }

  function capRatio(title) {
    const ws = words(title).filter(x => x.length >= 4 && !CONNECTORS.has(x.toLowerCase()));
    return ws.length ? ws.filter(isCap).length / ws.length : 0;
  }

  function flatSchemaItems(p) {
    const cleaned = p.replace(/\+[-=+]{3,}\+?/g, "|").replace(/[-=]{3,}/g, "|");
    return cleaned.split("|").map(s => s.replace(/\s+/g, " ").trim())
      .filter(s => /[\p{L}\d]{2}/u.test(s) && !/^(?:[vV^▼▲<>→←↓↑]\s*)+$/.test(s));
  }

  function render(text, esc) {
    const out = [];
    let list = null;      // { items:[{html, subs:[]}], ordered:bool, start:n }
    let examOpen = false;
    let sawRoman = false;

    const lead = (t) => {
      const m = t.match(/^([^:\n]{2,72}?):\s+(?=\S)/);
      if (m && words(m[1]).length <= 9 && !/[.;?!]$/.test(m[1]) && !/\.\s/.test(m[1]) && !/^https?$/i.test(m[1])) {
        return "<strong>" + esc(m[1]) + ":</strong> " + esc(t.slice(m[0].length));
      }
      return esc(t);
    };
    const hl = (t) => HIGHLIGHT.test(t) ? " hl" : "";

    function flushList() {
      if (!list) return;
      const tag = list.ordered ? "ol" : "ul";
      const start = list.ordered && list.start > 1 ? ' start="' + list.start + '"' : "";
      out.push("<" + tag + start + ">" + list.items.map(it =>
        "<li" + (it.cls ? ' class="' + it.cls + '"' : "") + ">" + it.html +
        (it.subs.length ? "<ul>" + it.subs.map(s => "<li" + (s.cls ? ' class="' + s.cls + '"' : "") + ">" + s.html + "</li>").join("") + "</ul>" : "") + "</li>").join("") + "</" + tag + ">");
      list = null;
    }
    function closeExam() { flushList(); if (examOpen) { out.push("</aside>"); examOpen = false; } }
    function heading(level, title, num, kind) {
      closeExam();
      if (kind === "roman") sawRoman = true;
      else if (kind === "n1" && sawRoman) level = 2;
      const tag = level <= 2 ? "h3" : "h4";
      out.push("<" + tag + ' class="lec-h' + Math.min(level, 3) + '">' + (num ? '<span class="lec-num">' + esc(num) + "</span> " : "") + esc(title) + "</" + tag + ">");
    }
    function examHeading(title) {
      closeExam();
      out.push('<aside class="callout callout-exam"><h4>' + esc(title) + "</h4>");
      examOpen = true;
    }
    function para(t, cls) { flushList(); out.push("<p" + (cls ? ' class="' + cls + '"' : "") + ">" + lead(t) + "</p>"); }
    function addItem(t, ordered, start, sub) {
      const html = lead(t), cls = hl(t).trim();
      if (!ordered && list && list.ordered && list.items.length) { list.items[list.items.length - 1].subs.push({ html, cls: hl(t).trim() }); return; }
      if (sub && list && !list.ordered && list.items.length) { list.items[list.items.length - 1].subs.push({ html, cls }); return; }
      if (list && list.ordered !== ordered) flushList();
      if (!list) list = { items: [], ordered, start };
      list.items.push({ html, subs: [], cls });
    }

    // Párrafos → líneas lógicas (las líneas sueltas dentro de un párrafo se unen salvo que empiecen por viñeta/número).
    const blocks = [];
    for (let raw of text.split(/\r?\n[ \t]*\r?\n/)) {
      raw = raw.replace(/\s+$/, "");
      if (!raw.trim()) continue;
      if (/[│├└┌┐┘]/.test(raw)) { blocks.push({ pre: raw.replace(/^\s*\n/, "") }); continue; }
      if (/\+[-=]{4,}\+/.test(raw)) { blocks.push({ schema: raw }); continue; }
      const lines = raw.split("\n").map(l => l.trim()).filter(Boolean);
      let cur = null;
      for (const line of lines) {
        const startsItem = BULLET.test(line) || NUM.test(line) || ROMAN.test(line);
        if (cur === null || startsItem) { if (cur !== null) blocks.push({ t: cur }); cur = line; }
        else cur += " " + line;
      }
      if (cur !== null) blocks.push({ t: cur });
    }

    for (const b of blocks) {
      if (b.pre !== undefined) { closeExam(); out.push('<pre class="diagram" tabindex="0">' + esc(b.pre) + "</pre>"); continue; }
      if (b.schema !== undefined) {
        closeExam();
        const items = flatSchemaItems(b.schema);
        out.push('<figure class="schema"><figcaption>Esquema</figcaption><ul>' + items.map(i => "<li>" + esc(i) + "</li>").join("") + "</ul></figure>");
        continue;
      }
      let t = b.t.trim();

      // «… Probables Focos de Examen» pegado al final del párrafo anterior.
      const tail = t.match(/^([\s\S]*?[.:;)”"])\s+((?:Probables\s+)?[Ff]ocos de [Ee]xamen)\s*$/);
      let trailingExam = null;
      if (tail && tail[1].length > 20) { t = tail[1]; trailingExam = tail[2]; }

      const bullet = t.match(BULLET);
      if (bullet) {
        const sub = bullet[1] === "–" || bullet[1] === "—" || bullet[1] === "-";
        addItem(t.slice(bullet[0].length), false, 1, sub && !!list && !list.ordered);
      } else if (EXAM.test(t) && t.length < 80) {
        examHeading(t.replace(/^[\d.]+\s+/, ""));
      } else {
        let m = t.match(NUM) || null, roman = !m ? t.match(ROMAN) : null;
        if (m || roman) {
          const num = (m || roman)[1];
          const rest = t.slice((m || roman)[0].length);
          const depth = m ? num.split(".").length : 1;
          const hasColon = !roman && depth === 1 && /^[^.]{1,70}:\s/.test(rest);
          const short = t.length <= 100 && !/[.:;,?!]$/.test(t);
          if (short && !(depth === 1 && m && /^[a-záéíóúñ]/.test(rest))) {
            heading(roman ? 1 : depth, rest, num + ".", roman ? "roman" : depth === 1 ? "n1" : "");
          } else {
            const sp = splitTitle(rest);
            const isHeading = sp && !hasColon && (depth >= 2 || roman || capRatio(sp[0]) >= 0.5);
            if (isHeading) {
              heading(roman ? 1 : depth, sp[0], num + ".", roman ? "roman" : depth === 1 ? "n1" : "");
              para(sp[1]);
            } else if (m && depth === 1) {
              addItem(rest, true, Number(num), false);
            } else {
              para(t);
            }
          }
        } else if (t.length <= 90 && !/[.:;,?!)]$/.test(t) && /^[A-ZÁÉÍÓÚÑ0-9 ¿\-–/&(),.ªº]+$/.test(t) && /[A-ZÁÉÍÓÚÑ]{4}/.test(t)) {
          heading(2, t, "");
        } else {
          para(t, hl(t).trim());
        }
      }
      if (trailingExam) examHeading(trailingExam.replace(/^p/, "P"));
    }
    closeExam();
    return out.join("");
  }

  // Clasifica un párrafo con la misma lógica que render(): título numerado, elemento de lista, etc.
  function classify(text) {
    const t = text.trim();
    if (BULLET.test(t)) return { type: "bullet" };
    const m = t.match(NUM), roman = !m ? t.match(ROMAN) : null;
    if (!m && !roman) return { type: "other" };
    const num = (m || roman)[1];
    const rest = t.slice((m || roman)[0].length);
    const depth = m ? num.split(".").length : 1;
    const hasColon = !roman && depth === 1 && /^[^.]{1,70}:\s/.test(rest);
    const short = t.length <= 100 && !/[.:;,?!]$/.test(t);
    if (short && !(depth === 1 && m && /^[a-záéíóúñ]/.test(rest))) return { type: "heading", roman: !!roman, num, depth, title: rest };
    const sp = splitTitle(rest);
    if (sp && !hasColon && (depth >= 2 || roman || capRatio(sp[0]) >= 0.5)) return { type: "heading", roman: !!roman, num, depth, title: sp[0] };
    return { type: m && depth === 1 ? "item" : "para" };
  }

  const api = { render, splitTitle, classify };
  root.TAI_FORMAT = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
