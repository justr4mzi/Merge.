// Reconstruit js/app.js à partir des morceaux de js/src/ (dans l'ordre des noms de fichiers).
// L'appli charge toujours un seul fichier, js/app.js : on modifie les morceaux, puis on lance « node tools/build-app.js ».
// tests/run.js vérifie que js/app.js est bien à jour.
const fs = require("fs"), path = require("path");
const dir = path.join(__dirname, "..", "js", "src");
const out = fs.readdirSync(dir).filter(f => f.endsWith(".js")).sort().map(f => fs.readFileSync(path.join(dir, f), "utf8")).join("");
if (process.argv.includes("--check")) { if (fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8") !== out) { console.error("js/app.js n'est pas à jour : lance node tools/build-app.js"); process.exit(1); } }
else fs.writeFileSync(path.join(__dirname, "..", "js", "app.js"), out);

// CSS (V2) : css/app.css est assemblé à partir de css/src/ (00-jetons, 10-socle, 20-composants…), dans l'ordre des noms.
{
  const cdir = path.join(__dirname, "..", "css", "src");
  if (fs.existsSync(cdir)) {
    const css = "/* FICHIER GÉNÉRÉ : on modifie css/src/ puis « node tools/build-app.js ». */\n" + fs.readdirSync(cdir).filter(f => f.endsWith(".css")).sort().map(f => fs.readFileSync(path.join(cdir, f), "utf8")).join("\n");
    const cpath = path.join(__dirname, "..", "css", "app.css");
    if (process.argv.includes("--check")) { if (fs.readFileSync(cpath, "utf8") !== css) { console.error("css/app.css n'est pas à jour : lance node tools/build-app.js"); process.exit(1); } }
    else fs.writeFileSync(cpath, css);
  }
}

// Versions compressées (V2, 5 déc.) : js/app.min.js et css/app.min.css, celles que charge index.html (environ 25 % plus
// légères). Sans esbuild (npm install), on recopie simplement le fichier lisible : la version servie n'est jamais en retard.
{
  const root = path.join(__dirname, "..");
  let es = null; try { es = require(path.join(root, "node_modules", "esbuild")); } catch (e) { es = null; }
  const pairs = [["js/app.js", "js/app.min.js", "js"], ["css/app.css", "css/app.min.css", "css"]];
  for (const [src, dst, loader] of pairs) {
    const code = fs.readFileSync(path.join(root, src), "utf8");
    const out = es ? es.transformSync(code, { loader, minify: true, target: loader === "js" ? "es2019" : undefined, legalComments: "none" }).code : code;
    const target = path.join(root, dst);
    if (process.argv.includes("--check")) { if (es && (!fs.existsSync(target) || fs.readFileSync(target, "utf8") !== out)) { console.error(dst + " n'est pas à jour : lance node tools/build-app.js"); process.exit(1); } }
    else fs.writeFileSync(target, out);
  }
}
