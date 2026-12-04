#!/usr/bin/env node
/*
 * Organiza la lectura de cada tema (estudio/temas/*.json) según el ÍNDICE de su PDF original
 * (estudio/indices/<tema>.json, sacado de las primeras páginas de cada PDF).
 *
 *  · Si el índice usa números romanos (I.1, I.2, I.3, I.4, II.1), cada página de la lectura es
 *    un número romano con todo lo que contiene. Si tiene un epígrafe superior («1.», «A.»…),
 *    se antepone al título («1 · I. La Constitución…»).
 *  · En los demás temas, cada página es un punto de primer nivel («1.», «2.»…) con todos sus
 *    subapartados (1.1, 1.2…).
 *
 * Cada entrada de `reading` queda como { page, pageEnd, label, text }; page/pageEnd son las
 * páginas del PDF que cubre.
 *
 * Parte del JSON por páginas del PDF. Uso:
 *   node scripts/organizar-por-indice.cjs --dry [tema…]   (solo muestra el resultado)
 *   node scripts/organizar-por-indice.cjs [tema…]         (escribe los JSON)
 * Después: node scripts/limpiar-apuntes.cjs y node scripts/preparar-local.cjs
 */
const fs = require("node:fs");
const path = require("node:path");

const study = path.join(__dirname, "..", "estudio");
const dry = process.argv.includes("--dry");
const only = process.argv.filter(a => /^[IV]+\.\d+(-ENS)?$/.test(a));
const verbose = dry || only.length > 0;

const BULLET = /^([•·▪◦●]|[–—]|-)\s+/;
const NUMLINE = /^(\d+(?:\.\d+)*)(?:\.|\))?\s+\S/;
const ROMANLINE = /^[IVXL]+\.\s+\S/;
const NUMBERED = /^(?:[IVXL]+|\d+(?:\.\d+)*|[A-Z])\.?\s+\S/;

const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const stripNum = t => t.replace(/^(?:[IVXL]+|\d+(?:\.\d+)*|[A-Z])\.?\s+/, "");

// Títulos del índice: quita números de página pegados y entradas fundidas.
function cleanTitle(t) {
  t = t.replace(/\s+/g, " ").trim();
  t = t.split(/\s(?=\d+\.\d+\.?\s)/)[0];                 // «… Género3 1.1 Marco…» → «… Género3»
  t = t.replace(/\d{1,3}\s+(?=Anexo\b)/i, "§").split("§")[0]; // «… anteriores72 Anexo II …»
  t = t.replace(/([^\d\s.,])\d{1,3}$/, "$1");            // número de página pegado al final
  t = t.replace(/\)\s?\d{1,2}$/, ")");
  return t.replace(/[\s.]+$/, "").trim();
}

// Texto de las páginas → unidades (un bloque lógico cada una) con su página de origen.
function toUnits(reading) {
  const units = [];
  for (const r of reading) {
    for (const raw of r.text.split(/\r?\n[ \t]*\r?\n/)) {
      const para = raw.replace(/\s+$/, "");
      if (!para.trim()) continue;
      if (/[│├└┌┐┘]/.test(para) || /\+[-=]{4,}\+/.test(para)) { units.push({ text: para, page: r.page, pre: true, firstInPara: true }); continue; }
      let cur = null, first = true;
      for (const line of para.split("\n")) {
        const t = line.trim();
        if (!t) continue;
        const startsBlock = BULLET.test(t) || NUMLINE.test(t) || ROMANLINE.test(t);
        if (cur === null) cur = { text: line, page: r.page, firstInPara: first };
        else if (startsBlock) { units.push(cur); first = false; cur = { text: line, page: r.page, firstInPara: false }; }
        else cur.text += "\n" + line;
      }
      if (cur) units.push(cur);
    }
  }
  // Frases cortadas entre dos páginas del PDF: se unen.
  const out = [];
  for (const u of units) {
    const prev = out[out.length - 1];
    if (prev && u.firstInPara && u.page !== prev.page && !prev.pre && !u.pre && prev.text.length > 40 &&
        !/[.:;!?)”"»\]]\s*$/.test(prev.text) && /^[a-záéíóúñ(]/.test(u.text.trim()) && !BULLET.test(prev.text.trim())) {
      prev.text += " " + u.text.trim();
      prev.pageEnd = u.page;
      continue;
    }
    out.push(u);
  }
  return out;
}

const isRoman = e => /^[IVXL]+\.\s/.test(e.text);

function plan(outline) {
  const entries = outline.entries.map(e => {
    const glued = e.text.match(/[^\d\s.,](\d{1,3})\s*$/);
    return { ...e, title: cleanTitle(e.text), page: e.page || (glued ? Number(glued[1]) : null) };
  }).filter(e => e.title);
  const romans = entries.filter(isRoman);
  const roman = romans.length >= 2;
  const pageLevel = Math.min(...(roman ? romans : entries).map(e => e.level));
  const boundaries = [];
  entries.forEach((e, i) => {
    if (e.level > pageLevel) return;
    if (roman) {
      if (e.level === pageLevel) { if (isRoman(e)) boundaries.push({ e, isPage: true }); return; }
      // Epígrafe superior: página propia solo si no contiene números romanos.
      let hasRoman = false;
      for (let k = i + 1; k < entries.length && entries[k].level > e.level; k++) if (isRoman(entries[k]) && entries[k].level === pageLevel) { hasRoman = true; break; }
      boundaries.push({ e, isPage: !hasRoman });
    } else boundaries.push({ e, isPage: true });
  });
  return { roman, boundaries };
}

function locate(units, boundaries) {
  let pos = 0;
  const missing = [];
  for (const b of boundaries) {
    const key = norm(stripNum(b.e.title)).slice(0, 26);
    const needNum = NUMBERED.test(b.e.title);
    let found = -1;
    for (let j = pos; j < units.length && key.length >= 4; j++) {
      const t = units[j].text.replace(/\s+/g, " ").trim();
      if (units[j].pre || (needNum && !NUMBERED.test(t))) continue;
      if (norm(needNum ? stripNum(t) : t).startsWith(key)) { found = j; break; }
    }
    if (found < 0) found = locateInline(units, b, Math.max(0, pos - 1), pos);
    if (found < 0) { missing.push(b); b.idx = -1; } else { b.idx = found; pos = found + 1; }
  }
  // Si la primera entrada no aparece (su título quedó fuera del texto), el tema empieza en ella.
  if (boundaries.length && boundaries[0].idx < 0 && units.length) {
    const first = boundaries.find(b => b.idx >= 0);
    if (first && first.idx > 0) { boundaries[0].idx = 0; missing.splice(missing.indexOf(boundaries[0]), 1); }
  }
  // Entradas finales que no aparecen por título (p. ej. «V. Preguntas»): se colocan por su página del índice.
  const lastFound = boundaries.reduce((m, b, i) => (b.idx >= 0 ? i : m), -1);
  boundaries.forEach((b, i) => {
    if (b.idx >= 0 || i < lastFound || !b.e.page) return;
    const j = units.findIndex((u, k) => k >= pos && u.page >= b.e.page);
    if (j >= 0) { b.idx = j; pos = j + 1; missing.splice(missing.indexOf(b), 1); }
  });
  return missing;
}

// Título incrustado a mitad de un bloque («… frase. IV . DIVISIÓN DOCTRINAL…»): se corta ahí.
// Tolera espacios sueltos entre letras, que dejó la extracción del PDF.
function locateInline(units, b, from, pos) {
  const title = b.e.title;
  const m = title.match(/^((?:[IVXL]+|\d+(?:\.\d+)*|[A-Z]))\.\s+(.*)$/);
  const head = m ? m[1] : "";
  const body = (m ? m[2] : title).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
  if (body.length < 5) return -1;
  const spaced = body.split("").map(c => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\u0300-\\u036f]*");
  const re = new RegExp((head ? head + "\\s*\\.\\s*" : "") + "[^A-Za-z0-9]{0,3}" + spaced, "i");
  const letters = title.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, "");
  const caps = letters.length > 0 && letters.replace(/[^A-ZÁÉÍÓÚÑ]/g, "").length / letters.length > 0.6;
  for (let j = from; j < units.length; j++) {
    if (units[j].pre) continue;
    const txt = units[j].text.normalize("NFD").replace(/[̀-ͯ]/g, "");
    const mm = re.exec(txt);
    if (!mm) continue;
    if (j < pos && mm.index === 0) continue;
    // Debe ser el inicio de una frase: lo anterior termina en punto, dos puntos o es el inicio.
    const before = txt.slice(0, mm.index).trimEnd();
    if (before && !caps && !/[.:;!?)”"»\]…]$/.test(before)) continue;
    if (mm.index === 0) return j;
    // Se parte el bloque (el texto original conserva los acentos: se corta por posición).
    const cut = mm.index;
    const orig = units[j].text;
    const first = { ...units[j], text: orig.slice(0, cut).trimEnd() };
    const second = { ...units[j], text: orig.slice(cut).trimStart(), firstInPara: true };
    units.splice(j, 1, first, second);
    return j + 1;
  }
  return -1;
}

// Algunos JSON conservan el índice del PDF como texto: ≥4 líneas cortas seguidas que son títulos del índice.
function dropIndexLines(units, outline) {
  const keys = outline.entries.map(e => norm(stripNum(cleanTitle(e.text))).slice(0, 18)).filter(k => k.length >= 4);
  const isToc = u => {
    const t = u.text.replace(/\s+/g, " ").trim();
    if (u.pre || t.length > 150 || !NUMBERED.test(t)) return false;
    const k = norm(stripNum(t));
    return keys.some(x => k.startsWith(x));
  };
  const drop = new Set();
  for (let i = 0; i < units.length;) {
    let j = i, prev = null;
    while (j < units.length && isToc(units[j])) {
      // El índice numera 1, 2, 3…: un salto atrás es ya el primer título del cuerpo.
      const m = units[j].text.trim().match(/^(\d+)\./);
      const n = m ? Number(m[1]) : null;
      if (prev !== null && n !== null && n !== prev + 1) break;
      prev = n;
      j++;
    }
    if (j - i >= 4) {
      for (let x = i; x < j; x++) drop.add(x);
      if (i > 0 && /^(índice|contenido|sumario|contents)\s*$/i.test(units[i - 1].text.trim())) drop.add(i - 1);
    }
    i = Math.max(j, i + 1);
  }
  // Líneas de índice con puntos guía y número de página (restos del sumario del PDF).
  units.forEach((u, i) => { if (!u.pre && /(\.\s){3,}\d{1,3}\s*$/.test(u.text.replace(/\s+/g, " "))) drop.add(i); });
  return units.filter((u, i) => !drop.has(i));
}

function build(doc, outline) {
  const units = dropIndexLines(toUnits(doc.reading), outline);
  const { roman, boundaries } = plan(outline);
  const missing = locate(units, boundaries);
  const found = boundaries.filter(b => b.idx >= 0);
  const sections = [];
  let parent = null;
  for (let k = 0; k < found.length; k++) {
    const b = found[k];
    if (!b.isPage) { parent = b.e; continue; }
    // Un epígrafe superior sin página propia abre la primera página que contiene.
    let start = b.idx;
    for (let q = k - 1; q >= 0 && !found[q].isPage; q--) start = Math.min(start, found[q].idx);
    if (!sections.length) start = 0;
    const end = k + 1 < found.length ? found[k + 1].idx : units.length;
    const chunk = units.slice(start, end);
    if (!chunk.length) continue;
    const pm = parent && b.e.level > parent.level ? parent.title.match(/^([IVXL]+|\d+|[A-Z])\./) : null;
    const label = (pm ? pm[1] + " · " : "") + b.e.title;
    let text = "";
    chunk.forEach((u, i) => { text += (i ? (u.firstInPara === false ? "\n" : "\n\n") : "") + u.text; });
    const pages = chunk.flatMap(u => [u.page, u.pageEnd || u.page]);
    sections.push({ page: Math.min(...pages), pageEnd: Math.max(...pages), label, text });
  }
  // Lo que queda detrás del último punto localizado ya está dentro de él (hasta el final).
  return { sections, missing, roman, unitCount: units.length };
}

let total = 0;
for (const name of fs.readdirSync(path.join(study, "temas")).filter(n => n.endsWith(".json")).sort()) {
  const id = name.replace(".json", "");
  if (only.length && !only.includes(id)) continue;
  const ip = path.join(study, "indices", id + ".json");
  if (!fs.existsSync(ip)) { console.log(id.padEnd(8), "sin índice: se deja igual"); continue; }
  const doc = JSON.parse(fs.readFileSync(path.join(study, "temas", name), "utf8"));
  if (doc.reading.some(r => r.pageEnd !== undefined)) { console.log(id.padEnd(8), "ya está organizado por puntos: restaura el JSON por páginas"); continue; }
  const { sections, missing, roman } = build(doc, JSON.parse(fs.readFileSync(ip, "utf8")));
  total += sections.length;
  const before = doc.reading.reduce((a, r) => a + r.text.length, 0);
  const after = sections.reduce((a, r) => a + r.text.length, 0);
  console.log(`${id.padEnd(8)} ${String(doc.reading.length).padStart(4)} págs → ${String(sections.length).padStart(3)} páginas [${roman ? "romanos" : "puntos"}]  chars ${before}→${after}` + (missing.length ? `  · sin localizar: ${missing.map(b => b.e.title.slice(0, 28)).join(" | ")}` : ""));
  if (verbose) for (const s of sections) console.log(`     · ${String(s.page).padStart(3)}–${String(s.pageEnd).padEnd(3)} ${String(s.text.length).padStart(6)}  ${s.label.slice(0, 95)}`);
  if (!dry && sections.length) {
    doc.reading = sections;
    doc.readingPages = sections.length;
    fs.writeFileSync(path.join(study, "temas", name), JSON.stringify(doc, null, 2).replace(/\n/g, "\r\n") + "\r\n", "utf8");
  }
}
console.log("total de páginas:", total);
