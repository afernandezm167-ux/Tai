"use strict";

const topics = globalThis.TAI_TOPICS;
const expanded = globalThis.TAI_EXPANDED;
const extraCards = globalThis.TAI_EXTRA_CARDS;
const {sources, cases, past, blocks} = globalThis.TAI_CONTENT;
const root = document.querySelector("main");
const nav = [...document.querySelectorAll(".sidebar nav a")];
const storageKey = "mesatai-v1";
const names = {mesa:"Mi mesa",temario:"Temario",test:"Tests",tarjetas:"Flashcards",simulacros:"Simulacros",supuestos:"Supuestos",fuentes:"Fuentes",sesion:"Sesión de práctica"};
const blockOf = id => id.split(".")[0];
const topicName = id => topics.find(topic => topic.id === id)?.title || "";
const plain = x => x && typeof x === "object" && !Array.isArray(x);
const iso = () => new Date().toISOString();
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const external = (url, label) => !String(url).startsWith("https://") ? esc(label) : '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(label) + '</a>';
const button = (label, action, attrs = "") => '<button type="button" data-do="' + action + '" ' + attrs + '>' + label + '</button>';
const heading = (title, text = "") => '<header class="heading"><h1>' + title + '</h1>' + (text ? '<p class="subtle">' + text + '</p>' : '') + '</header>';
const panel = (title, html, cls = "") => '<section class="panel ' + cls + '"><h2 class="panelbar">' + title + '</h2>' + html + '</section>';
const topicBadge = id => id ? '<span class="badge">' + esc(id) + ' · ' + esc(topicName(id)) + '</span>' : "";
const scores = new Intl.NumberFormat("es-ES", {minimumFractionDigits:2,maximumFractionDigits:2});
const defaultProgress = () => ({
  topics:{}, cards:{}, tasks:["Repasar un tema", "Hacer un test de 10 preguntas", "Revisar los fallos"].map((text,id)=>({id:String(id),text,done:false})),
  note:"",history:[],session:null,pomodoro:{kind:"focus",left:1500,end:0}
});
let storageWorks = true;
const responseIsValid = q => plain(q) && typeof q.prompt === "string" && Array.isArray(q.options) && q.options.length === 4 && q.options.every(x=>typeof x==="string") && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4;
const sessionIsValid = x => plain(x) && Array.isArray(x.questions) && x.questions.length > 0 && x.questions.every(responseIsValid) && plain(x.answers) && plain(x.flags) && Number.isInteger(x.index) && x.index >= 0 && x.index < x.questions.length && Number.isFinite(x.ends);
function restore(raw) {
  const d = defaultProgress();
  if (!plain(raw)) return d;
  d.topics = Object.fromEntries(topics.filter(t=>raw.topics?.[t.id]===true).map(t=>[t.id,true]));
  d.cards = plain(raw.cards) ? Object.fromEntries(Object.entries(raw.cards).filter(([id,c])=>/^[IV]+\.\d+-[0-5]$/.test(id)&&plain(c)&&Number.isFinite(c.due)&&Number.isInteger(c.level))) : {};
  if (Array.isArray(raw.tasks)) d.tasks = raw.tasks.filter(t=>plain(t)&&typeof t.id==="string"&&typeof t.text==="string").slice(0,200).map(t=>({id:t.id,text:t.text.slice(0,150),done:!!t.done}));
  if (typeof raw.note === "string") d.note = raw.note.slice(0,20000);
  if (Array.isArray(raw.history)) d.history = raw.history.filter(h=>plain(h)&&typeof h.title==="string"&&typeof h.date==="string"&&Number.isFinite(h.correct)&&Number.isFinite(h.total)).slice(0,25);
  if (sessionIsValid(raw.session)) d.session = raw.session;
  if (plain(raw.pomodoro)&&["focus","break"].includes(raw.pomodoro.kind)&&Number.isFinite(raw.pomodoro.left)&&Number.isFinite(raw.pomodoro.end)) d.pomodoro = raw.pomodoro;
  return d;
}
function readProgress() {
  try { return restore(JSON.parse(localStorage.getItem(storageKey))); }
  catch { storageWorks = false; return defaultProgress(); }
}
let progress = readProgress();
// Las sesiones guardadas antes de añadir los enunciados oficiales conservan el marcador; se rellenan con el texto actual.
function refreshStaleOfficial(pool) {
  const s = progress.session;
  if (!s) return false;
  const byId = new Map(pool.filter(q=>q.type==="official"&&!/^Primera parte, /.test(q.prompt)).map(q=>[q.id,q]));
  let changed = false;
  for (const q of s.questions) {
    const fresh = q.type==="official"&&/^Primera parte, /.test(q.prompt)?byId.get(q.id):null;
    if (fresh) { q.prompt = fresh.prompt; q.options = fresh.options.slice(); changed = true; }
  }
  return changed;
}
if (refreshStaleOfficial([...past.theory,...[...cases,...past.cases].flatMap(c=>c.questions)])) save();
function save() {
  try { localStorage.setItem(storageKey,JSON.stringify(progress)); storageWorks = true; }
  catch { storageWorks = false; }
  document.querySelector(".footer span:last-child").textContent=storageWorks?"Progreso guardado en este navegador":"Progreso temporal · exporta una copia";
}
let bank = [];
let bankStatus = "loading";
const filter = {block:"",topic:"",origin:"",count:10,batch:""};
const study = {block:"",query:""};
const flash = {block:"",topic:"",due:false,index:0,current:"",flipped:false,view:"practice"};


function readStudyData(name, url) {
  if (location.protocol !== "file:") {
    return fetch(url).then(response => {
      if (!response.ok) throw Error(response.status);
      return response.json();
    });
  }

  globalThis.TAI_LOCAL_DATA ??= Object.create(null);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "estudio/local/" + encodeURIComponent(name) + ".js";
    script.addEventListener("load", () => {
      script.remove();
      const data = globalThis.TAI_LOCAL_DATA[name];
      delete globalThis.TAI_LOCAL_DATA[name];
      if (data) resolve(data);
      else reject(Error("Datos locales no válidos: " + name));
    }, {once:true});
    script.addEventListener("error", () => {
      script.remove();
      reject(Error("Datos locales no encontrados: " + name));
    }, {once:true});
    document.head.append(script);
  });
}

readStudyData("preguntas", "estudio/preguntas.json").then(data=>{
  if (!Array.isArray(data.preguntas) || !data.preguntas.every(responseIsValid)) throw Error("Banco no válido");
  bank = data.preguntas;
  bankStatus = "ready";
  if (refreshStaleOfficial(bank)) save();
}).catch(()=>{bankStatus="error";}).finally(()=>{
  if (["test","simulacros","mesa"].includes(route()[0])) render(false);
});

function route() {
  const [page,id] = location.hash.slice(1).split("/");
  return [names[page] ? page : "mesa", id];
}
function render(moveFocus = false) {
  const [page,id] = route();
  if (page==="temario"&&id?.startsWith("bloque-")&&id!==study.block){study.block=id;study.query="";}
  const views = {mesa:desk,temario:()=>syllabus(id),test:testView,tarjetas:cardsView,simulacros:mockView,supuestos:casesView,fuentes:sourcesView,sesion:sessionView};
  document.querySelector("#location-title").textContent=names[page];
  nav.forEach(link=>{
    if(link.hash==="#"+page) link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  });
  document.title=names[page]+" · Mesa TAI";
  root.innerHTML=views[page]();
  updateTimers();
  if (moveFocus) { root.focus({preventScroll:true}); window.scrollTo(0,0); }
}
function selectField(id,label,entries,current) {
  return '<label class="field grow">'+label+'<select id="'+id+'">'+entries.map(([key,text])=>'<option value="'+esc(key)+'"'+(key===current?" selected":"")+'>'+esc(text)+'</option>').join("")+'</select></label>';
}
const blockEntries = [["","Todos los bloques"],...Object.entries(blocks).map(([id,label])=>[id,id+" · "+label])];
const themeEntries = block => [["","Todos los temas"],...topics.filter(t=>!block||blockOf(t.id)===block).map(t=>[t.id,t.id+" · "+t.title])];
const bankMessage = () => bankStatus==="loading"?'<p role="status">Cargando el banco de preguntas…</p>':bankStatus==="error"?'<p role="alert">No se pudo leer el banco. Si estás usando el ZIP, extráelo entero y abre el index.html de la carpeta extraída. Si estás en la web, recarga la página.</p>':"";
const continueButton = () => progress.session && !progress.session.done ? '<a class="button secondary" href="#sesion">Continuar práctica</a>' : "";
function taskList() {
  return '<ul class="tasks">'+progress.tasks.map(t=>'<li class="'+(t.done?"done":"")+'"><label><input type="checkbox" data-task="'+esc(t.id)+'" '+(t.done?"checked":"")+'><span>'+esc(t.text)+'</span></label>'+button("×","remove-task",'class="quiet" data-id="'+esc(t.id)+'" aria-label="Quitar '+esc(t.text)+'"')+'</li>').join("")+'</ul><form class="task-entry" id="task-form"><input name="text" aria-label="Nueva tarea" maxlength="150" placeholder="Añadir una tarea" required><button type="submit">Añadir</button></form>';
}
function desk() {
  const complete = Object.keys(progress.topics).length;
  const summary = Object.entries(blocks).map(([id,title])=>{
    const group = topics.filter(t=>blockOf(t.id)===id);
    const count = group.filter(t=>progress.topics[t.id]).length;
    return '<a class="progress-item" href="#temario/bloque-'+id+'"><strong>Bloque '+id+'</strong><span>'+title+'</span><progress max="'+group.length+'" value="'+count+'" aria-label="Progreso del bloque '+id+'"></progress><small>'+count+' / '+group.length+' temas</small></a>';
  }).join("");
  const hero = '<section class="hero panel"><p class="edition">Convocatoria 2026</p><h1>Tu mesa de estudio</h1><p>Temario y práctica para la oposición de Técnicos Auxiliares de Informática.</p><div class="actions"><a class="button" href="#test">Preparar un test</a><a class="button secondary" href="#temario">Abrir el temario</a></div></section>';
  const plan = '<p>Si eliges Desarrollo para el práctico, practica SQL, programación y arquitectura con los casos II + III. Mantén un repaso corto y regular de redes y sistemas para la parte teórica.</p><div class="actions"><a class="button secondary" href="#temario/bloque-IV">Repasar redes y sistemas</a><a class="button secondary" href="#supuestos">Ver supuestos</a></div>';
  const clock = '<div class="inset"><div class="clock" id="pomo-clock" role="timer">25:00</div><p id="pomo-mode"></p><div class="actions">'+button("Empezar","pomo-toggle",'id="pomo-toggle"')+button("Reiniciar","pomo-reset",'class="quiet"')+button("Cambiar modo","pomo-mode",'class="quiet"')+'</div></div>';
  const note = '<textarea id="desk-note" aria-label="Notas rápidas" maxlength="20000" placeholder="Anota una duda o el próximo repaso…">'+esc(progress.note)+'</textarea>';
  return hero+'<div class="dashboard grid"><div class="stack">'+panel("Progreso del temario",'<div class="inset"><p class="progress-total"><strong>'+complete+' de '+topics.length+'</strong> temas repasados</p><div class="progress-grid">'+summary+'</div></div>')+panel("Preparación del examen",'<div class="inset">'+plan+'</div>')+panel("Últimos intentos",'<div class="inset">'+continueButton()+historyHTML()+'</div>')+'</div><div class="stack">'+panel("Pomodoro",clock,"timer-panel")+panel("Tareas",taskList())+panel("Notas rápidas",note,"note")+'</div></div>';
}
function historyHTML() {
  if(!progress.history.length)return '<p class="subtle">Tus ejercicios corregidos aparecerán aquí.</p>';
  const fmt = new Intl.DateTimeFormat("es-ES",{dateStyle:"medium"});
  return '<ul class="history-list">'+progress.history.slice(0,6).map(h=>'<li><strong>'+esc(h.title)+'</strong> · '+h.correct+'/'+h.total+' aciertos <small>'+esc(Number.isFinite(Date.parse(h.date))?fmt.format(new Date(h.date)):"")+'</small></li>').join("")+'</ul>';
}
function normalize(s) {return s.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().trim();}
function syllabus(id) {
  const block = id?.startsWith("bloque-") ? id.slice(7) : "";
  if (Object.hasOwn(blocks,block))return blockView(block);
  const t = topics.find(x=>x.id===id);
  if(t)return topicView(t);
  return heading("Temario","Programa de ingreso libre de 2026. Abre un bloque para encontrar sus temas.")+
    '<div class="list block-list">'+Object.entries(blocks).map(([id,name])=>{
      const group=topics.filter(t=>blockOf(t.id)===id);
      const done=group.filter(t=>progress.topics[t.id]).length;
      return '<a class="topic block-card" href="#temario/bloque-'+id+'"><span class="badge pastel">Bloque '+id+'</span><h2>'+esc(name)+'</h2><progress max="'+group.length+'" value="'+done+'" aria-label="Temas repasados del bloque '+id+'"></progress><small>'+group.length+' temas · '+done+' repasados</small></a>';
    }).join("")+'</div><p class="subtle results-note">'+external(sources.boe,"Ver el programa oficial en el BOE")+'</p>';
}
function blockView(block){
  const blockTopics=topics.filter(t=>blockOf(t.id)===block);
  return '<p class="breadcrumb"><a href="#temario">Temario</a> / Bloque '+block+'</p>'+
    heading("Bloque "+block+" · "+esc(blocks[block]),blockTopics.length+" temas. Abre cualquiera para consultar la teoría y practicar.")+
    '<div class="panel inset"><label class="field grow">Buscar dentro del bloque<input id="study-query" type="search" value="'+esc(study.query)+'" placeholder="Busca un tema o concepto"></label></div><div id="topic-list" class="list">'+syllabusList(block)+'</div>';
}
function topicView(t) {
  const block=blockOf(t.id);
  const doc=expanded.lessons[t.id];
  const i=topics.indexOf(t);
  const links=[topics[i-1],topics[i+1]].filter(x=>x&&blockOf(x.id)===block);
  const notes=doc?.notes||[];
  const noteHTML=notes.length?'<section class="panel inset source-notes"><h2>Notas de revisión</h2>'+notes.map(([title,text,url])=>'<h3>'+esc(title)+'</h3><p>'+esc(text)+' '+external(url,"Consultar la fuente")+'</p>').join("")+'</section>':"";
  const supplement=t.id==="I.8"?'<section class="panel inset"><h2>Lectura adicional sobre el ENS</h2>'+readingHTML("I.8-ENS")+'</section>':"";
  return '<nav class="breadcrumb" aria-label="Ruta del temario"><a href="#temario">Temario</a><span aria-hidden="true"> / </span><a href="#temario/bloque-'+block+'">Bloque '+block+'</a></nav>'+
    '<article class="topic-document"><header class="heading topic-heading"><p class="topic-reference">'+esc(t.id)+' · '+esc(blocks[block])+'</p><h1>'+esc(t.title)+'</h1></header>'+
    '<div class="stack"><section class="panel inset prose topic-summary"><h2>Resumen para el repaso</h2><div class="topic-intro">'+t.notes.split("\n\n").map(p=>'<p>'+esc(p)+'</p>').join("")+'</div><h3>Conceptos clave</h3><dl class="topic-glossary">'+t.concepts.map(([title,meaning])=>'<div><dt>'+esc(title)+'</dt><dd>'+esc(meaning)+'</dd></div>').join("")+'</dl><div class="actions topic-tools">'+
    button(progress.topics[t.id]?"✓ Tema repasado":"Marcar como repasado","mark-topic",'data-id="'+t.id+'" aria-pressed="'+!!progress.topics[t.id]+'"')+
    button("Test de este tema","topic-test",'class="secondary" data-id="'+t.id+'"')+
    button("Ver flashcards","topic-flash",'class="secondary" data-id="'+t.id+'"')+
    button("Descargar apunte .md","topic-md",'class="secondary" data-id="'+t.id+'"')+'</div></section>'+noteHTML+
    '<section class="panel inset reading"><h2>Temario desarrollado</h2>'+readingHTML(t.id)+'</section>'+supplement+
    '<div class="actions">'+links.map(x=>'<a class="button secondary" href="#temario/'+x.id+'">'+esc(x.id+" · "+x.title)+'</a>').join("")+'</div>'+
    '<p class="subtle">'+external(sources.boe,"Alcance oficial del Anexo V")+' · '+external(sources.og,"Apuntes y práctica complementarios")+'</p></div></article>';
}
const lessons = new Map();
const lessonPending = new Set();
const lessonChoice = {};
const lessonQuery = {};
function readLesson(id) {
  if(lessonPending.has(id)||lessons.has(id))return;
  lessonPending.add(id);
  readStudyData(id, "estudio/temas/"+encodeURIComponent(id)+".json").then(data=>{
    if(!Array.isArray(data.reading))throw Error("Datos de lectura inválidos");
    lessons.set(id,data);
  }).catch(()=>lessons.set(id,null)).finally(()=>{
    lessonPending.delete(id);
    const panel=document.querySelector('[data-reading="'+id+'"]');
    if(panel)panel.outerHTML=readingHTML(id);
  });
}
function readingHTML(id) {
  const attr='data-reading="'+id+'"';
  if(!lessons.has(id)){
    readLesson(id);
    return '<div '+attr+'><p role="status">Cargando la teoría del tema…</p></div>';
  }
  const doc=lessons.get(id);
  if(!doc)return '<div '+attr+'><p role="alert">No se pudo cargar la teoría. Si estás usando el ZIP, extráelo entero y abre el index.html de la carpeta extraída. Si estás en la web, recarga la página.</p></div>';
  const reading=doc.reading;
  if(!reading.length)return '<div '+attr+'><p>Consulta el resumen de este tema.</p></div>';
  const selected=lessonChoice[id]??0;
  const chapter=reading[selected]||reading[0];
  const opts=reading.map(({label},i)=>[String(i),label||("Punto "+(i+1))]);
  return '<div '+attr+'><div class="filters">'+selectField("lesson-choice-"+id,"Ir a un punto del tema",opts,String(selected))+
    '<label class="field grow">Buscar en el tema<input type="search" data-lesson-search="'+id+'" value="'+esc(lessonQuery[id]||"")+'" placeholder="Por ejemplo, garantías o clasificación"></label></div>'+
    '<div data-lesson-results="'+id+'" class="reading-results">'+lessonResults(id)+'</div><div class="lesson-page" data-lesson-page="'+id+'">'+
    '<div class="exercise-head"><p class="badge">Punto '+(selected+1)+' de '+reading.length+' · '+pagesText(chapter)+' del PDF</p>'+
    '<div class="actions">'+button("Anterior","read-prev",'class="secondary" data-id="'+id+'" '+(selected<1?"disabled":""))+
    button("Siguiente","read-next",'class="secondary" data-id="'+id+'" '+(selected===reading.length-1?"disabled":""))+'</div></div>'+
    '<div class="prose reading-text">'+readingTextHTML(chapter.text)+'</div></div></div>';
}
function pagesText(c) {
  return c.pageEnd&&c.pageEnd!==c.page?"págs. "+c.page+"–"+c.pageEnd:"pág. "+c.page;
}
function readingTextHTML(text) {
  try { return TAI_FORMAT.render(text, esc); }
  catch { return text.split(/\r?\n\s*\r?\n/).map(p=>p.trim()).filter(Boolean).map(p=>'<p>'+esc(p)+'</p>').join(""); }
}
function lessonResults(id){
  const q=normalize(lessonQuery[id]||"");
  if(q.length<2)return "";
  const matches=lessons.get(id).reading.map((p,i)=>({...p,i})).filter(p=>normalize(p.text).includes(q));
  return '<p role="status">'+matches.length+' puntos coinciden'+(matches.length>15?" · Mostrando los primeros 15":"")+'</p>'+
    (matches.length?'<div class="actions">'+matches.slice(0,15).map(p=>button(p.label||("Punto "+(p.i+1)),"read-jump",'class="secondary" data-id="'+id+'" data-index="'+p.i+'"')).join("")+'</div>':"");
}
function refreshReading(id,focusContent=false){
  const panel=document.querySelector('[data-reading="'+id+'"]');
  if(!panel)return;
  panel.outerHTML=readingHTML(id);
  if(focusContent)document.querySelector('[data-reading="'+id+'"]')?.scrollIntoView({block:"start"});
}
function syllabusList(block) {
  const query = normalize(study.query);
  const subset = topics.filter(t=>blockOf(t.id)===block&&normalize([t.id,t.title,t.notes,...t.concepts.flat()].join(" ")).includes(query));
  return subset.length?subset.map(t=>'<a class="topic" href="#temario/'+t.id+'"><span class="badge'+(progress.topics[t.id]?' pastel':'')+'">'+t.id+(progress.topics[t.id]?' · Repasado':'')+'</span><h2>'+esc(t.title)+'</h2><small>'+esc(t.concepts.map(c=>c[0]).join(" · "))+'</small></a>').join(""):'<p class="empty">Ningún tema coincide con la búsqueda.</p>';
}

function testCatalog() {
  const current=filter.block;
  const group=expanded.tests.filter(item=>item.count>0&&(!current||blockOf(item.topic)===current));
  return '<section class="panel inset topic-tools"><h2>Todos los tests del temario</h2><p class="subtle">'+(current?"Mostrando las baterías del bloque "+current+".":"Selecciona una batería para practicar su selección de preguntas.")+'</p>'+
  '<div class="list">'+group.map(item=>'<article class="topic"><span class="badge">'+item.topic+' · '+item.count+' preguntas</span><h3>'+esc(item.title)+'</h3><small>'+esc(item.doc==="b1_1"?"Constitución, Cortes y Gobierno":topicName(item.topic))+'</small>'+
  button(filter.batch===item.id?"Seleccionado":"Usar este test","choose-batch",'class="secondary" data-id="'+esc(item.id)+'" aria-pressed="'+(filter.batch===item.id)+'"')+'</article>').join("")+'</div></section>';
}
function eligible() {
  return bank.filter(q=>(!filter.block||blockOf(q.topic)===filter.block)&&(!filter.topic||q.topic===filter.topic)&&(!filter.origin||q.type===filter.origin)&&(!filter.batch||q.origin?.catalogue===filter.batch));
}
function testView() {
  const pool = eligible();
  const picked=expanded.tests.find(x=>x.id===filter.batch);
  const count = Math.min(Math.max(1,filter.count),pool.length || 1);
  return heading("Tests","Configura una selección por bloque, tema, origen y cantidad, o elige una de las baterías del temario.")+
  '<form class="panel inset" id="test-form"><div class="filters">'+selectField("test-block","Bloque",blockEntries,filter.block)+
  selectField("test-topic","Tema",themeEntries(filter.block),filter.topic)+
  selectField("test-origin","Origen",[["","Mixto"],["temario","Mis apuntes"],["original","Práctica original"],["official","Exámenes anteriores · INAP"]],filter.origin)+
  '<label class="field">Preguntas<input id="test-count" type="number" step="1" min="1" max="'+Math.max(1,pool.length)+'" required value="'+count+'"></label></div>'+
  (picked?'<p class="results-note"><strong>Batería seleccionada</strong> · '+esc(picked.title)+' '+button("Quitar selección","clear-batch",'class="quiet"')+'</p>':"")+
  bankMessage()+'<p class="results-note" aria-live="polite">'+(bankStatus==="ready"?pool.length+" preguntas disponibles con esos filtros.":"")+'</p>'+
  '<div class="actions"><button type="submit" '+(pool.length?"":"disabled")+'>Empezar test</button>'+continueButton()+'</div></form>'+
  '<p class="subtle results-note">En las preguntas de tus apuntes, la corrección indica la página de origen y si usa la plantilla original. Las preguntas de exámenes anteriores del INAP incluyen el enunciado y las opciones completas.</p>'+testCatalog();
}
function studyQuestionSource(q) {
  if(q.type!=="temario"||!q.origin)return "";
  const {document,section,number,page,keyPage,review}=q.origin;
  const id=typeof document==="string"?/b([1-4])_(\d+)/.exec(document):null;
  const label=id?["","I","II","III","IV"][Number(id[1])]+"."+id[2]:"";
  return '<p class="question-source"><span class="badge pastel">'+(review==="contrastada"?"Respuesta actualizada":"Plantilla del temario")+'</span> '+
    (label&&topicName(label)?'<a href="#temario/'+label+'">'+esc(label)+'</a> · ':"")+
    esc(section)+' · pregunta '+esc(number)+' · pág. '+esc(page)+' · solución en pág. '+esc(keyPage)+'</p>';
}

const flashCards = topics.flatMap(t=>[...t.concepts,...(extraCards.find(x=>x.id===t.id)?.cards||[])].map(([front,back],i)=>({id:t.id+"-"+i,topic:t.id,front,back})));
function cardsView() {
  const scope = flashCards.filter(c=>(!flash.block||blockOf(c.topic)===flash.block)&&(!flash.topic||c.topic===flash.topic));
  const pending = scope.filter(c=>(progress.cards[c.id]?.due||0)<=Date.now());
  const deck = flash.due ? pending : scope;
  let index = deck.findIndex(c=>c.id===flash.current);
  if(index<0)index=Math.min(flash.index,Math.max(0,deck.length-1));
  flash.index=index;
  const card = deck[index];
  if(card)flash.current=card.id;
  const content = card?'<article class="study-card">'+topicBadge(card.topic)+'<h2>'+esc(card.front)+'</h2>'+(flash.flipped?'<p>'+esc(card.back)+'</p>':'<p class="subtle">Intenta explicarlo en voz alta antes de ver la respuesta.</p>')+'<div class="actions">'+(flash.flipped?button("Repasar mañana","flash-hard")+button("Recordada","flash-good"):button("Mostrar respuesta","flash-flip"))+'</div></article><div class="actions topic-tools">'+button("Anterior","flash-prev",'class="secondary"')+' <span>'+(index+1)+' de '+deck.length+'</span> '+button("Siguiente","flash-next",'class="secondary"')+'</div>':'<p class="empty">No tienes tarjetas pendientes con esta selección. Puedes mostrar todas.</p>';
  const catalogue=deck.length?'<div class="card-catalogue">'+deck.map(item=>'<details class="topic"><summary>'+topicBadge(item.topic)+' <strong>'+esc(item.front)+'</strong></summary><p>'+esc(item.back)+'</p></details>').join("")+'</div>':'<p class="empty">No hay tarjetas que coincidan con los filtros.</p>';
  const switchView='<div class="actions topic-tools">'+button(flash.view==="practice"?"Ver todas las tarjetas":"Practicar una a una","flash-view",'class="secondary"')+'</div>';
  return heading("Flashcards",flashCards.length+" tarjetas de los 34 temas. Puedes ver la colección o practicar con repaso espaciado.")+'<div class="panel inset"><div class="filters">'+selectField("flash-block","Bloque",blockEntries,flash.block)+selectField("flash-topic","Tema",themeEntries(flash.block),flash.topic)+'<label><input id="flash-due" type="checkbox" '+(flash.due?"checked":"")+'> Solo pendientes</label></div><p class="results-note">'+pending.length+' pendientes de '+scope.length+' tarjetas</p>'+switchView+(flash.view==="catalogue"?catalogue:content)+'</div>';
}
function mockView() {
  const templates=[["a","Simulacro Taller","80 de teoría y un supuesto de becas o red de bibliotecas."],["b","Simulacro Oficina","80 de teoría y un supuesto de inventario o continuidad."],["mix","Simulacro mixto","Teoría original y preguntas oficiales del INAP."],["past","Simulacro 2024 + 2023","Cuadernillo de 2024 y dos supuestos híbridos con preguntas de 2023."]];
  return heading("Simulacros","120 minutos compartidos entre 80 preguntas teóricas y 20 de un único supuesto. El resultado muestra la puntuación directa de cada parte.")+bankMessage()+continueButton()+
    '<div class="list">'+templates.map(([id,title,desc])=>{
      const choices = id==="past"?past.cases:id==="a"?[cases[0],cases[2]]:[cases[1],cases[3]];
      return '<section class="panel inset"><h2>'+title+'</h2><p>'+desc+'</p><form class="filters mock-form" data-id="'+id+'">'+selectField("mock-"+id,"Supuesto",choices.map(c=>[c.id,c.track+" · "+c.title]),choices[0].id)+'<button type="submit" '+(id==="past"||bankStatus==="ready"?"":"disabled")+'>Iniciar</button></form></section>';
    }).join("")+'</div><p class="subtle results-note">Los simulacros originales usan 80 + 20 preguntas puntuables. El híbrido de 2024/2023 ya incorpora las sustituciones de teoría de 2024 que corresponden al modelo A.</p><p>'+external(sources.ogExams,"Ver más exámenes por convocatoria")+' · '+external(sources.official2026,"INAP · ejercicio de mayo de 2026")+'</p>';
}
function casesView() {
  return heading("Supuestos prácticos","Practica Desarrollo (II + III) o Sistemas (II + IV). Cada caso original incluye seis preguntas vinculadas al escenario y catorce de repaso relacionadas.")+continueButton()+'<div class="list">'+[...cases,...past.cases].map(c=>'<section class="panel inset"><span class="badge pastel">'+esc(c.track)+'</span><h2 class="results-note">'+esc(c.title)+'</h2><p>'+esc(c.story)+'</p>'+button("Practicar 20 preguntas","start-case",'data-id="'+esc(c.id)+'"')+'</section>').join("")+'</div>';
}
function sourcesView() {
  const links=[
    ["BOE · Convocatoria 2026 (Anexo V)",sources.boe,"Referencia del índice, alcance y formato de ingreso libre del Estado."],["BOE · Código normativo de TAI",sources.code,"Legislación para ampliar el bloque I."],
    ["INAP · 2024",sources.official2024,"Convocatoria, modelos y documentación de examen."],["INAP · 2026",sources.official2026,"Procedimiento de la convocatoria 2025, examinada en 2026."],["INAP · Plantillas definitivas del ejercicio de 2026",sources.key2026,"Incluye plantillas definitivas A y B."],
    ["Oposiciones Gratis",sources.og,"Índice y ejercicios externos ordenados por los mismos cuatro bloques."],["Oposita TAI",sources.oposita,"Consulta externa con recursos públicos y material comercial."],["Ayuntamiento de Madrid",sources.madrid,"Material municipal complementario. Comprueba el alcance para el examen de la AGE en el BOE."],["Opositai",sources.vercel,"Enlace complementario facilitado para consultar el temario."],["Gritnook",sources.grit,"Referencia externa facilitada para el proyecto."],["TAI Estudio · 2024",sources.mirror2024,"Alternativa en HTML para leer y localizar las preguntas del cuadernillo."],["TAI Estudio · 2023",sources.mirror2023,"Alternativa en HTML para localizar las preguntas de 2023."]
  ];
  return heading("Fuentes","El Anexo V del BOE es la referencia de cobertura. Cada tema combina el resumen de repaso con la teoría de tus apuntes adaptada a la web.")+'<div class="list">'+links.map(([name,url,desc])=>'<article class="panel inset"><h2>'+external(url,name)+'</h2><p>'+esc(desc)+'</p></article>').join("")+'</div>';
}
function shuffle(items) {
  const shuffled = items.slice();
  for(let i=shuffled.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];
  }
  return shuffled;
}
function sample(pool,count) {
  const primary=[], repeated=[], families=new Set();
  for (const q of shuffle(pool)){
    if(q.family&&families.has(q.family))repeated.push(q);
    else { if(q.family)families.add(q.family); primary.push(q); }
  }
  return shuffle([...primary,...repeated].slice(0,count));
}
function prepareQuestion(question) {
  if(question.type==="official"||question.fixedOrder)return {...question};
  const pairs=shuffle(question.options.map((text,i)=>({text,i})));
  return {...question,options:pairs.map(p=>p.text),answer:pairs.findIndex(p=>p.i===question.answer)};
}
function startSession(title,theory,practical=[],seconds=0,scenario="") {
  if(progress.session&&!progress.session.done&&!window.confirm("Ya tienes una práctica en curso. ¿Quieres sustituirla por esta?"))return;
  const questions=[...theory.map(q=>({...q,section:"Teoría"})),...practical.map(q=>({...q,section:"Supuesto"}))].map(prepareQuestion);
  if(!questions.length)return;
  progress.session={title,questions,index:0,answers:{},flags:{},ends:seconds?Date.now()+seconds*1000:0,scenario,done:false};
  save();
  if(location.hash==="#sesion")render(true);
  else location.hash="sesion";
}
function startMock(id,selected) {
  const chosen = [...cases,...past.cases].find(c=>c.id===selected);
  if(!chosen)return;
  if(id==="past"){startSession("Simulacro 2024 + 2023",past.theory,chosen.questions,7200,chosen.story);return;}
  if(bankStatus!=="ready")return;
  const titles={a:"Simulacro Taller",b:"Simulacro Oficina",mix:"Simulacro mixto"};
  const distribution=[["I",22],["II",14],["III",22],["IV",22]];
  const theory=distribution.flatMap(([block,count])=>{
    const candidates=bank.filter(q=>blockOf(q.topic)===block);
    const official=candidates.filter(q=>q.type==="official");
    const originals=candidates.filter(q=>q.type==="original");
    return id==="mix"?shuffle([...sample(official,5),...sample(originals,count-5)]):sample(originals,count);
  });
  startSession(titles[id],theory,chosen.questions,7200,chosen.story);
}
function getCount(questions,answers) {
  let correct=0,wrong=0;
  for(const q of questions){
    if(!Object.hasOwn(answers,q.slot))continue;
    if(answers[q.slot]===q.answer)correct++;
    else wrong++;
  }
  return {correct,wrong,blank:questions.length-correct-wrong,total:questions.length,net:correct-wrong/3};
}
function taggedQuestions(s){return s.questions.map((q,slot)=>({...q,slot}));}
function finish(timed=false) {
  const s=progress.session;
  if(!s||s.done)return;
  if(!timed && !document.querySelector("#finish-dialog")?.open){document.querySelector("#finish-dialog")?.showModal();return;}
  document.querySelector("#finish-dialog")?.close();
  s.done=true;
  s.timed=timed;
  const tally=getCount(taggedQuestions(s),s.answers);
  progress.history.unshift({title:s.title,date:iso(),correct:tally.correct,total:tally.total});
  progress.history=progress.history.slice(0,25);
  save();
  if(route()[0]==="sesion")render(true);
}
function officialLinks(q) {
  return '<p class="actions">'+external(q.link,"Abrir cuadernillo "+q.year)+'<span aria-hidden="true">·</span>'+external(q.mirror,"Versión web "+q.year)+'</p>';
}
function sessionView() {
  const s=progress.session;
  if(!s)return heading("Sesión de práctica")+'<p class="empty">Todavía no hay una sesión. <a href="#test">Preparar un test</a></p>';
  if(s.done)return resultView(s);
  const title=esc(s.title);
  const q=s.questions[s.index];
  const positions=s.questions.map((item,i)=>button(String(i+1),"jump",'data-index="'+i+'" aria-label="Pregunta '+(i+1)+(Object.hasOwn(s.answers,i)?', contestada':'')+(s.flags[i]?', marcada':'')+'"'+(i===s.index?' aria-current="step"':'')+' class="'+(Object.hasOwn(s.answers,i)?'answered ':'')+(s.flags[i]?'flagged ':'')+(i===s.index?'current':'')+'"')).join("");
  const firstPractical=s.questions.findIndex(question=>question.section==="Supuesto");
  const sectionNumber=q.section==="Supuesto"?s.index-firstPractical+1:s.index+1;
  const status='<span class="badge pastel">'+q.section+' · '+sectionNumber+'</span> '+topicBadge(q.topic)+(q.type==="official"?' <span class="badge">INAP · '+q.year+'</span>':q.related?' <span class="badge">Repaso relacionado</span>':"");
  const question='<div class="exercise-head"><p>'+status+'</p><p class="mono">'+Object.keys(s.answers).length+' / '+s.questions.length+' contestadas</p></div>'+
    (q.section==="Supuesto"&&s.scenario?'<details class="case-story" '+(sectionNumber===1?"open":"")+'><summary>Enunciado del supuesto</summary><p>'+esc(s.scenario)+'</p></details>':"")+
    '<h2 class="question" id="question-title" tabindex="-1">'+esc(q.prompt)+'</h2>'+
    (q.type==="official"?"":studyQuestionSource(q))+
    '<div class="option-list" role="group" aria-labelledby="question-title">'+q.options.map((text,i)=>'<label class="option"><input type="radio" name="answer" value="'+i+'" '+(s.answers[s.index]===i?"checked":"")+'><b>'+"ABCD"[i]+'</b>'+"<span>"+esc(text)+"</span>"+'</label>').join("")+'</div>'+
    '<div class="actions">'+button("Anterior","prev-question",'class="secondary" '+(s.index===0?"disabled":""))+button("Siguiente","next-question",(s.index===s.questions.length-1?"disabled":""))+button("Dejar en blanco","blank",'class="quiet"')+button(s.flags[s.index]?"Quitar marca":"Marcar para revisar","flag",'class="quiet" aria-pressed="'+!!s.flags[s.index]+'"')+'</div>';
  return heading(title,(s.ends?'<span class="mono" id="session-clock" role="timer"></span> · ':"")+'Pregunta '+(s.index+1)+' de '+s.questions.length)+
    '<div class="panel inset">'+question+'</div><div class="qnum" aria-label="Ir a una pregunta">'+positions+'</div><div class="actions topic-tools">'+button("Entregar práctica","finish")+'<a class="button secondary" href="#mesa">Guardar y salir</a></div>'+
    '<dialog id="finish-dialog" aria-labelledby="finish-title"><h2 id="finish-title">¿Entregar práctica?</h2><p>Podrás ver la corrección. Las preguntas en blanco puntúan cero.</p><div class="actions">'+button("Entregar","confirm-finish")+button("Seguir practicando","cancel-finish",'class="secondary"')+'</div></dialog>';
}
function resultView(s) {
  const questions=taggedQuestions(s);
  const sections=[...new Set(questions.map(q=>q.section))];
  const metrics=(name,info)=>'<section class="panel inset"><h2>'+name+'</h2><div class="metric-layout">'+[[info.correct,"Aciertos"],[info.wrong,"Errores"],[info.blank,"Blancos"],[scores.format(info.net)+" / "+info.total,"Puntuación directa"],[scores.format(Math.max(0,info.net)/info.total*10),"Nota sobre 10"]].map(([n,label])=>'<div class="metric"><strong>'+n+'</strong>'+label+'</div>').join("")+'</div></section>';
  const sectionsHTML=(sections.length>1?metrics("Total del test",getCount(questions,s.answers)):"")+sections.map(name=>metrics(name,getCount(questions.filter(q=>q.section===name),s.answers))).join("");
  const answerKey=(q,i)=>"ABCD"[i]+" · "+esc(q.options[i]);
  const review=questions.map((q,i)=>{
    const choice=s.answers[i];
    const verdict=choice===undefined?"En blanco":choice===q.answer?"Acierto":"Error";
    return '<details '+(verdict==="Error"?"open":"")+'><summary><strong class="'+(verdict==="Acierto"?"correct":verdict==="Error"?"incorrect":"")+'">'+verdict+'</strong> · '+(i+1)+'. '+esc(q.prompt)+(q.type==="official"?" · "+q.year:"")+'</summary><p>Tu respuesta: '+(choice===undefined?"En blanco":answerKey(q,choice))+'<br>Solución: '+answerKey(q,q.answer)+'</p><p>'+esc(q.explanation)+'</p>'+studyQuestionSource(q)+(q.type==="official"?officialLinks(q)+'<p>'+external(q.keyLink,"Ver plantilla")+'</p>':q.reference?'<p>'+external(q.reference,"Consultar la fuente del tema")+'</p>':"")+'</details>';
  }).join("");
  return heading("Corrección",esc(s.title)+(s.timed?" · Tiempo agotado":""))+'<div class="stack">'+sectionsHTML+'</div><p class="subtle results-note">Puntuación directa = aciertos − errores ÷ 3, sobre el número de preguntas que muestra cada bloque. La nota sobre 10 es solo orientativa (puntuación directa ÷ preguntas × 10); la calificación oficial depende de los baremos que fije el tribunal.</p><div class="panel inset review"><h2>Revisión de preguntas</h2>'+review+'</div><div class="actions topic-tools"><a href="#test" class="button">Preparar otro test</a><a href="#mesa" class="button secondary">Volver a mi mesa</a></div>';
}
const asClock = n => String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const pomodoroSeconds = p => p.end?Math.max(0,Math.ceil((p.end-Date.now())/1000)):p.left;
function updateTimers() {
  const p=progress.pomodoro;
  const remaining=pomodoroSeconds(p);
  if(p.end&&!remaining){p.end=0;p.left=0;save();}
  const clock=document.querySelector("#pomo-clock");
  if(clock){
    clock.textContent=asClock(remaining);
    document.querySelector("#pomo-toggle").textContent=p.end?"Pausar":remaining?"Empezar":"Volver a empezar";
    document.querySelector("#pomo-mode").textContent=(p.kind==="focus"?"Estudio · 25 min":"Descanso · 5 min")+(remaining?"":" · Tiempo terminado");
  }
  const s=progress.session;
  if(!s||s.done||!s.ends)return;
  const seconds=Math.max(0,Math.ceil((s.ends-Date.now())/1000));
  const display=document.querySelector("#session-clock");
  if(display)display.textContent=asClock(seconds);
  if(!seconds)finish(true);
}
function download(name,text,kind) {
  const url=URL.createObjectURL(new Blob([text],{type:kind}));
  const link=document.createElement("a");
  link.href=url;link.download=name;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1200);
}
function topicMarkdown(t) {
  return "# "+t.id+" · "+t.title+"\n\n"+t.notes+"\n\n## Conceptos clave\n\n"+t.concepts.map(([title,meaning])=>"- **"+title+".** "+meaning).join("\n")+"\n\n## Fuentes\n\n- [Programa oficial, Anexo V]("+sources.boe+")\n- [Ampliación y práctica]("+sources.og+")\n";
}
function moveIndex(s,index) {
  s.index=Math.max(0,Math.min(s.questions.length-1,index));
  save();
  render();
  document.querySelector("#question-title")?.focus({preventScroll:true});
  window.scrollTo(0,0);
}
root.addEventListener("input",e=>{
  if(e.target.id==="desk-note"){progress.note=e.target.value;save();}
  if(e.target.id==="study-query"){
    study.query=e.target.value;
    document.querySelector("#topic-list").innerHTML=syllabusList(route()[1]?.slice(7)||"");
  }
  if(e.target.dataset.lessonSearch){
    const id=e.target.dataset.lessonSearch;
    lessonQuery[id]=e.target.value;
    document.querySelector('[data-lesson-results="'+id+'"]').innerHTML=lessonResults(id);
  }
  if(e.target.id==="test-count"&&e.target.valueAsNumber>=1)filter.count=e.target.valueAsNumber;
});
function resetFlash() {flash.index=0;flash.current="";flash.flipped=false;}
root.addEventListener("change",e=>{
  const target=e.target;
  if(target.matches("[data-task]")){
    const task=progress.tasks.find(t=>t.id===target.dataset.task);
    if(task){task.done=target.checked;save();target.closest("li").classList.toggle("done",task.done);}
  }
  if(target.name==="answer"&&progress.session&&!progress.session.done){
    const s=progress.session;s.answers[s.index]=Number(target.value);save();
    const id=target.value;render();root.querySelector('[name="answer"][value="'+id+'"]')?.focus({preventScroll:true});return;
  }
  const id=target.id;
  if(id.startsWith("lesson-choice-")){
    const lesson=id.slice("lesson-choice-".length);
    lessonChoice[lesson]=Number(target.value);
    refreshReading(lesson);
    document.getElementById(id)?.focus();
    return;
  }
  const actions={
    "test-block":()=>{filter.block=target.value;filter.topic="";filter.batch="";},
    "test-topic":()=>{filter.topic=target.value;filter.batch="";},
    "test-origin":()=>{filter.origin=target.value;filter.batch="";},
    "flash-block":()=>{flash.block=target.value;flash.topic="";resetFlash();},
    "flash-topic":()=>{flash.topic=target.value;resetFlash();},
    "flash-due":()=>{flash.due=target.checked;resetFlash();}
  };
  if(actions[id]){actions[id]();render();document.getElementById(id)?.focus({preventScroll:true});}
});
root.addEventListener("submit",e=>{
  e.preventDefault();
  const form=e.target;
  if(form.id==="task-form"){
    const input=form.elements.namedItem("text");
    const title=input.value.trim();
    if(title&&progress.tasks.length<200){progress.tasks.push({id:String(Date.now()),text:title,done:false});save();render();document.querySelector("#task-form input")?.focus();}
  } else if(form.id==="test-form"){
    const pool=eligible();
    const count=Math.floor(Number(document.querySelector("#test-count").value));
    if(count>=1&&count<=pool.length){
      filter.count=count;
      const chosen=expanded.tests.find(x=>x.id===filter.batch);
      startSession(chosen?"Test de apuntes · "+chosen.topic+" · "+chosen.title:filter.topic?"Test · "+topicName(filter.topic):filter.block?"Test · Bloque "+filter.block:"Test general",sample(pool,count));
    }
  } else if(form.matches(".mock-form"))startMock(form.dataset.id,form.querySelector("select").value);
});
root.addEventListener("click",e=>{
  const b=e.target.closest("[data-do]");
  if(!b)return;
  const {do:action,id}=b.dataset;
  const s=progress.session;
  const p=progress.pomodoro;
  if(action==="choose-batch"){
    const match=expanded.tests.find(x=>x.id===id);
    if(!match)return;
    filter.batch=id;
    filter.block=blockOf(match.topic);
    filter.topic="";
    filter.origin="temario";
    render();
    document.querySelector("#test-count")?.focus();
    return;
  }
  if(action==="clear-batch"){filter.batch="";render();document.querySelector("#test-count")?.focus();return;}
  if(action.startsWith("read-")){
    const n=lessons.get(id)?.reading.length;
    if(!n)return;
    const prev=lessonChoice[id]??0;
    lessonChoice[id]=action==="read-jump"?Number(b.dataset.index):Math.max(0,Math.min(n-1,prev+(action==="read-next"?1:-1)));
    refreshReading(id,action==="read-jump");
    document.querySelector('[data-reading="'+id+'"] [data-do="'+action+'"]:not(:disabled)')?.focus({preventScroll:true});
    return;
  }
  if(action==="flash-view"){flash.view=flash.view==="practice"?"catalogue":"practice";render();root.querySelector('[data-do="flash-view"]')?.focus();return;}
  if(action==="remove-task"){progress.tasks=progress.tasks.filter(t=>t.id!==id);save();render();return;}
  if(action==="mark-topic"){ if(progress.topics[id])delete progress.topics[id];else progress.topics[id]=true;save();render();root.querySelector('[data-do="mark-topic"]')?.focus();return;}
  if(action==="topic-test"){filter.block=blockOf(id);filter.topic=id;filter.origin="";filter.batch="";location.hash="test";return;}
  if(action==="topic-flash"){flash.block=blockOf(id);flash.topic=id;flash.due=false;flash.view="practice";resetFlash();location.hash="tarjetas";return;}
  if(action==="topic-md"){const t=topics.find(x=>x.id===id);if(t)download("TAI-"+id+".md",topicMarkdown(t),"text/markdown;charset=utf-8");return;}
  if(action==="start-case"){const c=[...cases,...past.cases].find(x=>x.id===id);if(c)startSession(c.title,[],c.questions,0,c.story);return;}
  if(action.startsWith("pomo-")){
    if(action==="pomo-toggle"){
      if(p.end){p.left=pomodoroSeconds(p);p.end=0;}
      else p.end=Date.now()+(p.left|| (p.kind==="focus"?1500:300))*1000;
    }else{
      if(action==="pomo-mode")p.kind=p.kind==="focus"?"break":"focus";
      p.end=0;p.left=p.kind==="focus"?1500:300;
    }
    save();updateTimers();return;
  }
  if(action.startsWith("flash-")){
    if(action==="flash-flip"){flash.flipped=true;render();root.querySelector('[data-do="flash-good"]')?.focus({preventScroll:true});return;}
    if(action==="flash-good"||action==="flash-hard"){
      const remembered=action==="flash-good";
      const intervals=[1,3,7,14,30];
      const previous=progress.cards[flash.current]?.level;
      const level=remembered?Math.min((previous??0)+1,intervals.length-1):0;
      progress.cards[flash.current]={level,due:Date.now()+intervals[level]*86400000};
      if(!flash.due)flash.index++;
      save();
    }
    if(action==="flash-next")flash.index++;
    if(action==="flash-prev")flash.index=Math.max(0,flash.index-1);
    flash.current="";flash.flipped=false;render();root.querySelector('[data-do="flash-flip"]')?.focus({preventScroll:true});return;
  }
  if(!s||s.done)return;
  if(action==="prev-question")moveIndex(s,s.index-1);
  if(action==="next-question")moveIndex(s,s.index+1);
  if(action==="jump")moveIndex(s,Number(b.dataset.index));
  if(action==="blank"){delete s.answers[s.index];save();render();root.querySelector('[data-do="blank"]')?.focus();}
  if(action==="flag"){if(s.flags[s.index])delete s.flags[s.index];else s.flags[s.index]=true;save();render();root.querySelector('[data-do="flag"]')?.focus();}
  if(action==="finish"||action==="confirm-finish")finish();
  if(action==="cancel-finish")document.querySelector("#finish-dialog")?.close();
});
document.querySelector("#backup-button").addEventListener("click",()=>document.querySelector("#backup-dialog").showModal());
document.querySelector("#export-button").addEventListener("click",()=>download("Mesa-TAI-progreso.json",JSON.stringify({version:1,data:progress},null,2),"application/json"));
document.querySelector("#import-file").addEventListener("change",async e=>{
  const file=e.target.files[0];
  const message=document.querySelector("#backup-message");
  if(!file)return;
  try {
    if(file.size>3000000)throw Error("Tamaño");
    const data=JSON.parse(await file.text());
    if(data.version!==1||!plain(data.data)||!plain(data.data.topics)||!Array.isArray(data.data.history))throw Error("Formato");
    if(!window.confirm("¿Sustituir el progreso actual por el de esta copia?")){message.textContent="Importación cancelada.";return;}
    progress=restore(data.data);save();render();message.textContent="Progreso importado.";
  }catch{message.textContent="El archivo no es una copia válida de Mesa TAI.";}
  finally{e.target.value="";}
});
document.querySelector(".skip").addEventListener("click",e=>{e.preventDefault();root.focus();});
window.addEventListener("hashchange",()=>render(true));
render();
setInterval(updateTimers,300);
