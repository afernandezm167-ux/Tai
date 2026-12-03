const fs = require("node:fs");
const path = require("node:path");

const study = path.join(__dirname, "..", "estudio");
const local = path.join(study, "local");
const check = process.argv.includes("--check");
const lessons = fs.readdirSync(path.join(study, "temas"))
  .filter(name => name.endsWith(".json"))
  .sort();
const sources = ["preguntas.json", ...lessons.map(name => path.join("temas", name))];

if (!check) fs.mkdirSync(local, {recursive:true});

for (const source of sources) {
  const name = path.basename(source, ".json");
  const document = JSON.parse(fs.readFileSync(path.join(study, source), "utf8"));
  const script = "globalThis.TAI_LOCAL_DATA[" + JSON.stringify(name) + "] = " + JSON.stringify(document) + ";\n";
  const target = path.join(local, name + ".js");
  if (check) {
    if (!fs.existsSync(target) || fs.readFileSync(target, "utf8") !== script) {
      console.error("Copia local incompleta o antigua: " + name);
      process.exitCode = 1;
    }
  } else {
    fs.writeFileSync(target, script, "utf8");
  }
}

if (!process.exitCode) console.log(sources.length + " archivos de estudio " + (check ? "verificados" : "preparados") + " para abrir index.html.");
