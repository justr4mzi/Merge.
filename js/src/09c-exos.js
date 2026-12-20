  // ---------- Prof : chat libre façon messagerie ----------
  // On peut parler de tout (cours, méthode, orientation…). Le bouton « Cours » lie à la discussion les chapitres et matières
  // qu'on veut : le prof s'appuie alors sur ces cours (lus côté serveur). Rien n'est obligatoire.
  // Discussions gardées dans merge.prof (synchronisée) : { cur, convs: [{ id, t, ctx: { ch: [], s: [] }, m: [messages], at }] }.
  // 1 message = 1 appel IA (fonction studio, action « exochat »).
  const PROF = "merge.prof", PROF_MAX = 20, MSG_MAX = 40;
  const EXO_QUICK = [["Fais-moi un exercice", "Fais-moi un exercice de niveau contrôle, sans la correction : je te donnerai ma réponse."], ["Un exercice facile", "Fais-moi un exercice facile pour démarrer, sans la correction."], ["Corrige ma copie", null], ["Explique la méthode", "Explique-moi la méthode pour réussir ce type d'exercice, étape par étape."], ["Donne-moi un indice", "Donne-moi juste un indice pour avancer, sans la solution."], ["La correction", "Donne-moi la correction complète et détaillée de l'exercice."]];
  const newConv = ctx => ({ id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: "", ctx: ctx || { ch: [], s: [] }, m: [], at: Date.now() });
  function profGet() {
    let p = jget(PROF, null);
    if (!p || !Array.isArray(p.convs)) {
      // Reprise des anciennes conversations par chapitre (merge.exo.<chapitre>).
      p = { cur: null, convs: [] };
      try { Object.keys(localStorage).filter(k => /^merge\.exo\./.test(k)).forEach(k => { const m = jget(k, []), ch = k.slice(10); if (Array.isArray(m) && m.length) { const c = newConv({ ch: [ch], s: [] }); c.m = m.slice(-MSG_MAX); c.t = String((m.find(x => x.r === "u") || {}).t || "").slice(0, 60); p.convs.push(c); } }); } catch (e) {}
    }
    p.convs = p.convs.filter(c => c && Array.isArray(c.m)).map(c => Object.assign(c, { ctx: { ch: (c.ctx && c.ctx.ch || []).filter(id => state.chapters.some(x => x.id === id)), s: (c.ctx && c.ctx.s || []).filter(id => state.subjects.some(x => x.id === id)) } }));
    let cur = p.convs.find(c => c.id === p.cur);
    if (!cur) { cur = p.convs.find(c => !c.m.length) || newConv(); if (!p.convs.includes(cur)) p.convs.unshift(cur); p.cur = cur.id; }
    return p;
  }
  // ---------- Synchro des discussions (V2, 5 déc.) ----------
  // Avant : tout dans un seul bloc merge.prof (user_kv), coupé à 190 Ko pour la synchro (→ illisible) et écrasé en entier par
  // l'autre appareil. Maintenant : une ligne par discussion dans la table prof_convs, envoyée seulement si elle a changé ;
  // à la réception, la version la plus récente de CHAQUE discussion gagne. Une discussion supprimée laisse une trace
  // (deleted = true) pour disparaître aussi sur l'autre appareil. Sans la table (migration v26 pas encore faite) : ancien système.
  const PSYNC = "merge.profsync";
  let profTable = null, profPushT = null;
  const convHash = c => { const s = JSON.stringify(Object.assign({}, c, { u: 0 })); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h + ":" + s.length; };
  const convStamp = c => Math.max(c.at || 0, c.u || 0);
  const psMeta = () => { const m = jget(PSYNC, {}); m.h = m.h || {}; m.del = m.del || []; return m; };
  const psSave = m => { try { localStorage.setItem(PSYNC, JSON.stringify(m)); } catch (e) { /* plein */ } };
  const tableMissing = e => /prof_convs|schema cache|does not exist|relation/i.test((e && e.message) || "");
  function profPush() {
    if (!state.user || profTable === false || state.offline) return;
    clearTimeout(profPushT);
    profPushT = setTimeout(async () => {
      const p = jget(PROF, null); if (!p || !Array.isArray(p.convs)) return;
      const m = psMeta(), rows = [];
      p.convs.forEach(c => { if (!c.m || !c.m.length) return; const h = convHash(c); if (m.h[c.id] !== h) rows.push({ id: c.id, data: c, deleted: false, updated_at: new Date(convStamp(c) || Date.now()).toISOString(), h }); });
      m.del.forEach(id => rows.push({ id, data: {}, deleted: true, updated_at: new Date().toISOString(), h: "x" }));
      if (!rows.length) return;
      try {
        const r = await sb.from("prof_convs").upsert(rows.map(x => ({ user_id: state.user.id, id: x.id, data: x.data, deleted: x.deleted, updated_at: x.updated_at })));
        if (r.error) { if (tableMissing(r.error)) profTable = false; return; }
        profTable = true; const m2 = psMeta(); rows.forEach(x => { m2.h[x.id] = x.h; }); m2.del = m2.del.filter(id => !rows.some(x => x.deleted && x.id === id)); psSave(m2);
      } catch (e) { /* hors ligne : renvoyé au prochain enregistrement */ }
    }, 1200);
  }
  async function profPull() {
    if (!state.user || profTable === false) return false;
    let r; try { r = await sb.from("prof_convs").select("id,data,deleted,updated_at"); } catch (e) { return false; }
    if (r.error) { if (tableMissing(r.error)) profTable = false; return false; }
    profTable = true;
    const p = jget(PROF, null) || { cur: null, convs: [] }; if (!Array.isArray(p.convs)) p.convs = [];
    const m = psMeta(); let changed = false;
    // Premier passage : on reprend l'ancien bloc (celui de cet appareil, sinon celui sauvegardé dans user_kv).
    if (!m.migrated && !(r.data || []).length && !p.convs.some(c => c.m && c.m.length)) {
      try { const k = await sb.from("user_kv").select("value").eq("user_id", state.user.id).eq("key", PROF).maybeSingle(); const old = k.data && JSON.parse(k.data.value); if (old && Array.isArray(old.convs)) { p.convs = old.convs.filter(c => c && Array.isArray(c.m)); changed = true; } } catch (e) { /* bloc illisible : rien à reprendre */ }
    }
    (r.data || []).forEach(row => {
      const i = p.convs.findIndex(c => c.id === row.id);
      if (row.deleted) { if (i >= 0 && !m.del.includes(row.id)) { p.convs.splice(i, 1); changed = true; } m.h[row.id] = "x"; return; }
      const rc = row.data; if (!rc || !Array.isArray(rc.m) || m.del.includes(row.id)) return;
      if (i < 0) { p.convs.push(rc); changed = true; m.h[row.id] = convHash(rc); }
      else if (convStamp(rc) > convStamp(p.convs[i])) { p.convs[i] = Object.assign(rc, { pin: rc.pin }); changed = true; m.h[row.id] = convHash(rc); }
    });
    m.migrated = true; psSave(m);
    if (changed) { p.convs.sort((a, b) => b.at - a.at); try { localStorage.setItem(PROF, JSON.stringify(p)); } catch (e) { /* plein */ } }
    profPush();
    return changed;
  }
  function profSave(p) {
    p.convs = p.convs.filter(c => c.m.length || c.id === p.cur || c.ctx.ch.length || c.ctx.s.length).sort((a, b) => b.at - a.at).slice(0, PROF_MAX);
    p.convs.forEach(c => { if (c.m.length > MSG_MAX) c.m.splice(0, c.m.length - MSG_MAX); });
    // Discussion modifiée (renommée, épinglée, nouveau message) : date de modification, pour que l'autre appareil la reprenne.
    const m = psMeta(); p.convs.forEach(c => { if (c.m.length && m.h[c.id] !== convHash(c)) c.u = Date.now(); });
    let raw = JSON.stringify(p); while (raw.length > 900000 && p.convs.length > 1) { p.convs.pop(); raw = JSON.stringify(p); }
    if (profTable === true) { try { localStorage.setItem(PROF, raw); } catch (e) { /* plein */ } } else safeSet(PROF, raw);
    profPush();
  }
  function profTableOn() { try { return profTable === true; } catch (e) { return false; } }
  function profForget(p, id) { const m = psMeta(); if (!m.del.includes(id)) m.del.push(id); psSave(m); }
  let profJustAnswered = false;
  const curConv = p => p.convs.find(c => c.id === p.cur);
  // Chapitres réellement envoyés : ceux cochés + tous ceux des matières liées (20 au plus).
  const ctxChapters = ctx => [...new Set(ctx.ch.concat(state.chapters.filter(c => ctx.s.includes(c.subject_id)).map(c => c.id)))].slice(0, 20);
  // Deux cartes de schéma de la même page dont les cadres se recoupent montrent le même schéma : on ne l'envoie et ne l'affiche qu'une fois.
  function sameSch(a, b) {
    if (!a || !b || a.image_path !== b.image_path) return false;
    const ba = schBox(a), bb = schBox(b); if (!ba || !bb) return false;
    const iy = Math.max(0, Math.min(ba[2], bb[2]) - Math.max(ba[0], bb[0])), ix = Math.max(0, Math.min(ba[3], bb[3]) - Math.max(ba[1], bb[1]));
    const inter = iy * ix, minA = Math.min((ba[2] - ba[0]) * (ba[3] - ba[1]), (bb[2] - bb[0]) * (bb[3] - bb[1]));
    return minA > 0 && inter / minA >= 0.3;
  }
  function schCaption(c) {
    const all = (state.cards || []).filter(x => x.chapter_id === c.chapter_id && sameSch(c, x));
    const backs = [...new Set([c, ...all].map(x => String(x.back || "").replace(/\s+/g, " ").replace(/\.$/, "").trim()).filter(Boolean))];
    const txt = backs.slice(0, 3).join(" · ");
    return txt.length > 130 ? txt.slice(0, 127) + "…" : (txt || "Schéma du cours");
  }
  function ctxSchemas(ctx) {
    const chIds = new Set(ctxChapters(ctx)), kept = [], out = [];
    for (const c of (state.cards || [])) {
      if (!chIds.has(c.chapter_id) || !schBox(c)) continue;
      if (kept.some(x => sameSch(x, c))) continue;
      kept.push(c);
      const ch = state.chapters.find(x => x.id === c.chapter_id);
      out.push({ id: String(c.id), chap: ch ? ch.name : "", label: schCaption(c) });
      if (out.length >= 40) break;
    }
    return out;
  }
  // ---------- Prof « ultime » (2 déc.) ----------
  // Situation de révision envoyée au prof : contrôles à venir sur les cours liés, cartes les plus ratées, maîtrise par chapitre.
  function profContext(ctx) {
    const ids = ctxChapters(ctx); if (!ids.length) return undefined;
    const set = new Set(ids), subj = new Set(ctx.s.concat(ids.map(id => (state.chapters.find(c => c.id === id) || {}).subject_id)));
    let cl = []; try { cl = ctrls(); } catch (e) { cl = []; }
    const today = localDay(), name = id => (state.chapters.find(c => c.id === id) || {}).name || "";
    const controles = cl.filter(c => c.d >= today && subj.has(c.s) && (!Array.isArray(c.ch) || c.ch.some(x => set.has(x)))).slice(0, 4)
      .map(c => ({ date: c.d, dans_jours: Math.round((dayOf(c.d) - dayOf(today)) / 86400000), matiere: (state.subjects.find(x => x.id === c.s) || {}).name || "", chapitres: Array.isArray(c.ch) ? c.ch.map(name).filter(Boolean).slice(0, 8) : "toute la matière" }));
    const rates = state.cards.filter(c => set.has(c.chapter_id) && (c.wrong_count || 0) > 0).sort((a, b) => (b.wrong_count || 0) - (a.wrong_count || 0)).slice(0, 8)
      .map(c => ({ question: String(c.front || "").slice(0, 140), reponse: String(c.back || "").slice(0, 140), ratee: c.wrong_count || 0, reussie: c.right_count || 0 }));
    const maitrise = ids.slice(0, 12).map(id => { const cs = cardsOf(id); return { chapitre: name(id), maitrise_pct: cs.length ? mastery(cs) : null, cartes: cs.length }; });
    return { aujourd_hui: today, controles, cartes_souvent_ratees: rates, maitrise };
  }
  // Texte de la réponse pendant qu'elle s'écrit : on lit le champ "texte" du JSON encore incomplet.
  function partialTexte(raw) {
    const m = /"texte"\s*:\s*"/.exec(raw); if (!m) return "";
    let out = "", i = m.index + m[0].length;
    for (; i < raw.length; i++) {
      const ch = raw[i];
      if (ch === '"') break;
      if (ch !== "\\") { out += ch; continue; }
      const nx = raw[i + 1]; if (nx == null) break;
      if (nx === "u") { const h = raw.slice(i + 2, i + 6); if (h.length < 4) break; out += String.fromCharCode(parseInt(h, 16) || 32); i += 5; continue; }
      out += nx === "n" ? "\n" : nx === "t" ? " " : nx === "r" ? "" : nx; i++;
    }
    return out;
  }
  // Appel au prof avec la réponse écrite au fur et à mesure (comme Gemini ou ChatGPT). Sans flux possible : appel normal.
  async function profAsk(body, onText) {
    if (window.__fake) { // tests : morceaux de texte « en direct » simulés avant la réponse finale
      if (onText && Array.isArray(window.__fake.liveText)) for (const t of window.__fake.liveText) { onText(t); await new Promise(r => setTimeout(r, 250)); }
      return ai(body, "studio");
    }
    if (!window.ReadableStream || !window.TextDecoder) return ai(body, "studio");
    const { data: ses } = await sb.auth.getSession(); const tok = ses && ses.session && ses.session.access_token;
    if (!tok) return ai(body, "studio");
    const res = await fetch(C.SUPABASE_URL + "/functions/v1/studio", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok, apikey: C.SUPABASE_PUBLISHABLE_KEY }, body: JSON.stringify(Object.assign({ stream: true }, body)) });
    const ctype = res.headers.get("content-type") || "";
    if (!res.ok || ctype.includes("application/json")) {
      let j = null; try { j = await res.json(); } catch (e) {}
      if (j && !j.error && res.ok) return j;
      const code = j && j.error, e = new Error(aiErrMsg(code, j && j.detail)); e.code = code; throw e;
    }
    const rd = res.body.getReader(), dec = new TextDecoder(); let raw = "", last = 0;
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      raw += dec.decode(value, { stream: true });
      const k = raw.indexOf("\u0001"); if (k < 0 && Date.now() - last > 80) { last = Date.now(); try { onText(partialTexte(raw)); } catch (e) {} }
    }
    const k = raw.indexOf("\u0001"); if (k < 0) throw new Error("La réponse a été coupée. Réessaie.");
    const j = JSON.parse(raw.slice(k + 1));
    if (j.error) { const e = new Error(aiErrMsg(j.error, j.detail)); e.code = j.error; throw e; }
    return j;
  }
  // Barre de progression du chapitre (explication étape par étape) : étapes validées, étape en cours, examen final.
  let profPlanOpen = false;
  function planHtml(pl) {
    if (!pl || !Array.isArray(pl.etapes) || !pl.etapes.length) return "";
    const v = new Set(pl.validees || []), n = pl.etapes.length, pct = Math.round(v.size / n * 100);
    // Repliée par défaut (2 déc.) : sur un écran d'ordinateur portable, la liste des étapes prenait un tiers de la hauteur.
    // Une seule ligne : étape en cours, compteur, barre ; un appui déplie toutes les étapes.
    const cur = Math.max(0, Math.min(n - 1, Number(pl.courante) || 0));
    return `<details class="pplan"${profPlanOpen ? " open" : ""}><summary><span class="pplh"><b class="small pplt">${v.size === n ? "Toutes les étapes validées" : `Étape ${cur + 1}/${n} : ${esc(pl.etapes[cur])}`}</b><span class="small muted ppln">${v.size}/${n}</span><span class="pplc" aria-hidden="true"></span></span><span class="bar"><i style="width:${pct}%"></i></span></summary>
      <div class="pplsteps">${pl.etapes.map((e, k) => `<button type="button" class="pstep${v.has(k) ? " ok" : ""}${k === pl.courante ? " cur" : ""}" data-step="${k}" title="${esc(e)}"><span class="pstn">${v.has(k) ? I.check : k + 1}</span><span class="pstt">${esc(e)}</span></button>`).join("")}${v.size === n ? `<button type="button" class="pstep exam" data-step="exam"><span class="pstn">${I.spark}</span><span class="pstt">Examen final</span></button>` : ""}</div></details>`;
  }
  function profMd(text) {
    const parts = fixNl(text).split(/\[\[\s*schema\s*:\s*([^\]]+?)\s*\]\]/gi), shown = [];
    let html = "";
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 0) { if (parts[i].trim()) html += mdRich(parts[i]); continue; }
      const sid = parts[i].trim(), c = (state.cards || []).find(x => String(x.id) === sid);
      if (!c || !schBox(c) || shown.some(x => sameSch(x, c))) continue;
      shown.push(c);
      html += `<figure class="profsch" data-psch="${esc(c.id)}">${schemaHtml(c, false, "")}<figcaption class="profschcap"><span class="small muted">${mx(schCaption(c))}</span><button type="button" class="chip sm schbtn" data-schzoom="${esc(c.id)}">${I.search}Agrandir le schéma</button></figcaption></figure>`;
    }
    return html;
  }
  function ctxChips(ctx) {
    const subj = id => state.subjects.find(x => x.id === id) || {};
    return ctx.s.map(id => `<span class="pchip" style="--c:${esc(subj(id).color || "#9483ff")}"><span class="dot"></span><span class="pcn">${esc(subj(id).name || "")} · toute la matière</span><button class="pchipx" data-unctx="s:${id}" aria-label="Retirer ${esc(subj(id).name || "")}">${I.x}</button></span>`).join("")
      + ctx.ch.map(id => { const c = state.chapters.find(x => x.id === id) || {}, s = subj(c.subject_id); return `<span class="pchip" style="--c:${esc(s.color || "#9483ff")}"><span class="dot"></span><span class="pcn">${esc(c.name || "")}</span><button class="pchipx" data-unctx="c:${id}" aria-label="Retirer ${esc(c.name || "")}">${I.x}</button></span>`; }).join("");
  }
  // Comme dans les applis de chat : en rouvrant Merge (ou après 30 min ailleurs), l'onglet Prof s'ouvre sur une nouvelle
  // discussion ; les anciennes restent dans l'historique (☰).
  let profFresh = true, profHiddenAt = 0;
  // Retoucher l'onglet Prof quand on y est déjà : on repart sur une nouvelle discussion (comme rouvrir l'appli).
  document.addEventListener("merge:tabagain", e => { if (/^#exos/.test(e.detail)) profFresh = true; });
  document.addEventListener("visibilitychange", () => { if (document.hidden) profHiddenAt = Date.now(); else if (profHiddenAt && Date.now() - profHiddenAt > 30 * 60000) profFresh = true; });
  // Écran vide sans cours lié : les derniers chapitres travaillés, en un geste pour les lier.
  function recentChips() {
    const r = state.chapters.filter(c => cardsOf(c.id).length).slice(-3).reverse();
    if (!r.length) return "";
    return `<div class="precent"><span class="small muted">Tes derniers chapitres :</span><div class="chips">${r.map(c => { const s = state.subjects.find(x => x.id === c.subject_id) || {}; return `<button class="chip pchip" data-rch="${c.id}" style="--c:${esc(s.color || "#9483ff")}"><span class="rpill"><span class="dot"></span><span class="rct">${esc(c.name)}</span></span></button>`; }).join("")}</div></div>`;
  }
  function screenExos(arg) {
    drawTabs("exos");
    const p = profGet();
    if (profFresh) { profFresh = false; if (curConv(p).m.length) { const c = newConv(); p.convs.unshift(c); p.cur = c.id; profSave(p); } }
    // Ouvert depuis un chapitre (#exos-<id>) : on lie ce chapitre, dans une nouvelle discussion si la discussion en cours a déjà des messages.
    if (arg && state.chapters.some(c => c.id === arg) && !curConv(p).ctx.ch.includes(arg)) {
      let c = curConv(p); if (c.m.length) { c = newConv(); p.convs.unshift(c); p.cur = c.id; }
      c.ctx.ch.push(arg); c.at = Date.now(); profSave(p);
    }
    const conv = curConv(p), msgs = conv.m, linked = conv.ctx.ch.length + conv.ctx.s.length;
    const showTip = !linked && !msgs.length && !safeGet("merge.profTip");
    if (showTip) safeSet("merge.profTip", "1");
    app.classList.add("profmode");
    // Sur grand écran (PC) : historique toujours visible à gauche, conversation sur tout le reste.
    app.innerHTML = `<aside class="pside" aria-label="Mes discussions"><button class="btn" id="psnew">${I.plus}Nouvelle discussion</button><div class="pdlist">${histRows(p)}</div></aside><div class="pmain"><div class="row profhead"><button class="iconbtn flat" id="phist" aria-label="Mes discussions" title="Mes discussions">${I.menu}</button><h1 class="grow ptitle">${esc(conv.t || "Prof")}</h1><div class="pctx${linked ? "" : " none"}">${ctxChips(conv.ctx)}<button class="pchip add" id="pctx" aria-label="${linked ? "Modifier les cours liés" : "Lier un cours"}" title="${linked ? "Modifier les cours liés" : "Lier un cours"}">${I.book}<span class="pctxl">${linked ? "Modifier" : "Lier un cours"}</span></button></div><button class="iconbtn flat" id="pnew" aria-label="Nouvelle discussion" title="Nouvelle discussion">${I.edit}</button></div>
      ${planHtml(conv.plan)}
      <div class="exthread" id="exth" tabindex="0" role="log" aria-label="Conversation avec le prof">${msgs.length ? msgs.map((m, i) => `${m.r === "u" ? `<div class="urow">${msgActs(m, i, msgs)}` : ""}<div class="exmsg ${m.r === "u" ? "me" : "ai"}" data-mi="${i}">${m.r === "u" ? esc(m.t).replace(/\n/g, "<br>") + (m.img ? '<span class="small muted"> · photo envoyée</span>' : "") + (m.doc ? `<span class="small muted"> · ${esc(m.doc)}</span>` : "") : profMd(m.t) + qcmHtml(m, i) + fieldsHtml(m, i) + (i === msgs.length - 1 ? sugHtml(m) : "")}</div>${m.r === "u" ? "</div>" : msgActs(m, i, msgs)}`).join("") : `<div class="pempty"><span class="pico">${I.prof}</span><b>Pose-moi n'importe quelle question</b><p class="small muted">${linked ? "Je m'appuie sur tes cours liés." : "Un exercice, une explication ou un fichier joint avec&nbsp;+."}</p>${showTip ? `<div class="ptip" id="ptip"><span class="small grow">Lie un chapitre pour que le prof s'appuie sur ton cours.</span><button class="btn sm" id="ptipgo">Lier un cours</button><button class="iconbtn flat" id="ptipx" aria-label="Fermer">${I.x}</button></div>` : ""}${linked ? "" : recentChips()}</div>`}</div>
      <div class="pcomp"><div id="eximg" class="pimg" hidden></div><div class="pbar"><button class="iconbtn flat" id="pplus" aria-label="Ajouter une photo, un cours ou une demande rapide">${I.plus}</button><textarea id="exq" rows="1" maxlength="8000" placeholder="Écris ton message…"></textarea>${canDictate() ? `<button class="iconbtn flat" id="exmic" aria-label="Dicter">${I.mic}</button>` : ""}<button class="iconbtn psend" id="exsend" aria-label="Envoyer">${I.send}</button></div>
      <input id="exphoto" type="file" accept="image/*" capture="environment" hidden><input id="exfile" type="file" accept="${FILE_ACCEPT}" multiple hidden></div></div>`;
    const save = () => { conv.at = Date.now(); profSave(p); };
    // Cours liés.
    app.querySelectorAll("[data-unctx]").forEach(b => b.onclick = () => { const [k, id] = b.dataset.unctx.split(":"); conv.ctx[k === "s" ? "s" : "ch"] = conv.ctx[k === "s" ? "s" : "ch"].filter(x => x !== id); save(); screenExos(); });
    app.querySelectorAll("[data-rch]").forEach(b => b.onclick = () => { if (!conv.ctx.ch.includes(b.dataset.rch)) conv.ctx.ch.push(b.dataset.rch); save(); screenExos(); });
    $("pctx").onclick = () => ctxSheet(conv, () => { save(); screenExos(); });
    if ($("ptipgo")) $("ptipgo").onclick = () => { if ($("ptip")) $("ptip").remove(); $("pctx").click(); };
    if ($("ptipx")) $("ptipx").onclick = () => { if ($("ptip")) $("ptip").remove(); };
    $("pnew").onclick = () => { if (!msgs.length && !linked) return toast("Tu es déjà dans une nouvelle discussion."); const c = newConv(); p.convs.unshift(c); p.cur = c.id; profSave(p); screenExos(); };
    $("phist").onclick = () => histDrawer(p);
    $("psnew").onclick = () => $("pnew").click();
    histBind(app.querySelector(".pside"), p, what => { if (what === "del" || what === "edit") screenExos(); });
    // Quiz interactif dans la bulle : on touche une réponse, elle est corrigée tout de suite avec l'explication.
    // (on ne redessine que le quiz, pour ne pas faire sauter la conversation).
    const wireQcm = () => app.querySelectorAll("[data-qa]").forEach(b => b.onclick = () => {
      const [i, k, c] = b.dataset.qa.split("-").map(Number), m = msgs[i]; if (!m || !m.q || !m.q[k] || m.q[k].a != null) return;
      m.q[k].a = c; save(); ping(c === m.q[k].b);
      const box = app.querySelector(`[data-qbox="${i}"]`); if (box) { box.outerHTML = qcmHtml(m, i); renderMath(app); wireQcm(); }
    });
    wireQcm();
    // Réponses dans la bulle : l'IA donne un exercice avec des champs à remplir.
    app.querySelectorAll("[data-fsend]").forEach(b => b.onclick = () => {
      const i = +b.dataset.fsend, m = msgs[i]; if (!m || !m.f) return;
      const vals = m.f.map((_, k) => (app.querySelector(`[data-fv="${i}-${k}"]`) || {}).value || "").map(v => v.trim());
      if (!vals.some(Boolean)) return toast("Écris au moins une réponse.");
      m.rep = vals; save();
      $("exq").value = "Mes réponses :\n" + m.f.map((l, k) => "- " + l + " : " + (vals[k] || "(pas répondu)")).join("\n") + "\nCorrige-moi : dis ce qui est juste et où je me trompe.";
      send();
    });
    // Façon de répondre : dans des cases ici, ou sur le cahier puis une photo de la copie.
    app.querySelectorAll("[data-fmode]").forEach(b => b.onclick = () => { const m = msgs[+b.dataset.fmode]; if (!m) return; m.ici = b.dataset.m === "ici"; m.cahier = !m.ici; save(); screenExos(); });
    app.querySelectorAll("[data-fphoto]").forEach(b => b.onclick = () => $("exphoto").click());
    // Défilement : on montre le début de la dernière réponse du prof (comme dans une appli de chat), sinon le bas.
    const th = $("exth"), lastAi = th.querySelector(".exmsg.ai:last-child");
    if (lastAi && profJustAnswered) th.scrollTop = Math.max(0, lastAi.offsetTop - th.offsetTop - 8); else th.scrollTop = th.scrollHeight;
    profJustAnswered = false;
    const q = $("exq"), grow = () => { q.style.height = "auto"; q.style.height = Math.min(160, q.scrollHeight) + "px"; };
    q.oninput = grow;
    q.addEventListener("focus", () => document.body.classList.add("typing"));
    q.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== q) document.body.classList.remove("typing"); }, 100));
    q.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(hover: hover)").matches) { e.preventDefault(); send(); } };
    // Photo jointe (bouton +) : aperçu au-dessus du champ, retirable.
    let img = null, docImgs = []; // docImgs : pages en image du fichier joint, envoyées avec le prochain message (pas gardées sur l'appareil)
    const showImg = () => { const el = $("eximg"); el.hidden = !img; el.innerHTML = img ? `<img src="data:image/jpeg;base64,${img.data}" alt="Photo jointe"><span class="small">Photo prête</span><button class="iconbtn flat" id="pimgx" aria-label="Retirer la photo">${I.x}</button>` : ""; if (img) $("pimgx").onclick = () => { img = null; showImg(); }; };
    const onPhoto = async e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; try { img = await shrinkImage(f); showImg(); if (!q.value.trim()) q.value = "Voici ma copie : dis-moi ce qui est juste dans mon raisonnement et où je me suis trompé."; grow(); } catch (er) { toast("Photo illisible."); } };
    // Fichiers joints (17 nov.) : tous les formats de l'import (PDF, PowerPoint, Word, LibreOffice, texte, photos), lus sur
    // l'appareil avec les mêmes lecteurs. Le texte est gardé dans la discussion (le prof s'en sert à chaque message) ;
    // les pages en image (scans, schémas) partent avec le message suivant. Une seule photo = comme avant (copie à corriger).
    const showDoc = m => { const el = $("eximg"); el.hidden = !conv.doc && !m; el.innerHTML = m ? `<span class="spin" aria-hidden="true"></span><span class="small">${esc(m)}</span>` : conv.doc ? `<span class="mico">${I.book}</span><span class="small grow pdocn">${(conv.doc.names || [conv.doc.name]).map(n => `<b>${esc(n)}</b>`).join("")}<span>${docImgs.length ? plural(docImgs.length, "page en image", "pages en image") + " · " : ""}lu par le prof dans cette discussion</span></span><button class="iconbtn flat" id="pdocx" aria-label="Retirer le fichier">${I.x}</button>` : ""; if ($("pdocx")) $("pdocx").onclick = () => { delete conv.doc; docImgs = []; save(); showDoc(); }; };
    const onFiles = async e => {
      const files = [...e.target.files]; e.target.value = ""; if (!files.length) return;
      if (files.length === 1 && (files[0].type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(files[0].name))) return onPhoto({ target: { files, value: "" } });
      const fs = [], notes = [], budget = { pages: 0, maxImg: 120, imgs: 0, cut: false }, R = fileReaders({}, m => showDoc(m));
      try { for (const f of files) await R.readOne(f, fs, budget, notes, false); }
      catch (er) { showDoc(); return toast(er.message || "Fichier illisible."); }
      const text = fs.filter(x => x.text).map(x => x.text).join("\n\n").slice(0, 400000), pend = fs.filter(x => x.img).map(x => x.img).slice(0, 120); if (fs.filter(x => x.img).length > 120) budget.cut = true;
      if (!text.trim() && !pend.length) { showDoc(); return toast(notes[0] || "Je n'ai rien trouvé à lire dans ce fichier."); }
      conv.doc = { name: files.map(f => f.name).join(", ").slice(0, 2000), names: files.map(f => f.name).slice(0, 60), text, fresh: true }; docImgs = pend; save(); showDoc();
      if (budget.cut || notes.length) toast(budget.cut ? "Tout le texte est lu. Pour les schémas, seules les 120 premières pages sont envoyées en image." : notes[0]);
      if (!q.value.trim()) { q.value = "Voici mon document : "; grow(); q.focus(); }
    };
    $("exphoto").onchange = onPhoto; $("exfile").onchange = onFiles;
    if (conv.doc) showDoc();
    // « + » : petit menu au-dessus du bouton (comme ChatGPT ou Claude), plus une fenêtre en bas.
    $("pplus").onclick = () => pressMenu($("pplus"), [
      { label: "Prendre une photo", icon: I.cam, attr: 'id="pa-cam"', run: () => $("exphoto").click() },
      { label: "Joindre un fichier", sub: "PDF, PowerPoint, Word, photo…", icon: I.up, attr: 'id="pa-img"', run: () => $("exfile").click() },
      { label: "Lier un cours", icon: I.book, attr: 'id="pa-ctx"', run: () => $("pctx").click() },
      { head: "Demandes rapides" },
    ].concat(EXO_QUICK.map((x, i) => x[1] ? { label: x[0], attr: `data-pq="${i}"`, run: () => { q.value = x[1]; send(); } } : null).filter(Boolean)), { plain: true });
    if ($("exmic")) dictate($("exmic"), q, grow);
    app.querySelectorAll("[data-q]").forEach(b => b.onclick = () => { const x = EXO_QUICK[+b.dataset.q]; if (!x[1]) { $("pplus").click(); return; } q.value = x[1]; send(); });
    $("exsend").onclick = () => send();
    // Réponses proposées sous le dernier message du prof (comme les suggestions des applis de chat) : un appui l'envoie.
    app.querySelectorAll("[data-sug]").forEach(b => b.onclick = () => { if (b.dataset.sug === "*") { q.focus(); return; } q.value = b.dataset.sug; grow(); send(); });
    app.querySelectorAll("[data-copy]").forEach(b => b.onclick = async () => { const m = msgs[+b.dataset.copy]; if (!m) return; try { await navigator.clipboard.writeText(fixNl(m.t).replace(/\[\[\s*schema\s*:[^\]]*\]\]/gi, "").trim()); toast("Copié."); } catch (e) { toast("Impossible de copier ici."); } });
    app.querySelectorAll("[data-regen]").forEach(b => b.onclick = () => { const i = +b.dataset.regen; if (i !== msgs.length - 1 || msgs[i].r !== "a") return; const u = msgs[i - 1]; msgs.splice(i - 1, 2); save(); q.value = u ? u.t : ""; screenExos(); const q2 = $("exq"); if (q2) { q2.value = u ? u.t : ""; $("exsend").click(); } });
    // Écouter une réponse (voix Merge, ou celle de l'appareil) ; un 2e appui arrête.
    const plain = t => fixNl(t).replace(/\[\[\s*schema\s*:[^\]]*\]\]/gi, "").replace(/```[\s\S]*?```/g, " ").replace(/^#+\s*/gm, "").replace(/^\s*[-*>]\s+/gm, "").replace(/\|/g, " ").replace(/\*\*|__|`/g, "").trim();
    app.querySelectorAll("[data-read]").forEach(b => b.onclick = () => {
      const on = b.classList.contains("on"); app.querySelectorAll("[data-read].on").forEach(x => { x.classList.remove("on"); x.innerHTML = I.listen; });
      stopSpeak(); if (on) return;
      const m = msgs[+b.dataset.read]; if (!m) return;
      b.classList.add("on"); b.innerHTML = I.pause; b.setAttribute("aria-label", "Arrêter la lecture");
      speakText(plain(m.t), "fr-FR", () => { b.classList.remove("on"); b.innerHTML = I.listen; b.setAttribute("aria-label", "Écouter"); });
    });
    // Appui long sur ta question (téléphone) ou clic droit (PC) : Copier / Modifier, comme dans l'appli Claude.
    app.querySelectorAll(".exmsg.me[data-mi]").forEach(el => {
      const i = +el.dataset.mi;
      onLongPress(el, () => { const u = msgs[i]; if (!u || u.r !== "u") return; const canEdit = i === msgs.length - 1 || i === msgs.length - 2;
        pressMenu(el, [{ label: "Copier", icon: I.copy, run: async () => { try { await navigator.clipboard.writeText(u.t); toast("Copié."); } catch (e) { toast("Impossible de copier ici."); } } }]
          .concat(canEdit ? [{ label: "Modifier", icon: I.edit, run: () => { const b = app.querySelector(`[data-edit="${i}"]`); if (b) b.click(); } }] : []), { alignRight: true });
      });
    });
    app.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => { const i = +b.dataset.edit, u = msgs[i]; if (!u || u.r !== "u") return; msgs.splice(i); save(); screenExos(); const q2 = $("exq"); if (q2) { q2.value = u.t; q2.focus(); q2.dispatchEvent(new Event("input")); } });
    { const pp = app.querySelector(".pplan"); if (pp) pp.addEventListener("toggle", () => { profPlanOpen = pp.open; }); }
    app.querySelectorAll("[data-step]").forEach(b => b.onclick = () => { const k = b.dataset.step, pl = conv.plan; if (!pl) return; q.value = k === "exam" ? "Examen final du chapitre" : `Passons à l'étape ${+k + 1} : ${pl.etapes[+k]}`; grow(); send(); });
    wireInteractive(app);
    async function send() {
      const t = q.value.trim(); if (!t && !img && !(conv.doc && conv.doc.fresh)) return toast("Écris ton message.");
      if (state.offline) return toast("Il faut être connecté à Internet pour l'IA.");
      const docNew = conv.doc && conv.doc.fresh ? conv.doc : null, mine = Object.assign({ r: "u", t: t || "Voici ma copie.", img: !!img }, docNew ? { doc: conv.doc.name } : {}); msgs.push(mine); if (!conv.t) conv.t = mine.t.slice(0, 60); save();
      $("exsend").disabled = true; q.value = ""; grow();
      const pe = th.querySelector(".pempty"); if (pe) pe.remove();
      th.insertAdjacentHTML("beforeend", `<div class="exmsg me">${esc(mine.t).replace(/\n/g, "<br>")}${img ? '<span class="small muted"> · photo envoyée</span>' : ""}</div><div class="exmsg ai wait"><span class="spin" aria-hidden="true"></span> Je réfléchis…</div>`); th.scrollTop = th.scrollHeight;
      // Réponse écrite au fur et à mesure dans la bulle ; on suit le bas tant que l'élève ne remonte pas lire.
      let follow = true; th.onscroll = () => { follow = th.scrollHeight - th.scrollTop - th.clientHeight < 80; };
      // Écriture en direct (2 déc.) : Gemini envoie le texte par gros paquets ; on l'affiche petit à petit (quelques caractères
      // par image, plus vite s'il y a du retard) pour que ça s'écrive de façon fluide au lieu d'apparaître d'un coup.
      let liveTarget = "", liveShown = 0, liveRaf = 0;
      const liveDraw = () => {
        liveRaf = 0; const w = th.querySelector(".exmsg.ai.wait"); if (!w) return;
        const left = liveTarget.length - liveShown; if (left <= 0) return;
        liveShown += Math.max(3, Math.ceil(left / 14));
        let cut = liveTarget.slice(0, liveShown);
        // Bloc de formule ou de schéma pas encore fermé : on attend sa fin pour ne pas afficher du code brut.
        for (const fence of ["```", "$$"]) if ((cut.split(fence).length - 1) % 2) cut = cut.slice(0, cut.lastIndexOf(fence));
        w.classList.add("live"); w.innerHTML = profMd(cut); renderMath(w); if (follow) th.scrollTop = th.scrollHeight;
        if (liveShown < liveTarget.length) liveRaf = requestAnimationFrame(liveDraw);
      };
      const onText = t => { if (!t) return; liveTarget = t; if (!liveRaf) liveRaf = requestAnimationFrame(liveDraw); };
      const photo = img; img = null; showImg();
      try {
        const subjNames = conv.ctx.s.map(id => (state.subjects.find(x => x.id === id) || {}).name).filter(Boolean);
        let memo = ""; try { memo = safeGet("merge.profmem") || ""; } catch (e) {}
        // Pages en image du document : déposées dans le stockage (4 à la fois) plutôt que dans la requête, pour pouvoir en envoyer
        // beaucoup (plusieurs PDF d'exercices). Si le dépôt échoue, les 24 premières partent dans la requête comme avant.
        let docPaths = null;
        if (conv.doc && docImgs.length) {
          try {
            const w = th.querySelector(".exmsg.ai.wait"); if (w && docImgs.length > 4) w.insertAdjacentHTML("beforeend", `<span class="small pupl">Envoi de ${docImgs.length} pages…</span>`);
            const stamp = Date.now(), out = [];
            for (let k = 0; k < docImgs.length; k += 4) await Promise.all(docImgs.slice(k, k + 4).map(async (b, j) => {
              const pth = state.user.id + "/prof/" + stamp + "-" + (k + j) + ".jpg", arr = Uint8Array.from(atob(b), c => c.charCodeAt(0));
              const up = await sb.storage.from("cours").upload(pth, new Blob([arr], { type: "image/jpeg" }), { contentType: "image/jpeg", upsert: true }); if (up.error) throw up.error; out[k + j] = pth;
            }));
            docPaths = out;
          } catch (e) { docPaths = null; }
        }
        const r = await profAsk({ action: "exochat", memo, contexte: profContext(conv.ctx), plan: conv.plan || undefined, want_title: !conv.named, chapter_ids: ctxChapters(conv.ctx), matieres: subjNames, schemas: ctxSchemas(conv.ctx), messages: msgs.slice(-12).map(m => ({ r: m.r, t: m.t })), image: photo, doc: conv.doc ? { name: conv.doc.name, text: conv.doc.text, paths: docPaths || undefined, images: docPaths ? [] : docImgs.slice(0, 24) } : undefined }, onText);
        if (conv.doc && conv.doc.fresh) { delete conv.doc.fresh; docImgs = []; save(); showDoc(); }
        if (!conv.named && r.title) { conv.t = String(r.title).slice(0, 60); conv.named = true; }
        if (r.plan && Array.isArray(r.plan.etapes) && r.plan.etapes.length) conv.plan = r.plan;
        if (typeof r.memo === "string" && r.memo.trim()) safeSet("merge.profmem", r.memo.slice(0, 2500));
        const qcm = cleanQcm(r.qcm);
        const sug = (Array.isArray(r.suites) ? r.suites : []).map(x => String(x).slice(0, 60)).filter(Boolean).slice(0, 3);
        msgs.push(Object.assign({ r: "a", t: String(r.answer || "").slice(0, 16000) }, sug.length ? { s: sug } : {}, qcm.length ? { q: qcm } : Array.isArray(r.fields) && r.fields.length ? { f: r.fields.map(x => String(x).slice(0, 120)).slice(0, 6) } : {})); save();
        profJustAnswered = true; if (location.hash.startsWith("#exos")) screenExos();
      } catch (e) {
        const w = th.querySelector(".wait"); $("exsend").disabled = false;
        if (!w) return;
        w.classList.remove("wait", "live"); w.classList.add("aierr"); w.textContent = "";
        w.insertAdjacentHTML("beforeend", `<p>${esc(e.message || "L'IA n'a pas répondu. Réessaie.")}</p>`);
        // Réessayer : renvoie le même dernier message, sans le retaper.
        const u = msgs[msgs.length - 1];
        if (e.code !== "quota" && u && u.r === "u" && !u.img) {
          w.insertAdjacentHTML("beforeend", `<button type="button" class="btn small aiagain">${I.refresh} Réessayer</button>`);
          w.querySelector(".aiagain").onclick = () => { msgs.pop(); save(); screenExos(); const q2 = $("exq"); if (q2) { q2.value = u.t; $("exsend").click(); } };
        }
      }
    }
  }
  // Choisir les cours liés : des matières entières et/ou des chapitres, dans n'importe quelle matière.
  function ctxSheet(conv, done) {
    const ch = new Set(conv.ctx.ch), ss = new Set(conv.ctx.s);
    const list = state.subjects.map(s => ({ s, l: state.chapters.filter(c => c.subject_id === s.id) })).filter(x => x.l.length);
    const row = (c, s) => { const on = ss.has(s.id) || ch.has(c.id); return `<button type="button" class="ctxrow" data-cc="${c.id}" data-sid="${s.id}" aria-pressed="${on}"${ss.has(s.id) ? " disabled" : ""}><span class="ctxbox">${I.check}</span><span class="grow">${esc(c.name)}</span></button>`; };
    sheet(`<h1>Cours liés</h1><p class="muted small">Le prof s'appuiera sur ces cours. Coche des chapitres, ou toute une matière.</p>
      <div class="ctxlist">${list.map(({ s, l }) => `<div class="ctxsub" style="--c:${esc(s.color)}"><div class="ctxhead"><span class="dot"></span><b class="grow">${esc(s.name)}</b><button type="button" class="switch" role="switch" data-cs="${s.id}" aria-checked="${ss.has(s.id)}"><i></i><span>Toute la matière</span></button></div>${l.map(c => row(c, s)).join("")}</div>`).join("") || '<p class="muted">Crée d\'abord un chapitre dans Matières.</p>'}</div>
      <div class="sheetfoot"><button class="btn ghost" id="pctxnone">Aucun cours</button><button class="btn grow" id="pctxok">Valider</button></div>`, el => {
      el.querySelectorAll("[data-cs]").forEach(b => b.onclick = () => {
        const id = b.dataset.cs, on = !ss.has(id); on ? ss.add(id) : ss.delete(id); b.setAttribute("aria-checked", String(on));
        el.querySelectorAll(`[data-sid="${id}"]`).forEach(c => { c.disabled = on; if (on) ch.delete(c.dataset.cc); c.setAttribute("aria-pressed", String(on || ch.has(c.dataset.cc))); });
      });
      el.querySelectorAll("[data-cc]").forEach(b => b.onclick = () => { const id = b.dataset.cc, on = !ch.has(id); on ? ch.add(id) : ch.delete(id); b.setAttribute("aria-pressed", String(on)); });
      el.querySelector("#pctxnone").onclick = () => { conv.ctx = { ch: [], s: [] }; closeSheet(); done(); };
      el.querySelector("#pctxok").onclick = () => { conv.ctx = { ch: [...ch].filter(id => !ss.has((state.chapters.find(c => c.id === id) || {}).subject_id)), s: [...ss] }; closeSheet(); done(); };
    });
  }
  // Mes discussions : panneau qui glisse depuis la gauche (bouton ☰), comme dans une appli de chat. Nom donné automatiquement par l'IA.
  // Glisser le doigt vers la droite sur l'écran Prof ouvre l'historique (comme dans les applis de chat) ; vers la gauche le referme.
  (() => {
    let sx = 0, sy = 0, t0 = 0, okSwipe = false;
    // Bord gauche ou droit de l'écran : iPhone y lance le geste « retour en arrière » des sites web. Dans l'appli on le coupe
    // (sauf sur un bouton ou un champ, pour que les appuis marchent toujours) ; sur l'écran Prof ce geste ouvre l'historique.
    document.addEventListener("touchstart", e => { const t = e.touches[0]; if ((t.clientX < 22 || t.clientX > innerWidth - 22) && !(e.target.closest && e.target.closest("a,button,input,textarea,select,label,[role=button],.sheetwrap"))) e.preventDefault(); }, { passive: false });
    document.addEventListener("touchstart", e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; t0 = Date.now(); okSwipe = e.touches.length === 1 && !(e.target.closest && e.target.closest(".pctx,.chips,.pqchips,pre,.katex-display,textarea,input,.sheetwrap,table")); }, { passive: true });
    document.addEventListener("touchend", e => {
      if (!okSwipe) return; const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dy) > 60 || Math.abs(dx) < Math.abs(dy) * 1.5 || Date.now() - t0 > 800) return;
      const pd = document.getElementById("pdrawer");
      if (pd && dx < -60) { const c = pd.querySelector("[data-pdclose]"); if (c) c.click(); return; }
      if (!pd && dx > 70 && app.classList.contains("profmode") && !document.getElementById("sheet")) histDrawer(profGet());
    }, { passive: true });
  })();
  // Liste des discussions (panneau du téléphone et colonne fixe du PC).
  // Historique comme dans l'appli Claude (2 déc.) : une ligne par discussion (icône + titre), sans croix.
  // Appui long (téléphone), clic droit ou bouton « … » au survol (PC) → Épingler, Renommer, Supprimer.
  function histRows(p) {
    const list = p.convs.filter(c => c.m.length).sort((a, b) => b.at - a.at), today = localDay();
    const when = c => { if (c.pin) return "Épinglées"; const d = localDay(new Date(c.at)); if (d === today) return "Aujourd'hui"; const y = new Date(); y.setDate(y.getDate() - 1); if (d === localDay(y)) return "Hier"; return Date.now() - c.at < 7 * 864e5 ? "7 derniers jours" : "Plus ancien"; };
    const sorted = list.filter(c => c.pin).concat(list.filter(c => !c.pin));
    let last = "", rows = "";
    sorted.forEach(c => { const g = when(c); if (g !== last) { rows += `<p class="label pdgrp">${g}</p>`; last = g; } rows += `<div class="pdrow${c.id === p.cur ? " on" : ""}"><button class="pdconv" data-conv="${c.id}">${c.pin ? I.pin : I.chat}<b>${esc(c.t || "Discussion")}</b></button><button class="iconbtn flat pdmore" data-cmenu="${c.id}" aria-label="Options de la discussion">${I.dots}</button></div>`; });
    return rows || '<p class="muted small">Aucune discussion pour l\'instant.</p>';
  }
  function histBind(el, p, after) {
    const rename = c => sheet(`<h1>Renommer</h1><div class="stack"><div class="field"><label for="cmname">Nom de la discussion</label><input id="cmname" type="text" maxlength="60" value="${esc(c.t || "")}"></div><button class="btn" id="cmok">Enregistrer</button></div>`, s2 => {
      const inp = s2.querySelector("#cmname"); setTimeout(() => { inp.focus(); inp.select(); }, 50);
      const ok = () => { const v = inp.value.trim(); if (!v) return toast("Le nom ne peut pas être vide."); c.t = v.slice(0, 60); c.named = true; profSave(p); closeSheet(); after("edit"); };
      s2.querySelector("#cmok").onclick = ok; inp.onkeydown = e => { if (e.key === "Enter") ok(); };
    });
    const menu = (id, anchor) => {
      const c = p.convs.find(x => x.id === id); if (!c) return;
      pressMenu(anchor, [
        { label: c.pin ? "Ne plus épingler" : "Épingler", icon: I.pin, run: () => { c.pin = !c.pin; profSave(p); after("edit"); } },
        { label: "Renommer", icon: I.edit, run: () => rename(c) },
        { label: "Supprimer", icon: I.trash, danger: true, run: async () => {
          if (!(await askConfirm("Supprimer cette discussion ?", "« " + (c.t || "Discussion") + " » sera effacée. Tu ne pourras pas la récupérer."))) return;
          const wasCur = p.cur === c.id; p.convs = p.convs.filter(x => x.id !== c.id); profForget(p, c.id); if (wasCur) p.cur = null; profSave(p);
          after("del", wasCur); toast("Discussion supprimée.");
        } },
      ], { cloneBg: "var(--card)" });
    };
    el.querySelectorAll("[data-conv]").forEach(b => {
      b.onclick = () => { p.cur = b.dataset.conv; profSave(p); after("open"); screenExos(); };
      onLongPress(b, () => menu(b.dataset.conv, b));
    });
    el.querySelectorAll("[data-cmenu]").forEach(b => b.onclick = e => { e.stopPropagation(); menu(b.dataset.cmenu, b.closest(".pdrow") || b); });
  }
  function histDrawer(p) {
    const old = document.getElementById("pdrawer"); if (old) old.remove();
    const el = document.createElement("div"); el.id = "pdrawer"; el.className = "pdwrap";
    el.innerHTML = `<div class="pdshade" data-pdclose></div><aside class="pdpanel" role="dialog" aria-label="Mes discussions"><div class="row"><h2 class="grow" style="margin:0">Discussions</h2><button class="iconbtn flat" data-pdclose aria-label="Fermer">${I.x}</button></div><div class="pdlist">${histRows(p)}</div><button class="pdnewpill" id="pdnew">${I.plus}Nouvelle discussion</button></aside>`;
    document.body.appendChild(el); requestAnimationFrame(() => el.classList.add("open"));
    const close = () => { el.classList.remove("open"); setTimeout(() => el.remove(), 200); };
    el.querySelectorAll("[data-pdclose]").forEach(b => b.onclick = close);
    el.querySelector("#pdnew").onclick = () => { el.remove(); $("pnew").click(); };
    histBind(el, p, (what, wasCur) => {
      if (what === "open") { el.remove(); return; }
      if (wasCur || what === "edit") screenExos();
      el.remove(); histDrawer(profGet()); const nd = document.getElementById("pdrawer"); if (nd) nd.classList.add("open");
    });
  }
  // Champs de réponse d'un message de l'IA : choix de la façon de répondre, cases à remplir, ou réponses déjà envoyées.
  // Quiz rendu par le prof : [{ q, c: [choix], b: index de la bonne, e: explication, a: choix de l'élève }].
  function cleanQcm(x) {
    return (Array.isArray(x) ? x : []).map(o => ({ q: String(o && o.q || "").slice(0, 400), c: (Array.isArray(o && o.choix) ? o.choix : []).map(v => String(v).slice(0, 200)).slice(0, 5), b: Number(o && o.bonne), e: String(o && o.explication || "").slice(0, 600) })).filter(o => o.q && o.c.length >= 2 && o.b >= 0 && o.b < o.c.length).slice(0, 10);
  }
  function qcmHtml(m, i) {
    if (!Array.isArray(m.q) || !m.q.length) return "";
    const done = m.q.filter(o => o.a != null), ok = done.filter(o => o.a === o.b).length;
    return `<div class="pqcm" data-qbox="${i}">${m.q.map((o, k) => `<div class="pq${o.a != null ? (o.a === o.b ? " ok" : " ko") : ""}"><b>${k + 1}. ${mx(o.q)}</b><div class="pqc">${o.c.map((c, j) => `<button class="pqo${o.a != null && j === o.b ? " good" : ""}${o.a === j && j !== o.b ? " bad" : ""}" data-qa="${i}-${k}-${j}"${o.a != null ? " disabled" : ""}>${mx(c)}</button>`).join("")}</div>${o.a != null && o.e ? `<p class="small pqe">${mx(o.e)}</p>` : ""}</div>`).join("")}${done.length === m.q.length ? `<p class="pqscore"><b>${ok} / ${m.q.length}</b> ${ok === m.q.length ? "Parfait !" : ok >= m.q.length / 2 ? "Bien joué." : "Relis les explications, puis demande-moi un autre quiz."}</p>` : ""}</div>`;
  }
  // Sous les messages : copier (prof), régénérer (dernière réponse), modifier (ta dernière question).
  function msgActs(m, i, msgs) {
    const last = i === msgs.length - 1, lastMe = m.r === "u" && (i === msgs.length - 1 || i === msgs.length - 2);
    // Comme dans l'appli Claude (2 déc.) : sous la réponse du prof, une rangée d'icônes discrètes sans cadre (Copier, Écouter,
    // Régénérer). Ta question : rien d'affiché sur téléphone (appui long → Copier / Modifier) ; crayon au survol sur PC.
    if (m.r === "a") return `<div class="macts"><button type="button" class="mact" data-copy="${i}" aria-label="Copier" title="Copier">${I.copy}</button><button type="button" class="mact" data-read="${i}" aria-label="Écouter" title="Écouter">${I.listen}</button>${last ? `<button type="button" class="mact" data-regen="${i}" aria-label="Régénérer" title="Régénérer">${I.refresh}</button>` : ""}</div>`;
    return lastMe ? `<div class="macts me"><button type="button" class="mact" data-edit="${i}" aria-label="Modifier" title="Modifier">${I.edit}</button></div>` : "";
  }
  function sugHtml(m) {
    const l = Array.isArray(m.s) ? m.s.filter(Boolean).slice(0, 3) : [];
    return l.length ? `<div class="psug">${l.map(x => `<button type="button" class="chip psugc" data-sug="${esc(x)}">${esc(x)}</button>`).join("")}<button type="button" class="chip psugc ghost" data-sug="*">Autre…</button></div>` : "";
  }
  function fieldsHtml(m, i) {
    if (!Array.isArray(m.f) || !m.f.length) return "";
    if (m.rep) return `<div class="exform done">${m.f.map((l, k) => `<div class="exf"><span class="small muted">${esc(l)}</span><b>${esc(m.rep[k] || "—")}</b></div>`).join("")}</div>`;
    if (m.cahier) return `<div class="exform"><p class="small muted">Fais l'exercice sur ton cahier, puis envoie la photo de ta copie : je te dis ce qui est juste et où ça coince.</p><div class="row" style="flex-wrap:wrap"><button class="btn sm" data-fphoto="${i}">${I.cam}Envoyer ma copie</button><button class="btn sm ghost" data-fmode="${i}" data-m="ici">Répondre ici plutôt</button></div></div>`;
    if (!m.ici) return `<div class="exform"><p class="small"><b>Comment veux-tu répondre ?</b></p><div class="row" style="flex-wrap:wrap"><button class="btn sm" data-fmode="${i}" data-m="ici">Ici, dans des cases</button><button class="btn sm ghost" data-fmode="${i}" data-m="cahier">Sur mon cahier, puis une photo</button></div></div>`;
    return `<div class="exform">${m.f.map((l, k) => `<label class="exf"><span class="small">${esc(l)}</span><textarea rows="1" data-fv="${i}-${k}" placeholder="Ta réponse"></textarea></label>`).join("")}<div class="row" style="flex-wrap:wrap"><button class="btn sm" data-fsend="${i}">Envoyer mes réponses</button><button class="btn sm ghost" data-fmode="${i}" data-m="cahier">Sur mon cahier</button></div></div>`;
  }
  // Photo de copie : réduite (1 600 px, JPEG) avant l'envoi.
  async function shrinkImage(f) {
    const bmp = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), cv = document.createElement("canvas");
    cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k); cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
    return { mime: "image/jpeg", data: cv.toDataURL("image/jpeg", 0.82).split(",")[1] };
  }

// Clavier dans la conversation du Prof (PC). Le corps de la page ne défile pas dans cet écran : sans ceci, les flèches ne faisaient rien
// et seule la souris marchait. Page haut/bas, Début/Fin et flèches font défiler la conversation ; depuis la zone de texte, les flèches
// ne défilent que si elle est vide (sinon elles déplacent le curseur comme d'habitude).
document.addEventListener("keydown", (e) => {
  const th = document.getElementById("exth");
  if (!th || e.defaultPrevented || e.altKey || e.metaKey || e.shiftKey) return;
  const t = e.target, typing = t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.isContentEditable);
  if (typing && !(t.tagName === "TEXTAREA" && !t.value) && !/^Page/.test(e.key)) return;
  if (!typing && t && t !== th && t !== document.body && t.closest && t.closest("button,a,select,summary,[role=menu],.pmwrap")) return;
  const page = th.clientHeight * 0.9, line = 56;
  const to = { ArrowUp: th.scrollTop - line, ArrowDown: th.scrollTop + line, PageUp: th.scrollTop - page, PageDown: th.scrollTop + page, Home: 0, End: th.scrollHeight }[e.key];
  if (to === undefined || ((e.key === "Home" || e.key === "End") && typing) || e.ctrlKey) return;
  e.preventDefault(); th.scrollTo({ top: to, behavior: "auto" });
});
