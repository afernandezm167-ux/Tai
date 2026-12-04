#!/usr/bin/env node
/*
 * Limpia el texto de los apuntes (estudio/temas/*.json) de restos de la
 * extracción desde PDF:
 *   - letras separadas por el kerning de las mayúsculas («MT A», «P ARTE», «UPDA TE»)
 *   - espacios antes de . , ; : ) y después de (
 *   - diagramas de árbol (├── │ └──) partidos en un párrafo por línea
 * No toca bloques de código ni diagramas.
 *
 * Uso:  node scripts/limpiar-apuntes.cjs           (aplica los cambios)
 *       node scripts/limpiar-apuntes.cjs --dry     (solo cuenta)
 * Después: node scripts/preparar-local.cjs
 * Es idempotente: ejecutarlo dos veces no cambia nada la segunda vez.
 */
const fs = require("node:fs");
const path = require("node:path");

const dir = path.join(__dirname, "..", "estudio", "temas");
const dry = process.argv.includes("--dry");
const files = fs.readdirSync(dir).filter(n => n.endsWith(".json")).sort();
const docs = files.map(n => ({ name: n, data: JSON.parse(fs.readFileSync(path.join(dir, n), "utf8")) }));

const LETTERS = "A-ZÁÉÍÓÚÑ";
const WORDCH = "\\wÁÉÍÓÚÑáéíóúñü";
const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

// Vocabulario del propio corpus: palabras en mayúsculas ya unidas y palabras «válidas» en minúscula.
let corpus = "";
for (const { data } of docs) for (const r of data.reading) corpus += r.text + "\n";
const upperWords = new Set(corpus.match(new RegExp(`(?<![${WORDCH}])[${LETTERS}]{3,}(?![${WORDCH}])`, "g")));
const lowerCount = new Map();
for (const w of corpus.match(/(?<![\wÁÉÍÓÚÑáéíóúñü])[a-záéíóúñü]{2,}(?![\wÁÉÍÓÚÑáéíóúñü])/g) || []) lowerCount.set(w, (lowerCount.get(w) || 0) + 1);
const upperCount = new Map();
for (const w of corpus.match(new RegExp(`(?<![${WORDCH}])[${LETTERS}]{3,}(?![${WORDCH}])`, "g")) || []) upperCount.set(w, (upperCount.get(w) || 0) + 1);
const validWord = t => t.length >= 2 && (lowerCount.get(t.toLowerCase()) || 0) >= 15;

// Pares de letras que el PDF separaba por kerning.
const KERN = new Set(["TA", "AT", "PA", "WA", "AV", "VA", "AW", "YA", "AY", "FA", "LT"]);
// Palabras completas que nunca son la primera mitad de una palabra partida.
const STOP_LEFT = new Set(("SELECT DISTINCT WHERE FROM AND OR NOT IS IN ON AS SET BY GROUP ORDER JOIN TABLE INTO VALUES UNION EXISTS ALL ANY CASE WHEN THEN ELSE END " +
  "EL LA LOS LAS DE DEL EN Y O UN UNA POR CON SIN SU AL SE NO SI ES QUE TIPO CLASE TEST RCPT REST").split(" "));
const NEVER = new Set(["SISTEMA Y", "OWASP API", "ALERTA TAI", "SELECT AVG", "SELECT TOP", "RCPT TO", "REST API", "TAI PI", "A T", "T A", "P A", "W A", "A V", "T T"]);

const formed = new Set();
const stats = { kern: 0, punct: 0, parens: 0, tree: 0 };
const kernSamples = new Map();

// Casos sueltos que la regla general no puede decidir por sí sola.
const FIXED = [["DA TOS", "DATOS"], ["A TRIBUCIONES", "ATRIBUCIONES"], ["INICIA TIV A", "INICIATIVA"], ["LEGISLA TIV A", "LEGISLATIVA"], ["LEGISLA TIV", "LEGISLATIV"], ["INICIA TIVA", "INICIATIVA"], ["LEGISLATIV A", "LEGISLATIVA"]];

function joinKern(text) {
  for (const [from, to] of FIXED) text = text.split(from).join(to);
  const re = new RegExp(`(?<![${WORDCH}])([${LETTERS}]+) ([${LETTERS}]+)(?![${WORDCH}])`, "g");
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    text = text.replace(re, (m, l, r) => {
      if (!KERN.has(norm(l.slice(-1) + r[0]))) return m;
      if (NEVER.has(l + " " + r)) return m;
      if (STOP_LEFT.has(l)) return /^(Y AML)$/.test(l + " " + r) ? l + r : m;
      if (l === "A" && r.length > 3) return m;
      const joined = l + r;
      if (l.length >= 3 && r.length >= 3 && ((upperCount.get(l) || 0) >= 8 || formed.has(l)) && ((upperCount.get(r) || 0) >= 8 || formed.has(r))) return m;
      if (!upperWords.has(joined) && validWord(l) && validWord(r)) return m;
      changed = true; stats.kern++; formed.add(joined);
      kernSamples.set(m, (kernSamples.get(m) || 0) + 1);
      return joined;
    });
    if (!changed) break;
  }
  return text;
}

const isCodeLike = p =>
  /[│├└┌┐┘]|\+[-=]{3,}/.test(p) ||
  /^\s*(?:\$ |>>> |#include|SELECT |CREATE |INSERT |UPDATE |DELETE |GRANT |ALTER |DROP )/m.test(p) ||
  (p.match(/[{};]/g) || []).length >= 4;

function fixSpacing(p) {
  const before = p;
  p = p.replace(/(?<=[\p{L}\d)\]”"%’»]) +([.,;:])(?=\s|$|[”")\]»])/gu, (m, c) => { stats.punct++; return c; });
  p = p.replace(/\( +(?=\S)/g, () => { stats.parens++; return "("; });
  p = p.replace(/(?<=\S) +\)/g, () => { stats.parens++; return ")"; });
  p = p.replace(/(?<=\S)[ \t]{2,}(?=\S)/g, " ");
  return p === before ? before : p;
}

const TREE_LINE = /^[ \t]*[│├└┌][^\n]*$|^[ \t]*[│├└┌][ │─├└┌▼▲]*$/;
const SENTENCE_START = /\s(?=(?:El|La|Los|Las|Este|Esta|Estos|Estas|Literalmente|Como|Para|Cada|Es|Son|En|Se|Un|Una|A continuación)\s)/g;

function mergeTrees(paras) {
  const out = [];
  for (let i = 0; i < paras.length; i++) {
    if (!TREE_LINE.test(paras[i].trim().split("\n")[0]) || !/[│├└]/.test(paras[i])) { out.push(paras[i]); continue; }
    const block = [];
    while (i < paras.length && TREE_LINE.test(paras[i].trim().split("\n")[0]) && /[│├└┌]/.test(paras[i])) block.push(paras[i++].replace(/\s+$/, ""));
    i--;
    if (block.length < 2) { out.push(...block); continue; }
    // El último nodo puede llevar pegada la frase siguiente.
    let tail = null;
    const last = block[block.length - 1];
    if (last.length > 70 && !last.includes("\n")) {
      let m, cut = -1;
      SENTENCE_START.lastIndex = 18;
      while ((m = SENTENCE_START.exec(last))) { if (/[a-záéíóúñ)]$/.test(last.slice(0, m.index))) { cut = m.index; break; } }
      if (cut > 0) { block[block.length - 1] = last.slice(0, cut); tail = last.slice(cut + 1); }
    }
    stats.tree++;
    out.push(block.join("\n"));
    if (tail) out.push(tail);
  }
  return out;
}

function cleanPage(text) {
  let paras = text.split(/\r?\n[ \t]*\r?\n/);
  paras = mergeTrees(paras);
  paras = paras.map(p => {
    let q = joinKern(p);
    if (!isCodeLike(q)) q = fixSpacing(q);
    return q;
  });
  return paras.join("\n\n");
}

let changedPages = 0, totalPages = 0;
for (const doc of docs) {
  let touched = false;
  for (const r of doc.data.reading) {
    totalPages++;
    const next = cleanPage(r.text);
    if (next !== r.text) { r.text = next; changedPages++; touched = true; }
  }
  if (touched && !dry) fs.writeFileSync(path.join(dir, doc.name), JSON.stringify(doc.data, null, 2) + "\n", "utf8");
}
console.log(`${dry ? "[simulación] " : ""}${changedPages} de ${totalPages} páginas modificadas`);
console.log(`kerning unido: ${stats.kern} · puntuación: ${stats.punct} · paréntesis: ${stats.parens} · árboles unidos: ${stats.tree}`);
if (process.argv.includes("--muestras")) console.log([...kernSamples].sort((a, b) => b[1] - a[1]).slice(0, 120).map(e => e.join("=")).join(" | "));
