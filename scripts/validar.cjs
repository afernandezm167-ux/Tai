const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname,"..");
for(const asset of ["temario.js","contenido.js","temario-ampliado.js","repaso.js"])require(path.join(root,"assets",asset));
const {TAI_TOPICS:topics,TAI_CONTENT:meta,TAI_EXPANDED:expanded,TAI_EXTRA_CARDS:extra}=globalThis;
const {preguntas:bank, convocatoria}=JSON.parse(fs.readFileSync(path.join(root,"estudio","preguntas.json"),"utf8"));
const topicIds=new Set(topics.map(t=>t.id));
assert.equal(convocatoria,"BOE-A-2026-24839");
assert.equal(topicIds.size,34);
assert.equal(extra.length,34);
assert.equal(topics.reduce((n,t)=>n+t.concepts.length,0)+extra.reduce((n,t)=>n+t.cards.length,0),204);
assert.equal(new Set(bank.map(q=>q.id)).size,bank.length);
assert.equal(Object.keys(expanded.lessons).length,35);
for(const [id,item] of Object.entries(expanded.lessons)){
  assert.ok(topicIds.has(id)||id==="I.8-ENS",id);
  const doc=JSON.parse(fs.readFileSync(path.join(root,"estudio","temas",id+".json"),"utf8"));
  assert.equal(doc.id,id);
  assert.equal(doc.reading.length,item.readingPages);
  assert.ok(doc.reading.length>0,id);
  for(const entry of doc.reading)assert.ok(Number.isInteger(entry.page)&&entry.text.length>=65,id);
}
function question(q) {
  assert.ok(q.prompt&&q.explanation,q.id);
  assert.equal(q.options.length,4,q.id);
  assert.equal(new Set(q.options).size,4,q.id);
  assert.ok(Number.isInteger(q.answer)&&q.answer>=0&&q.answer<4,q.id);
  if(q.type==="official")assert.ok(q.link&&q.mirror&&q.keyLink&&q.year&&q.number,q.id);
  if(q.type==="temario")assert.ok(q.origin?.number&&q.origin?.page>0&&q.origin?.keyPage>=q.origin?.page,q.id);
}
for (const [block,total] of [["I",9],["II",6],["III",9],["IV",10]]) {
  const blockQuestions=bank.filter(q=>q.topic.startsWith(block+"."));
  assert.ok(blockQuestions.length>=100,block);
  assert.equal(blockQuestions.length,expanded.counts[block]);
  assert.ok(blockQuestions.some(q=>q.type==="official")&&blockQuestions.some(q=>q.type==="temario"),block);
  for(let n=1;n<=total;n++)assert.ok(topicIds.has(block+"."+n)&&blockQuestions.some(q=>q.topic===block+"."+n),block+"."+n);
  console.log("Bloque "+block+" · "+blockQuestions.length+" preguntas");
}
for(const batch of expanded.tests)assert.equal(batch.count,bank.filter(q=>q.origin?.catalogue===batch.id).length,batch.id);
assert.equal(expanded.imported,bank.filter(q=>q.type==="temario").length);
bank.forEach(q=>{assert.ok(topicIds.has(q.topic),q.id);question(q);});
for(const c of [...meta.cases,...meta.past.cases]){
  assert.equal(c.questions.length,20,c.id);
  assert.equal(new Set(c.questions.map(q=>q.id)).size,20,c.id);
  c.questions.forEach(question);
}
assert.equal(meta.past.theory.length,80);
meta.past.theory.forEach(question);
console.log("34 temas, 204 flashcards, "+bank.length+" preguntas y "+(meta.cases.length+meta.past.cases.length)+" supuestos");
