// Fonction `diag` de Merge : tests réels (lecture des schémas, recherche de vrais sujets d'examen) et réparations ponctuelles.
// Protégée par le secret `cron` de la table app_secrets.
//  - { urls: [...] } : récupère des images (ex. pages de test du dépôt GitHub) et les envoie à `studio` (action `schema_test`).
//  - { action: "bac_test", ... } : transmis à `studio`.
//  - { action: "schema_recheck", only: n, dry?: true } : revérifie les cartes de schéma déjà créées (comme l'étape « schcheck » de studio).
//  - { action: "schema_add", chapters: [ids], only: n, dry?: true } : ajoute des cartes « légende cachée » à des chapitres déjà faits.
//  - { action: "schema_fix", only: 0, dry?: true } (17 nov.) : répare les cartes de schéma faites avant les légendes (image_box à 4 nombres,
//    rien de caché). Chaque page est relue une fois par Gemini : légendes du schéma + celle(s) qui donnent la réponse de chaque carte.
//    Seules ces légendes sont cachées ; si aucune ne correspond, la carte reste telle quelle (schéma montré au verso seulement).
import { createClient } from "npm:@supabase/supabase-js@2";
import { Image } from "https://deno.land/x/imagescript@1.3.0/mod.ts";
import { groups, cropRect, maskPixels, checkCroppedSchema } from "../studio/schemas.mjs";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const MODEL = Deno.env.get("GEMINI_MODEL") ?? "gemini-helium";
const LOCATION = Deno.env.get("GEMINI_LOCATION") ?? "global";
// deno-lint-ignore no-explicit-any
type Any = any;
const J = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

function b64url(input: ArrayBuffer | string) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
async function decodePage(bytes: Uint8Array) {
  return await Image.decode(bytes);
}
async function renderCropB64(pageImg: Any, frame: number[], masks: number[][]) {
  const r = cropRect(frame, pageImg.width, pageImg.height);
  const sub = new Image(r.w, r.h);
  for (let y = 0; y < r.h; y++) {
    const off = ((r.y + y) * pageImg.width + r.x) * 4;
    sub.bitmap.set(pageImg.bitmap.subarray(off, off + r.w * 4), y * r.w * 4);
  }
  for (const m of masks) {
    const mp = maskPixels(m, frame, sub.width, sub.height);
    if (mp) sub.drawBox(mp.x, mp.y, mp.w, mp.h, 0x4b39c8ff);
  }
  const mx = Math.max(sub.width, sub.height);
  if (mx > 900) {
    const k = 900 / mx;
    sub.resize(Math.max(1, Math.round(sub.width * k)), Math.max(1, Math.round(sub.height * k)), Image.RESIZE_NEAREST_NEIGHBOR);
  }
  return b64(await sub.encodeJPEG(80));
}
async function accessToken(sa: Any) {
  const now = Math.floor(Date.now() / 1000), aud = sa.token_uri ?? "https://oauth2.googleapis.com/token";
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/cloud-platform", aud, iat: now, exp: now + 3600 }));
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claim}`));
  const res = await fetch(aud, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claim}.${b64url(sig)}` }) });
  const data = await res.json();
  if (!res.ok || !data.access_token) throw new Error("google_auth: " + JSON.stringify(data).slice(0, 300));
  return data.access_token as string;
}
async function geminiJson(sa: Any, token: string, parts: Any[], thinking = "medium") {
  const host = LOCATION === "global" ? "aiplatform.googleapis.com" : `${LOCATION}-aiplatform.googleapis.com`;
  const url = `https://${host}/v1/projects/${sa.project_id}/locations/${LOCATION}/publishers/google/models/${MODEL}:generateContent`;
  const body: Any = { systemInstruction: { parts: [{ text: "Tu aides un élève français à réviser avec des schémas de son cours. Tu ne réponds qu'à partir de ce qui est visible sur la photo." }] }, contents: [{ role: "user", parts }], generationConfig: { temperature: 0, responseMimeType: "application/json", thinkingConfig: { thinkingLevel: thinking } } };
  const send = () => fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let res = await send();
  let data = await res.json();
  if (res.status === 400 && /thinking/i.test(JSON.stringify(data))) { delete body.generationConfig.thinkingConfig; res = await send(); data = await res.json(); }
  for (let r = 0; !res.ok && (res.status === 403 || res.status === 429 || res.status >= 500) && r < 2; r++) {
    await new Promise((ok) => setTimeout(ok, 1500));
    res = await send(); data = await res.json();
  }
  if (!res.ok) throw new Error("vertex: " + JSON.stringify(data).slice(0, 300));
  const t = (data.candidates?.[0]?.content?.parts ?? []).map((p: Any) => p.text ?? "").join("").trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  return JSON.parse(t);
}
// Mêmes règles que studio/schemas.mjs (cadre d'une légende, mots comparés).
function cleanLabelBox(raw: unknown) {
  const n = (Array.isArray(raw) ? raw : String(raw ?? "").split(/[,;\s]+/)).filter((x) => x !== "").map(Number);
  if (n.length !== 4 || n.some((x) => !Number.isFinite(x))) return null;
  let [y0, x0, y1, x1] = n.map((x) => Math.max(0, Math.min(1000, x)));
  if (y1 < y0) [y0, y1] = [y1, y0];
  if (x1 < x0) [x0, x1] = [x1, x0];
  if (y1 - y0 < 4 || x1 - x0 < 6 || (y1 - y0) * (x1 - x0) > 120000) return null;
  return [Math.max(0, y0 - 8), Math.max(0, x0 - 8), Math.min(1000, y1 + 8), Math.min(1000, x1 + 8)].map(Math.round);
}
const STOP = new Set("les des une un le la de du et en est que qui quoi quel quelle quels quelles dans pour par sur avec son sa ses au aux ce cette ces comment pourquoi quand il elle on se ne pas plus a d l".split(" "));
const words = (t: unknown) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w.length > 1 && !STOP.has(w));
const same = (a: string, b: string) => { const A = words(a).join(" "), B = words(b).join(" "); return !!A && !!B && (A === B || A.includes(B) || B.includes(A)); };

async function schemaFix(dry: boolean, only: number) {
  const { data: rows } = await admin.from("cards").select("id,front,back,image_path,image_box").not("image_box", "is", null).limit(500);
  const todo = ((rows ?? []) as Any[]).filter((c) => Array.isArray(c.image_box) && c.image_box.length === 4 && c.image_path);
  const byPage = new Map<string, Any[]>();
  for (const c of todo) { if (!byPage.has(c.image_path)) byPage.set(c.image_path, []); byPage.get(c.image_path)!.push(c); }
  const raw = Deno.env.get("GCP_SERVICE_ACCOUNT_JSON");
  if (!raw) return { error: "GCP_SERVICE_ACCOUNT_JSON absent" };
  const sa = JSON.parse(raw), token = await accessToken(sa), out: Any[] = [];
  // Une page par appel (only = numéro de la page, 0 = la première) : la relecture fine prend ~1 min par page.
  await Promise.all([...byPage].sort((a, b) => a[0].localeCompare(b[0])).filter((_, i) => only < 0 || i === only).map(async ([path, cs]) => {
    try {
      const dl = await admin.storage.from("cours").download(path);
      if (dl.error || !dl.data) return void out.push({ path, error: "image introuvable" });
      const list = cs.map((c, i) => `${i + 1}. cadre du schéma ${c.image_box.join(",")} | question : ${String(c.front).replace(/\s+/g, " ")} | réponse : ${String(c.back).replace(/\s+/g, " ")}`).join("\n");
      const j = await geminiJson(sa, token, [{ text: "Voici la photo d'une page de cours et des cartes de révision sur des schémas de cette page. Chaque carte donne le cadre de son schéma (ymin,xmin,ymax,xmax de 0 à 1000 sur la page entière, 0,0 = coin en haut à gauche).\nPour CHAQUE carte :\n1) « legendes » : toutes les légendes écrites DANS ce cadre (mot, groupe de mots ou symbole relié à une partie du dessin, pas les titres ni les phrases du cours), chacune avec le cadre SERRÉ autour de son texte seulement, de 0 à 1000 sur la page entière ;\n2) « masque » : la ou les légendes (recopiées exactement, séparées par « ; ») qu'on lit sur le schéma et qui DONNENT la réponse à la question, donc à cacher pour que la question fasse travailler l'élève. Si aucune légende ne donne la réponse, \"\".\nJSON : {\"cartes\":[{\"n\":1,\"legendes\":[{\"box\":[0,0,0,0],\"texte\":\"...\"}],\"masque\":\"...\"}]}\n\nCartes :\n" + list }, { inlineData: { mimeType: "image/jpeg", data: b64(new Uint8Array(await dl.data.arrayBuffer())) } }]);
      for (const x of (j.cartes ?? []) as Any[]) {
        const c = cs[(+x.n || 0) - 1]; if (!c) continue;
        const f = c.image_box as number[];
        const labels = ((x.legendes ?? []) as Any[]).map((l) => ({ box: cleanLabelBox(l.box), text: String(l.texte ?? "").trim() }))
          .filter((l) => l.box && l.text && l.box[0] >= f[0] - 30 && l.box[1] >= f[1] - 30 && l.box[2] <= f[2] + 30 && l.box[3] <= f[3] + 30).slice(0, 20) as { box: number[]; text: string }[];
        const want = String(x.masque ?? "").split(";").map((m) => m.trim()).filter(Boolean);
        const hide = labels.filter((l) => want.some((m) => same(l.text, m)));
        // Tout cacher n'aide pas (on ne voit plus le schéma) : seulement si le schéma n'a qu'une légende.
        const ok = hide.length > 0 && (hide.length < labels.length || labels.length === 1);
        if (ok && !dry) await admin.from("cards").update({ image_box: [...f, ...hide.map((l) => l.box)] }).eq("id", c.id);
        out.push({ id: c.id, legendes: labels.map((l) => l.text), masque: x.masque ?? "", cachees: ok ? hide.map((l) => l.text) : [] });
      }
    } catch (e) { out.push({ path, error: String((e as Error).message).slice(0, 300) }); }
  }));
  return { pages: byPage.size, cartes: todo.length, dry, out };
}

// Ajout de cartes de schéma à des chapitres déjà faits (17 nov., chapitres de SVT faits avant les schémas).
// { action: "schema_add", chapters: [ids], only: n } : n = numéro de la page parmi toutes les photos de ces chapitres (une page par appel).
// L'IA repère les vrais schémas légendés de la page et écrit 1 ou 2 cartes « légende cachée » par schéma. Une page déjà traitée est sautée.
async function schemaAdd(ids: string[], only: number, dry: boolean) {
  const { data: chs } = await admin.from("chapters").select("id,user_id,name").in("id", ids.slice(0, 20));
  const pages: { ch: Any; path: string }[] = [];
  for (const ch of (chs ?? []) as Any[]) {
    const { data: files } = await admin.storage.from("cours").list(`${ch.user_id}/${ch.id}`, { limit: 200, sortBy: { column: "name", order: "asc" } });
    for (const f of (files ?? []) as Any[]) if (/\.(jpe?g|png|webp)$/i.test(f.name)) pages.push({ ch, path: `${ch.user_id}/${ch.id}/${f.name}` });
  }
  pages.sort((a, b) => a.path.localeCompare(b.path));
  if (only < 0 || only >= pages.length) return { pages: pages.length };
  const { ch, path } = pages[only];
  const { count } = await admin.from("cards").select("id", { count: "exact", head: true }).eq("image_path", path).not("image_box", "is", null);
  if (count) return { pages: pages.length, path, skip: "déjà des cartes de schéma sur cette page" };
  const raw = Deno.env.get("GCP_SERVICE_ACCOUNT_JSON");
  if (!raw) return { error: "GCP_SERVICE_ACCOUNT_JSON absent" };
  const sa = JSON.parse(raw), token = await accessToken(sa);
  const dl = await admin.storage.from("cours").download(path);
  if (dl.error || !dl.data) return { path, error: "image introuvable" };
  const j = await geminiJson(sa, token, [{ text: `Voici la photo d'une page du cours « ${ch.name} ».\nRepère les VRAIS schémas légendés de cette page : dessin, schéma ou graphique avec des légendes écrites reliées à ses parties. PAS un tableau, PAS un encadré de texte, PAS une photo ou un dessin sans légende, PAS un exercice. Souvent il n'y en a aucun : réponds alors {"schemas":[]}.\nPour chaque schéma (3 au plus) :\n- "box" : cadre qui entoure tout le schéma avec ses légendes, [ymin,xmin,ymax,xmax] de 0 à 1000 sur la page (0,0 = coin en haut à gauche) ;\n- "titre" : titre court de ce qu'il représente ;\n- "legendes" : chaque légende écrite sur le schéma, avec "box" = cadre SERRÉ autour du texte de la légende seulement (même repère) et "texte" = texte exact ;\n- "cartes" : 1 ou 2 cartes de révision dont la réponse est UNE légende importante du schéma, qui sera cachée sur l'image : "front" = question qui nomme le sujet du schéma (ex. « Sur ce schéma de la fleur, comment s'appelle la partie cachée qui produit le pollen ? »), "back" = réponse courte (la légende, avec au besoin quelques mots d'explication tirés de la page), "masque" = texte exact de la légende cachée.\nRien d'inventé : seulement ce qui est écrit sur la page.\nJSON : {"schemas":[{"box":[0,0,0,0],"titre":"...","legendes":[{"box":[0,0,0,0],"texte":"..."}],"cartes":[{"front":"...","back":"...","masque":"..."}]}]}` }, { inlineData: { mimeType: "image/jpeg", data: b64(new Uint8Array(await dl.data.arrayBuffer())) } }]);
  const rows: Any[] = [], made: Any[] = [];
  for (const sc of ((j.schemas ?? []) as Any[]).slice(0, 3)) {
    const f = cleanFrame(sc.box); if (!f) continue;
    const labels = ((sc.legendes ?? []) as Any[]).map((l) => ({ box: cleanLabelBox(l.box), text: String(l.texte ?? "").trim() }))
      .filter((l) => l.box && l.text && l.box[0] >= f[0] - 30 && l.box[1] >= f[1] - 30 && l.box[2] <= f[2] + 30 && l.box[3] <= f[3] + 30).slice(0, 20) as { box: number[]; text: string }[];
    if (labels.length < 2) continue; // un schéma sans vraies légendes ne fait pas de bonne carte « légende cachée »
    for (const c of ((sc.cartes ?? []) as Any[]).slice(0, 2)) {
      const hide = labels.filter((l) => same(l.text, String(c.masque ?? "")));
      if (!c.front || !c.back || !hide.length || hide.length >= labels.length) continue;
      rows.push({ user_id: ch.user_id, chapter_id: ch.id, front: String(c.front).slice(0, 500), back: String(c.back).slice(0, 2000), source_quote: ("Schéma : " + String(sc.titre ?? "")).slice(0, 400), needs_check: false, image_path: path, image_box: [...f, ...hide.map((l) => l.box)] });
      made.push({ titre: sc.titre, front: c.front, cachee: hide.map((l) => l.text) });
    }
  }
  if (rows.length && !dry) { const ins = await admin.from("cards").insert(rows); if (ins.error) return { path, error: ins.error.message }; }
  return { pages: pages.length, path, chapitre: ch.name, cartes: made };
}
// Revérification des cartes de schéma déjà créées (17 nov.), comme l'étape « schcheck » de studio pour les nouveaux imports.
// { action: "schema_recheck", only: n, dry?: true } : n = numéro de la page (toutes les photos qui ont des cartes de schéma).
// Pour chaque carte : on découpe réellement la page avec son cadre, on dessine ses masques en aplat et on envoie la découpe à Gemini
// (jusqu'à 3 essais pour resserrer un cadre qui contient du texte parasite ; jamais de carte supprimée).
async function schemaRecheck(only: number, dry: boolean, to?: number) {
  const { data: rows } = await admin.from("cards").select("id,front,back,image_path,image_box").not("image_box", "is", null).limit(2000);
  const todo = ((rows ?? []) as Any[]).filter((c) => Array.isArray(c.image_box) && c.image_box.length >= 4 && c.image_path);
  const byPage = new Map<string, Any[]>();
  for (const c of todo) { if (!byPage.has(c.image_path)) byPage.set(c.image_path, []); byPage.get(c.image_path)!.push(c); }
  const pages = [...byPage].sort((a, b) => a[0].localeCompare(b[0]));
  if (only < 0 || only >= pages.length) return { pages: pages.length, cartes: todo.length };
  const raw = Deno.env.get("GCP_SERVICE_ACCOUNT_JSON");
  if (!raw) return { error: "GCP_SERVICE_ACCOUNT_JSON absent" };
  const sa = JSON.parse(raw), token = await accessToken(sa);
  const end = Number.isInteger(to) && (to as number) >= only ? Math.min(pages.length - 1, to as number) : only;
  const results: Any[] = [];
  const t0 = Date.now();
  for (let idx = only; idx <= end; idx++) {
    if (idx > only && Date.now() - t0 > 95000) break;
    const [path, cs] = pages[idx], out: Any[] = [];
    const dl = await admin.storage.from("cours").download(path);
    if (dl.error || !dl.data) { results.push({ only: idx, path, error: "image introuvable" }); continue; }
    const pageImg = await decodePage(new Uint8Array(await dl.data.arrayBuffer()));
    const fname = path.split("/").pop() ?? "";
    const frameMemo = new Map<string, number[]>();
    for (const c of cs) {
      const frame0 = c.image_box.slice(0, 4).map(Number), key0 = frame0.join(",");
      const masks0 = groups(c.image_box.slice(4));
      const memo = frameMemo.get(key0);
      const startFrame = memo && masks0.every((b) => b[0] >= memo[0] - 20 && b[1] >= memo[1] - 20 && b[2] <= memo[2] + 20 && b[3] <= memo[3] + 20) ? memo : frame0;
      const res = await checkCroppedSchema({
        frame: startFrame,
        masks: masks0,
        front: c.front,
        back: c.back,
        renderCrop: (f: number[], m: number[][]) => renderCropB64(pageImg, f, m),
        askGemini: (prompt: string, imgB64: string) => geminiJson(sa, token, [{ text: prompt }, { inlineData: { mimeType: "image/jpeg", data: imgB64 } }], "medium"),
      });
      if (res.tightened) frameMemo.set(key0, res.frame);
      const tightened = res.frame.join(",") !== frame0.join(",");
      const twinIds = todo.filter((t) => t.id === c.id || (fname && String(t.image_path).endsWith("/" + fname) && t.front === c.front)).map((t) => t.id);
      if (!dry && JSON.stringify(res.box) !== JSON.stringify(c.image_box)) {
        await admin.from("cards").update({ image_box: res.box }).in("id", twinIds);
      }
      out.push({
        id: c.id,
        copies: twinIds.length,
        f: String(c.front).slice(0, 60),
        avant: frame0,
        apres: res.frame,
        resserre: tightened,
        essais: res.tries,
        cases: res.masks.length,
        dos: res.masks.length === 0,
        ou: res.lastRes?.ou || "",
        err: res.err || "",
      });
    }
    const pr = { only: idx, pages: pages.length, path, dry, resserres: out.filter((x) => x.resserre).length, out };
    console.log("schema_recheck " + JSON.stringify(pr));
    results.push(pr);
  }
  return end === only ? results[0] : { pages: pages.length, dry, from: only, to: results.at(-1)?.only ?? only, resserres: results.reduce((s, r) => s + (r.resserres || 0), 0), results };
}

// Cadre d'un schéma (mêmes règles que studio/schemas.mjs : assez grand, marge de 2,5 %).
function cleanFrame(raw: unknown) {
  const n = (Array.isArray(raw) ? raw : String(raw ?? "").split(/[,;\s]+/)).filter((x) => x !== "").map(Number);
  if (n.length !== 4 || n.some((x) => !Number.isFinite(x))) return null;
  let [y0, x0, y1, x1] = n.map((x) => Math.max(0, Math.min(1000, x)));
  if (y1 < y0) [y0, y1] = [y1, y0];
  if (x1 < x0) [x0, x1] = [x1, x0];
  if (y1 - y0 < 60 || x1 - x0 < 60 || ((y1 - y0) * (x1 - x0)) / 1e6 < 0.015) return null;
  return [Math.max(0, y0 - 25), Math.max(0, x0 - 25), Math.min(1000, y1 + 25), Math.min(1000, x1 + 25)].map(Math.round);
}

// { action: "model_test", models: ["gemini-4-hydrogen", "gemini-helium"] } (23 déc.) : même batterie de tests réels pour chaque modèle, sans rien changer
// en production : JSON avec les 3 niveaux de réflexion, « minimal », antislash et retours à la ligne dans le JSON, recherche Google, SSE, image.

// { action: "think_bench", model: "gemini-helium", levels: ["low"], runs: 2 } (23 déc.) : 8 problèmes à réponse vérifiable, posés à chaque niveau de réflexion.
async function thinkBench(model: string, levels: string[], runs: number) {
  const raw = Deno.env.get("GCP_SERVICE_ACCOUNT_JSON");
  if (!raw) return { error: "GCP_SERVICE_ACCOUNT_JSON absent" };
  const sa = JSON.parse(raw), token = await accessToken(sa);
  const host = LOCATION === "global" ? "aiplatform.googleapis.com" : `${LOCATION}-aiplatform.googleapis.com`;
  const url = `https://${host}/v1/projects/${sa.project_id}/locations/${LOCATION}/publishers/google/models/${model}:generateContent`;
  const Q: [string, string, number][] = [
    ["multiples", "Combien d'entiers entre 1 et 1000 inclus sont divisibles par 3 ou par 5, mais pas par 15 ?", 401],
    ["vitesse", "Un trajet aller se fait à 60 km/h, le retour (même route) à 90 km/h. Quelle est la vitesse moyenne sur l'aller-retour, en km/h ?", 72],
    ["soeurs", "Alice a 3 frères et 2 sœurs. Combien de sœurs a l'un des frères d'Alice ?", 3],
    ["derivee", "Soit f(x) = x^x pour x > 0. Donne f'(2) avec 2 décimales.", 6.77],
    ["chimie", "Quelle masse de NaCl (M = 58,5 g/mol) faut-il dissoudre pour obtenir 250 mL de solution à 0,20 mol/L ? Réponds en grammes avec 3 décimales.", 2.925],
    ["proba", "On lance 4 dés équilibrés à 6 faces. Probabilité d'obtenir exactement deux 6 ? Réponds en décimal avec 4 décimales.", 0.1157],
    ["suite", "u0 = 1 et u(n+1) = 2·u(n) + 3. Donne u10.", 4093],
    ["batte", "Une batte et une balle coûtent 1,10 € ensemble. La batte coûte 1 € de plus que la balle. Prix de la balle en centimes ?", 5],
  ];
  const out: Any = { model };
  for (const lvl of levels) {
    const jobs: Promise<Any>[] = [];
    for (let k = 0; k < runs; k++) for (const [id, q, ans] of Q) jobs.push((async () => {
      const t0 = Date.now();
      try {
        const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(100000),
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: q + "\nTermine par une dernière ligne exactement de la forme RESULTAT: <nombre>" }] }], generationConfig: { temperature: 0.2, thinkingConfig: { thinkingLevel: lvl } } }) });
        const d = await res.json(); if (!res.ok) return { id, err: res.status };
        const t = (d.candidates?.[0]?.content?.parts ?? []).filter((p: Any) => !p.thought).map((p: Any) => p.text ?? "").join("");
        const m = t.match(/RESULTAT\s*:\s*([-0-9.,]+)/i); const v = m ? parseFloat(m[1].replace(",", ".")) : NaN;
        return { id, ok: Math.abs(v - ans) <= Math.max(0.006, Math.abs(ans) * 0.0005), v, ms: Date.now() - t0, think: d.usageMetadata?.thoughtsTokenCount ?? 0 };
      } catch (e) { return { id, err: String((e as Error).message).slice(0, 80) }; }
    })());
    const r = await Promise.all(jobs), good = r.filter((x) => !x.err);
    out[lvl] = { justes: r.filter((x) => x.ok).length + "/" + r.length, erreurs: r.filter((x) => x.err).length,
      msMoyen: Math.round(good.reduce((a, x) => a + x.ms, 0) / Math.max(1, good.length)), msMax: Math.max(0, ...good.map((x) => x.ms)),
      penseeMoy: Math.round(good.reduce((a, x) => a + x.think, 0) / Math.max(1, good.length)),
      rates: r.filter((x) => !x.ok).map((x) => x.id + (x.err ? ":err" + x.err : ":" + x.v)) };
  }
  return out;
}

// { action: "course_bench", kind: "read"|"cards", chapter: "<uuid>", pages: [0,1,2,3] } (23 déc.) : lecture de vraies photos de cahier et génération de vraies cartes
// à low / medium / high ; un juge (high) relit les photos ou le cours et compte les erreurs de chaque version, sans savoir laquelle est laquelle.
async function courseBench(body: Any) {
  const raw = Deno.env.get("GCP_SERVICE_ACCOUNT_JSON");
  if (!raw) return { error: "GCP_SERVICE_ACCOUNT_JSON absent" };
  const sa = JSON.parse(raw), token = await accessToken(sa), model = String(body.model ?? MODEL);
  const host = LOCATION === "global" ? "aiplatform.googleapis.com" : `${LOCATION}-aiplatform.googleapis.com`;
  const url = `https://${host}/v1/projects/${sa.project_id}/locations/${LOCATION}/publishers/google/models/${model}:generateContent`;
  const gen = async (parts: Any[], lvl: string, json: boolean, system = "Tu es un assistant de révision pour un élève français de Terminale.") => {
    const t0 = Date.now();
    const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(130000),
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts }], generationConfig: { temperature: 0.2, thinkingConfig: { thinkingLevel: lvl }, ...(json ? { responseMimeType: "application/json" } : {}) } }) });
    const d = await res.json(); if (!res.ok) throw new Error("vertex " + res.status + " " + JSON.stringify(d).slice(0, 150));
    return { text: (d.candidates?.[0]?.content?.parts ?? []).filter((p: Any) => !p.thought).map((p: Any) => p.text ?? "").join(""), ms: Date.now() - t0, think: d.usageMetadata?.thoughtsTokenCount ?? 0, out: d.usageMetadata?.candidatesTokenCount ?? 0 };
  };
  const REGLE = "Base-toi UNIQUEMENT sur le cours fourni. N'invente rien et n'ajoute aucune connaissance extérieure : si une information n'est pas dans le cours, ne l'écris pas.";
  const FORMULES = "FORMULES : écris toute formule en LaTeX entre $…$. Dans du JSON, double chaque barre oblique inverse.";
  const LV = ["low", "medium", "high"];
  const norm = (t: unknown) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const fits = (q: unknown, pn: string) => { const w = norm(q).split(" ").filter(Boolean); if (w.length < 3) return false; if (pn.includes(w.join(" "))) return true; let h = 0, t = 0; for (let i = 0; i + 3 <= w.length; i++) { t++; if (pn.includes(w.slice(i, i + 3).join(" "))) h++; } return t > 0 && h / t >= 0.7; };
  const jparse = (t: string) => { const c = t.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim(); try { return JSON.parse(c); } catch (_) { return JSON.parse(c.replace(/\\(?![\\"\/bfnrtu])/g, "\\\\")); } };
  if (body.kind === "read") {
    const { data: list } = await admin.storage.from("cours").list(`${body.user}/${body.chapter}`, { limit: 100 });
    const names = (list ?? []).map((o: Any) => o.name).sort(), pick = (body.pages as number[]).map((i) => names[i]).filter(Boolean);
    const imgs = await Promise.all(pick.map(async (n: string) => { const dl = await admin.storage.from("cours").download(`${body.user}/${body.chapter}/${n}`); const b = new Uint8Array(await dl.data!.arrayBuffer()); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return { inlineData: { mimeType: "image/jpeg", data: btoa(s) } }; }));
    const LECTURE = "Transcris fidèlement et INTÉGRALEMENT le contenu de ces pages de cours, dans l'ordre, en texte : chaque titre, paragraphe, encadré, légende et tableau, sans sauter aucune page ni aucune section. Décris en une ou deux phrases chaque schéma ou graphique. Écris les formules en LaTeX entre $…$. N'ajoute rien, ne résume pas, ne corrige pas le contenu. " + REGLE + " Sépare les pages par une ligne [[PAGE]]. CAHIER ÉCRIT À LA MAIN : lis lettre par lettre. Ne complète JAMAIS un mot, un nombre, une unité ou une formule à partir de ce que tu sais du sujet : écris seulement ce qui est réellement écrit. Si un mot est vraiment illisible, écris [illisible]. " + FORMULES;
    const res = await Promise.all(LV.map(async (l) => { try { return { l, ...(await gen([{ text: LECTURE }, ...imgs], l, false)) }; } catch (e) { return { l, text: "", ms: 0, think: 0, out: 0, err: String((e as Error).message) }; } }));
    const order = [2, 0, 1]; // ordre de présentation au juge, mélangé
    const jp = [{ text: "Voici les photos de pages de cours, puis 3 transcriptions A, B, C. Compare CHAQUE transcription aux photos, mot à mot. Pour chacune, compte : \"fausses\" = mots, nombres, signes, unités ou formules lus de travers ou inventés (qui ne sont pas sur la photo) ; \"omis\" = passages ou lignes oubliés ; \"illisibles\" = nombre de [illisible] alors que le texte est en fait lisible sur la photo. Sois strict et précis. Réponds en JSON : {\"A\":{\"fausses\":0,\"omis\":0,\"illisibles\":0},\"B\":{...},\"C\":{...}}" }, ...imgs, ...order.map((k, i) => ({ text: `\n=== Transcription ${"ABC"[i]} ===\n${res[k].text}` }))];
    const j = jparse((await gen(jp, "high", true)).text);
    const out: Any = { pages: pick.length };
    order.forEach((k, i) => { const r = res[k], jj = j["ABC"[i]] ?? {}; out[r.l] = { ms: r.ms, pensee: r.think, car: r.text.length, illisibles: (r.text.match(/\[illisible\]/gi) || []).length, fausses: jj.fausses, omis: jj.omis, illisiblesAbusifs: jj.illisibles, err: (r as Any).err }; });
    return out;
  }
  if (body.kind === "cards") {
    const { data: src } = await admin.from("sources").select("extracted_text").eq("chapter_id", body.chapter).order("created_at");
    const text = (src ?? []).map((r: Any) => r.extracted_text).join("\n\n").slice(0, Number(body.max) || 30000), pn = norm(text), n = Number(body.n) || 30;
    const P = `Voici le cours :\n<<<\n${text}\n>>>\n\n${REGLE}\nRéponds en JSON strict : {"cards":[{"front":"question courte","back":"réponse courte et exacte","source_quote":"phrase EXACTE du cours qui justifie la réponse, 200 caractères max"}]}\nCrée au maximum ${n} cartes en couvrant tout le cours. Une carte = une seule notion. Aucune carte sans source_quote tirée mot pour mot du cours. Ne crée AUCUNE carte sur un passage dont le sens n'est pas sûr. ${FORMULES}`;
    const res = await Promise.all(LV.map(async (l) => { try { const g = await gen([{ text: P }], l, true); return { l, ...g, cards: (jparse(g.text).cards ?? []).filter((c: Any) => c && c.front && c.back) }; } catch (e) { return { l, text: "", ms: 0, think: 0, out: 0, cards: [], err: String((e as Error).message) }; } }));
    const judged = await Promise.all(res.map(async (r) => { if (!r.cards.length) return {}; try { const jp = `Voici un cours puis des cartes de révision faites à partir de lui.\n<<<\n${text}\n>>>\n\nCartes :\n${JSON.stringify(r.cards.map((c: Any, i: number) => ({ i, front: c.front, back: c.back })))}\n\nPour chaque carte, juge si la réponse (back) est ENTIÈREMENT exacte ET justifiée par le cours (rien d'inventé, aucun chiffre ou terme faux). Réponds en JSON : {"fausses":[numéros des cartes fausses ou inventées],"imprecises":[numéros des cartes vagues, ambiguës ou mal posées],"importantes_oubliees":nombre de notions clés du cours que ces cartes ne couvrent pas (0 à 10)}`; return jparse((await gen([{ text: jp }], "high", true)).text); } catch (_) { return {}; } }));
    const out: Any = { caracteresCours: text.length };
    res.forEach((r, i) => { const ok = r.cards.filter((c: Any) => fits(c.source_quote, pn)).length, dup = r.cards.length - new Set(r.cards.map((c: Any) => norm(c.front))).size; out[r.l] = { ms: r.ms, pensee: r.think, cartes: r.cards.length, citationsExactes: ok, doublons: dup, fausses: (judged[i].fausses ?? []).length, imprecises: (judged[i].imprecises ?? []).length, notionsOubliees: judged[i].importantes_oubliees, err: (r as Any).err }; });
    return out;
  }
  return { error: "kind inconnu" };
}

// Pack « permis » (23 déc.) : questions de l'examen du permis, lues par OCR dans un PDF, corrigées (accents, OCR) puis insérées pour des comptes précis.
// { action: "permis_fix", ref: "<branche ou sha>" } -> rows corrigées (JSON) ; { action: "permis_seed", ref, users: [uid], rows: [...], exam: "2027-01-15" } -> crée la matière.
const PERMIS_RAW = (ref: string) => `https://raw.githubusercontent.com/justr4mzi/Merge./${ref}/tmp-permis`;
async function permisFix(ref: string) {
  const raw = Deno.env.get("GCP_SERVICE_ACCOUNT_JSON")!, sa = JSON.parse(raw), token = await accessToken(sa);
  const host = LOCATION === "global" ? "aiplatform.googleapis.com" : `${LOCATION}-aiplatform.googleapis.com`;
  const url = `https://${host}/v1/projects/${sa.project_id}/locations/${LOCATION}/publishers/google/models/${MODEL}:generateContent`;
  const rows: Any[] = await (await fetch(PERMIS_RAW(ref) + "/rows.json")).json();
  const items = rows.map((r) => ({ n: r.nums.join(" / "), q1: r.q1, a1: r.a1, q2: r.q2, a2: r.a2, q3: r.q3, a3: r.a3 }));
  const batches: Any[][] = []; for (let i = 0; i < items.length; i += 9) batches.push(items.slice(i, i + 9));
  const fixed = await Promise.all(batches.map(async (b) => {
    const prompt = `Voici des questions de l'examen du permis de conduire français (et leurs réponses officielles), lues par OCR dans un PDF. Corrige UNIQUEMENT : (1) les erreurs d'OCR évidentes (lettres de travers, apostrophe ou espace en trop ou en moins, mot coupé) ; (2) les accents et cédilles français manquants (ex. « Verifiez » → « Vérifiez », « a gauche » → « à gauche », « etre » → « être »). Ne change JAMAIS le sens, les chiffres, les unités ni les mots : pas de reformulation, pas d'ajout. Dans une réponse, si c'est une liste (puces), écris un élément par ligne commençant par « - » avec \\n entre les lignes ; sinon une seule phrase sur une ligne. Une réponse vide reste vide. Renvoie un tableau JSON avec exactement les mêmes objets et les mêmes clés (n, q1, a1, q2, a2, q3, a3).\n\n${JSON.stringify(b)}`;
    const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(120000),
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0, responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "medium" } } }) });
    const d = await res.json(); if (!res.ok) throw new Error("vertex " + res.status);
    return JSON.parse((d.candidates?.[0]?.content?.parts ?? []).filter((p: Any) => !p.thought).map((p: Any) => p.text ?? "").join(""));
  }));
  return fixed.flat();
}
async function permisSeed(body: Any) {
  const ref = String(body.ref), rows: Any[] = body.rows ?? await (await fetch(PERMIS_RAW(ref) + "/rows.json")).json(), out: Any = {};
  const imgs: Record<string, Uint8Array> = {};
  const need = [...new Set(rows.map((r) => r.img).filter(Boolean))] as string[];
  for (let i = 0; i < need.length; i += 12) await Promise.all(need.slice(i, i + 12).map(async (f) => { imgs[f] = new Uint8Array(await (await fetch(PERMIS_RAW(ref) + "/" + f)).arrayBuffer()); }));
  for (const uid of body.users as string[]) {
    const { data: ex } = await admin.from("subjects").select("id").eq("user_id", uid).eq("name", "Permis").is("deleted_at", null).maybeSingle();
    if (ex) { out[uid] = "existe déjà"; continue; }
    const sub = await admin.from("subjects").insert({ user_id: uid, name: "Permis", color: "#3b82f6", exam_date: body.exam?.[uid] ?? null }).select("id").single();
    if (sub.error) { out[uid] = "matière : " + sub.error.message; continue; }
    const groups: [string, (r: Any) => Any][] = [
      ["Vérifications intérieures", (r) => r.zone === "int" ? { q: r.q1, a: r.a1, img: r.img } : null],
      ["Vérifications extérieures", (r) => r.zone === "ext" ? { q: r.q1, a: r.a1, img: r.img } : null],
      ["Sécurité routière", (r) => ({ q: r.q2, a: r.a2, img: null })],
      ["Premiers secours", (r) => ({ q: r.q3, a: r.a3, img: null })],
    ];
    const cnt: Any = {};
    for (const [name, pick] of groups) {
      const cards = rows.map((r) => ({ r, c: pick(r) })).filter((x) => x.c && String(x.c.q || "").trim());
      const ch = await admin.from("chapters").insert({ user_id: uid, subject_id: sub.data.id, name, status: "ready", lang: "fr", cards_target: Math.min(100, cards.length) }).select("id").single();
      if (ch.error) { cnt[name] = ch.error.message; continue; }
      const rowsIns: Any[] = [];
      for (let i = 0; i < cards.length; i += 10) await Promise.all(cards.slice(i, i + 10).map(async ({ r, c }) => {
        let pic: string | null = null;
        if (c.img && imgs[c.img]) { pic = `${uid}/${ch.data.id}/permis-${c.img.split("/").pop()}`; const up = await admin.storage.from("cours").upload(pic, imgs[c.img], { contentType: "image/jpeg", upsert: true }); if (up.error) pic = null; }
        const ans = String(c.a || "").trim();
        rowsIns.push({ user_id: uid, chapter_id: ch.data.id, front: String(c.q).trim(), back: ans || (pic ? "Regarde la photo." : "—"), source_ref: "Question n° " + r.nums.join(" / "), picture: pic, edited_by_user: true, needs_check: false, _o: r.nums[0] });
      }));
      rowsIns.sort((a, b) => a._o - b._o); rowsIns.forEach((x) => delete x._o);
      for (let i = 0; i < rowsIns.length; i += 50) { const ins = await admin.from("cards").insert(rowsIns.slice(i, i + 50)); if (ins.error) { cnt[name] = ins.error.message; break; } }
      cnt[name] = (cnt[name] ?? "") || rowsIns.length;
    }
    out[uid] = cnt;
  }
  return out;
}
async function modelTest(models: string[]) {
  const raw = Deno.env.get("GCP_SERVICE_ACCOUNT_JSON");
  if (!raw) return { error: "GCP_SERVICE_ACCOUNT_JSON absent" };
  const sa = JSON.parse(raw), token = await accessToken(sa);
  const host = LOCATION === "global" ? "aiplatform.googleapis.com" : `${LOCATION}-aiplatform.googleapis.com`;
  const base = (m: string, verb: string) => `https://${host}/v1/projects/${sa.project_id}/locations/${LOCATION}/publishers/google/models/${m}:${verb}`;
  const call = async (m: string, body: Any, verb = "generateContent") => {
    const t0 = Date.now();
    const res = await fetch(base(m, verb), { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(110000) });
    return { res, ms: () => Date.now() - t0 };
  };
  const txt = (d: Any) => (d.candidates?.[0]?.content?.parts ?? []).filter((p: Any) => !p.thought).map((p: Any) => p.text ?? "").join("");
  const SYS = "Tu es un prof de lycée français. Tu réponds en français, sans emoji.";
  const icon = new Uint8Array(await (await fetch("https://raw.githubusercontent.com/justr4mzi/Merge./main/icons/icon-512.png")).arrayBuffer());
  const out: Any = { _modeleParDefaut: MODEL };
  for (const m of models) {
    const r: Any = (out[m] = {});
    const run = async (name: string, f: () => Promise<Any>) => { try { r[name] = await f(); } catch (e) { r[name] = { erreur: String((e as Error).message).slice(0, 300) }; } };
    for (const lvl of ["low", "medium", "high"]) await run("json_" + lvl, async () => {
      const { res, ms } = await call(m, { systemInstruction: { parts: [{ text: SYS }] }, contents: [{ role: "user", parts: [{ text: 'Donne en JSON {"cartes":[{"q":"...","r":"..."}]} 3 cartes de révision sur la dérivée d\'une fonction composée.' }] }], generationConfig: { temperature: 0.3, responseMimeType: "application/json", thinkingConfig: { thinkingLevel: lvl } } });
      const d = await res.json(); if (!res.ok) return { status: res.status, detail: JSON.stringify(d).slice(0, 200) };
      let n = -1; try { n = JSON.parse(txt(d)).cartes.length; } catch (_) { /* json invalide */ }
      return { status: 200, ms: ms(), cartes: n, tokens: d.usageMetadata?.candidatesTokenCount, pensee: d.usageMetadata?.thoughtsTokenCount };
    });
    await run("minimal", async () => {
      const { res } = await call(m, { contents: [{ role: "user", parts: [{ text: "Dis ok." }] }], generationConfig: { thinkingConfig: { thinkingLevel: "minimal" } } });
      const d = await res.json(); return { status: res.status, detail: res.ok ? "accepté" : JSON.stringify(d).slice(0, 160) };
    });
    await run("antislash", async () => {
      const { res } = await call(m, { systemInstruction: { parts: [{ text: SYS }] }, contents: [{ role: "user", parts: [{ text: 'Réponds en JSON {"texte":"..."} : dans "texte", écris deux lignes séparées par un retour à la ligne : la ligne 1 dit "Dérivée d\'une composée" et la ligne 2 donne la formule $(v \\circ u)\' = u\' \\times (v\' \\circ u)$ puis $\\frac{a}{b}$.' }] }], generationConfig: { temperature: 0.2, responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "medium" } } });
      const d = await res.json(); if (!res.ok) return { status: res.status };
      const brut = txt(d); let t = ""; try { t = JSON.parse(brut).texte; } catch (_) { return { json: "invalide", brut: brut.slice(0, 200) }; }
      return { vraiRetourLigne: t.includes("\n"), nEcritEnToutesLettres: t.includes("\\n"), antislashSimple: t.includes("\\frac") && !t.includes("\\\\frac"), antislashDouble: t.includes("\\\\"), extrait: t.slice(0, 160) };
    });
    await run("recherche", async () => {
      const { res, ms } = await call(m, { systemInstruction: { parts: [{ text: SYS }] }, contents: [{ role: "user", parts: [{ text: "Quelles sont les dates des épreuves écrites de spécialité du baccalauréat général 2027 en France ?" }] }], tools: [{ googleSearch: {} }], generationConfig: { temperature: 0.2, thinkingConfig: { thinkingLevel: "medium" } } });
      const d = await res.json(); if (!res.ok) return { status: res.status, detail: JSON.stringify(d).slice(0, 200) };
      return { status: 200, ms: ms(), sources: (d.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []).length, extrait: txt(d).slice(0, 140) };
    });
    await run("image", async () => {
      let bin = ""; for (let i = 0; i < icon.length; i += 0x8000) bin += String.fromCharCode(...icon.subarray(i, i + 0x8000));
      const { res, ms } = await call(m, { contents: [{ role: "user", parts: [{ inlineData: { mimeType: "image/png", data: btoa(bin) } }, { text: "Quel texte et quelle couleur dominante vois-tu sur cette image ? Réponds en une phrase." }] }], generationConfig: { thinkingConfig: { thinkingLevel: "low" } } });
      const d = await res.json(); if (!res.ok) return { status: res.status, detail: JSON.stringify(d).slice(0, 200) };
      return { status: 200, ms: ms(), reponse: txt(d).slice(0, 160) };
    });
    await run("flux_sse", async () => {
      const { res, ms } = await call(m, { systemInstruction: { parts: [{ text: SYS }] }, contents: [{ role: "user", parts: [{ text: 'Réponds en JSON {"reponse":"..."} : explique en 4 phrases la convexité d\'une fonction avec la formule $f\'\' \\geq 0$.' }] }], generationConfig: { temperature: 0.5, responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "medium" } } }, "streamGenerateContent?alt=sse");
      if (!res.ok || !res.body) return { status: res.status, detail: (await res.text()).slice(0, 200) };
      const rd = res.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = "", full = "", chunks = 0, first = -1;
      for (;;) { const { value, done } = await rd.read(); if (done) break; buf += value; let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line.startsWith("data:")) continue; try { const t = txt(JSON.parse(line.slice(5))); if (t) { chunks++; full += t; if (first < 0) first = ms(); } } catch (_) { /* ligne partielle */ } } }
      let ok = false; try { JSON.parse(full); ok = true; } catch (_) { /* invalide */ }
      return { status: 200, ms: ms(), premierMorceauMs: first, morceaux: chunks, jsonValide: ok, extrait: full.slice(0, 120) };
    });
  }
  return out;
}

Deno.serve(async (req) => {
  const { data } = await admin.from("app_secrets").select("value").eq("name", "cron").maybeSingle();
  if (!data?.value || req.headers.get("x-cron-secret") !== data.value) return new Response("interdit", { status: 401 });
  const body = await req.json();
  // { action: "sign", paths: [...] } : liens temporaires (10 min) vers des pages de cours, pour relire un schéma à l'œil.
  if (body.action === "sign") { for (const p of (body.paths ?? []).slice(0, 20)) { const { data: u } = await admin.storage.from("cours").createSignedUrl(String(p), 600); console.log("sign " + p + " " + (u?.signedUrl ?? "")); } return J({ ok: true }); }
  if (body.action === "think_bench") { const r = await thinkBench(String(body.model ?? MODEL), (body.levels ?? ["low"]).map(String).slice(0, 2), Math.min(3, Number(body.runs) || 2)); console.log("think_bench " + JSON.stringify(r)); return J(r); }
  if (body.action === "course_bench") { const r = await courseBench(body); console.log("course_bench " + JSON.stringify(r)); return J(r); }
  if (body.action === "permis_fix") { const r = await permisFix(String(body.ref)); return J(r); }
  if (body.action === "permis_seed") { const r = await permisSeed(body); console.log("permis_seed " + JSON.stringify(r)); return J(r); }
  if (body.action === "model_test") { const r = await modelTest((body.models ?? []).map(String).slice(0, 3)); console.log("model_test " + JSON.stringify(r)); return J(r); }
  if (body.action === "schema_recheck") {
    const r = await schemaRecheck(Number.isInteger(body.only) ? body.only : -1, !!body.dry, Number.isInteger(body.to) ? body.to : undefined);
    return J(r);
  }
  if (body.action === "schema_add") { const r = await schemaAdd((body.chapters ?? []).map(String), Number.isInteger(body.only) ? body.only : -1, !!body.dry); console.log("schema_add " + JSON.stringify(r)); return J(r); }
  if (body.action === "schema_fix") { const r = await schemaFix(!!body.dry, Number.isInteger(body.only) ? body.only : -1); console.log("schema_fix " + JSON.stringify(r)); return J(r); }
  // Recherche d'un vrai sujet d'examen : { action: "bac_test", classe, matiere, annee }.
  if (body.action === "bac_test") {
    const r = await fetch(`${URL_}/functions/v1/studio`, { method: "POST", headers: { "Content-Type": "application/json", "x-cron-secret": data.value }, body: JSON.stringify(body) });
    return new Response(await r.text(), { status: r.status, headers: { "Content-Type": "application/json" } });
  }
  const images: string[] = [];
  for (const u of (body.urls ?? []).slice(0, 4)) {
    const r = await fetch(String(u));
    if (!r.ok) return J({ error: "image " + u + " : " + r.status }, 400);
    images.push(b64(new Uint8Array(await r.arrayBuffer())));
  }
  const r = await fetch(`${URL_}/functions/v1/studio`, { method: "POST", headers: { "Content-Type": "application/json", "x-cron-secret": data.value }, body: JSON.stringify({ action: "schema_test", images }) });
  return new Response(await r.text(), { status: r.status, headers: { "Content-Type": "application/json" } });
});
