  // ---------- Journée : planning de révision en frise, façon « Structured » (onglet de la barre du bas) ----------
  // merge.journee (synchronisé) = { setup, blocks: { "AAAA-MM-JJ": [bloc] }, weekly: [bloc avec wd 0-6 = lundi-dimanche], off: { jour: true }, done: { "jour|id": true } }
  // bloc = { id, start "HH:MM", dur (min), s (matière), ch (chapitre ou null = choisi par Merge), act, title }
  // Icônes au choix pour un bloc (surtout « Autre ») ; l'IA choisit aussi dans cette liste.
  const BICONS = [["play", "Vidéo"], ["book", "Lecture"], ["steps", "Devoirs"], ["sum", "Fiche"], ["listen", "Écoute"], ["bolt", "Sport"], ["cup", "Repas"], ["bulb", "Projet"], ["duo", "À plusieurs"], ["map", "Sortie"], ["home", "Maison"], ["star", "Perso"]];
  const bIcon = b => (b.ic && BICONS.some(x => x[0] === b.ic) ? I[b.ic] : I[actOf(b.act)[2]]);
  const ACTS = [["cartes", "Flashcards", "cards"], ["quiz", "Quiz", "quiz"], ["resume", "Résumé", "book"], ["exos", "Exercices", "steps"], ["controle", "Contrôle blanc", "check"], ["pause", "Pause", "cup"], ["libre", "Autre", "spark"]];
  const actOf = k => ACTS.find(a => a[0] === k) || ACTS[6];
  const jGet = () => { const j = jget("merge.journee", null) || {}; return { setup: !!j.setup, blocks: j.blocks && typeof j.blocks === "object" ? j.blocks : {}, weekly: Array.isArray(j.weekly) ? j.weekly : [], off: j.off || {}, done: j.done || {} }; };
  function jSave(j) { const old = localDay(new Date(Date.now() - 60 * 86400000)); Object.keys(j.blocks).forEach(k => { if (k < old) delete j.blocks[k]; }); Object.keys(j.off).forEach(k => { if (k < old) delete j.off[k]; }); Object.keys(j.done).forEach(k => { if (k.slice(0, 10) < old) delete j.done[k]; }); jset("merge.journee", j); }
  const hm = m => String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  const mins = t => { const [h, m] = String(t || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
  const durTxt = d => d >= 60 ? Math.floor(d / 60) + " h" + (d % 60 ? " " + String(d % 60).padStart(2, "0") : "") : d + " min";
  const jid = () => "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const dayOf = k => new Date(k + "T12:00:00");
  // Blocs d'un jour : ceux du jour + les blocs répétés chaque semaine, triés par heure.
  function blocksOn(j, k) { const wd = (dayOf(k).getDay() + 6) % 7; return (j.blocks[k] || []).concat(j.weekly.filter(b => b.wd === wd).map(b => Object.assign({}, b, { weekly: true }))).sort((a, b) => mins(a.start) - mins(b.start)); }
  const isDone = (j, k, b) => !!j.done[k + "|" + b.id];
  // Cours du lycée ce jour-là (emploi du temps), sauf si « Pas cours ».
  const schoolOn = (j, k) => j.off[k] ? [] : slotsOn(dayOf(k));
  // Chapitre conseillé pour une matière : celui du contrôle le plus proche, sinon le plus de cartes à revoir, sinon le moins maîtrisé.
  function bestChapter(sid) {
    const chs = state.chapters.filter(c => c.subject_id === sid && cardsOf(c.id).length); if (!chs.length) return null;
    const s = state.subjects.find(x => x.id === sid), only = s ? examChs(s) : null, pool = only ? chs.filter(c => only.includes(c.id)) : chs;
    return (pool.length ? pool : chs).map(c => ({ c, due: dueCards(cardsOf(c.id)).length, m: mastery(cardsOf(c.id)) })).sort((a, b) => b.due - a.due || a.m - b.m)[0].c;
  }
  // Un bloc peut viser plusieurs matières (b.ss) et plusieurs chapitres (b.chs) ; b.s et b.ch gardent le premier (anciens blocs).
  const bSubs = b => (Array.isArray(b.ss) && b.ss.length ? b.ss : b.s ? [b.s] : []).filter(id => state.subjects.some(x => x.id === id));
  const bChs = b => (Array.isArray(b.chs) && b.chs.length ? b.chs : b.ch ? [b.ch] : []).filter(id => state.chapters.some(c => c.id === id));
  // Lancer un bloc : plusieurs chapitres ou matières en flashcards = révision mélangée de tout ça.
  function goBlock(b) {
    const chs = bChs(b), subs = bSubs(b);
    if (b.act === "cartes" && (chs.length > 1 || (!chs.length && subs.length > 1))) {
      const ids = chs.length ? chs : state.chapters.filter(c => subs.includes(c.subject_id) && cardsOf(c.id).length).map(c => c.id);
      jset("merge.mixsel", { ids }); location.hash = "#mixte"; return true;
    }
    const to = blockTarget(b); if (to) { location.hash = to; return true; } return false;
  }
  document.addEventListener("click", e => { const a = e.target.closest && e.target.closest("[data-blkgo]"); if (!a) return; e.preventDefault(); const bl = blocksOn(jGet(), localDay()).find(x => x.id === a.dataset.blkgo); if (bl) goBlock(bl); });
  function blockTarget(b) {
    // Chapitre : celui choisi, ou celui que Merge choisit (b.auto) ; sans chapitre, on ouvre la matière.
    const ch = bChs(b)[0] || (b.s && b.auto ? (bestChapter(b.s) || {}).id : null);
    if (b.act === "cartes") return ch ? "#cartes-" + ch : b.s ? "#revision-" + b.s : "#cartes-jour";
    if (b.act === "quiz") return ch ? "#quiz-" + ch : null;
    if (b.act === "resume") return ch ? "#resume-" + ch : null;
    if (b.act === "exos") return ch ? "#exos-" + ch : "#exos";
    if (b.act === "controle") return ch ? "#controle-" + ch : null;
    return b.s ? "#matiere-" + b.s : null;
  }
  // Créneaux libres d'un jour, entre start et 22 h, hors cours et blocs déjà prévus.
  function freeSlots(j, k, from) {
    const busy = schoolOn(j, k).map(x => [mins(x.start), mins(x.end)]).concat(blocksOn(j, k).map(b => [mins(b.start), mins(b.start) + b.dur])).sort((a, b) => a[0] - b[0]);
    const out = []; let t = from;
    busy.forEach(([a, z]) => { if (a > t) out.push([t, a]); t = Math.max(t, z); });
    if (t < 22 * 60) out.push([t, 22 * 60]); return out.filter(([a, z]) => z - a >= 15);
  }
  // « Remplir ma journée » sans IA : 25 min de révision + 5 min de pause, matières du contrôle le plus proche puis cartes à revoir.
  function autoPlan(j, k) {
    const now = new Date(), isToday = k === localDay(), school = schoolOn(j, k);
    let from = isToday ? Math.ceil((now.getHours() * 60 + now.getMinutes() + 10) / 15) * 15 : (school.length ? Math.max(17 * 60, ...school.map(x => mins(x.end))) : 9 * 60);
    if (!isToday && school.length) from = Math.max(from, ...school.map(x => mins(x.end)) ) ;
    const subs = state.subjects.filter(s => state.chapters.some(c => c.subject_id === s.id && cardsOf(c.id).length));
    const score = s => { const c = nextCtrl(s), d = c ? daysUntil(c.d) : 99; return (d <= 14 ? 100 - d * 5 : 0) + dueCards(state.cards.filter(x => state.chapters.some(c2 => c2.id === x.chapter_id && c2.subject_id === s.id))).length; };
    const order = subs.sort((a, b) => score(b) - score(a)); if (!order.length) return [];
    const out = [], acts = ["cartes", "quiz", "cartes", "resume"]; let n = 0, budget = j.off[k] ? 240 : 90;
    for (const [a, z] of freeSlots(j, k, from)) {
      let t = a;
      while (budget >= 25 && t + 25 <= z && out.length < 12) {
        const s = order[n % order.length]; out.push({ id: jid(), start: hm(t), dur: 25, s: s.id, ch: null, auto: true, act: acts[Math.floor(n / order.length) % acts.length], title: "" }); t += 25; budget -= 25; n++;
        if (budget >= 25 && t + 30 <= z) { out.push({ id: jid(), start: hm(t), dur: 5, s: null, ch: null, act: "pause", title: "Pause" }); t += 5; }
      }
      if (budget < 25) break;
    }
    return out;
  }

  // Onglet Planning : on arrive sur l'emploi du temps (jour en frise, ou semaine), le calendrier du mois est le 2e sous-onglet (#mois).
  // Comme sur l'iPhone, « ‹ » remonte d'un niveau : jour → semaine → mois. Le niveau et le jour affichés sont gardés (merge.jview),
  // même si on quitte l'appli. hours = vue heure par heure du jour.
  const planSeg = cur => `<div class="seg" role="tablist" aria-label="Planning"><a role="tab" href="#calendrier" aria-selected="${cur === "edt"}">Emploi du temps</a><a role="tab" href="#mois" aria-selected="${cur === "mois"}">Calendrier</a></div>`;
  const jView = () => { const v = jget("merge.jview", null) || {}; return { lvl: ["mois", "semaine", "jour"].includes(v.lvl) ? v.lvl : "jour", day: /^\d{4}-\d{2}-\d{2}$/.test(v.day || "") ? v.day : localDay(), hours: !!v.hours }; };
  function jGo(lvl, day, hours) {
    const v = jView(), mois = lvl === "mois";
    jset("merge.jview", { lvl: mois ? (v.lvl === "mois" ? "jour" : v.lvl) : lvl, day: day || v.day, hours: hours === undefined ? v.hours : hours });
    const h = mois ? "#mois" : "#calendrier"; if (location.hash !== h) location.hash = h; else if (mois) screenCalendar(); else screenPlanning();
  }
  function screenPlanning() {
    const v = jView(); jDay = v.day; screenJournee();
    // Emploi du temps envoyé puis appli quittée : on récupère la lecture faite entre-temps.
    edtResume(e => { closeSheet(); if (e.ab && !e.ref) abSheet(); else if (location.hash === "#calendrier") screenPlanning(); });
  }
  // Vue semaine : chaque jour en une ligne, avec ses contrôles, ses cours et ses révisions prévues.
  function screenSemaine() {
    drawTabs("calendrier"); const j = jGet(), mon = mondayOf(dayOf(jDay)), today = localDay();
    const days = [...Array(7)].map((_, i) => { const d = new Date(mon); d.setDate(d.getDate() + i); return localDay(d); });
    const subj = id => state.subjects.find(x => x.id === id), colorOf = blockColor;
    const end = dayOf(days[6]);
    // Une ligne par jour : date, petite frise de la journée (7 h – 21 h : cours en couleur pâle, révisions en couleur pleine), résumé.
    const H0 = 7 * 60, H1 = 21 * 60, pos = (st, du) => { const a = Math.max(H0, st), z = Math.min(H1, st + du); return z <= a ? null : `left:${((a - H0) / (H1 - H0) * 100).toFixed(2)}%;width:${Math.max(1.2, (z - a) / (H1 - H0) * 100).toFixed(2)}%`; };
    const range = `${mon.getDate()}${mon.getMonth() !== end.getMonth() ? " " + mon.toLocaleDateString("fr-FR", { month: "short" }) : ""} – ${end.getDate()} ${end.toLocaleDateString("fr-FR", { month: "short" })}`;
    app.innerHTML = `${planSeg("edt")}<div class="jnav"><button class="linkbtn" id="jup">${I.back}${esc(dayOf(jDay).toLocaleDateString("fr-FR", { month: "long" }).replace(/^./, c => c.toUpperCase()))}</button><span class="grow"></span>${days.includes(today) ? "" : `<button class="btn sm" id="wtoday">Aujourd'hui</button>`}</div>
      <div class="wkhead"><button class="iconbtn flat" id="wprev" aria-label="Semaine précédente">${I.back}</button><div class="wktitle"><b>${esc(range)}</b>${edtGet().ab && weekAB(mon) ? `<span class="small muted">Semaine ${weekAB(mon)}</span>` : ""}</div><button class="iconbtn flat" id="wnext" aria-label="Semaine suivante" style="transform:scaleX(-1)">${I.back}</button></div>
      <div class="wklist card">${days.map(k => { const d = dayOf(k), bs = blocksOn(j, k), sc = schoolOn(j, k), cs = ctrls().filter(c => c.d === k).map(c => subj(c.s)).filter(Boolean), work = bs.filter(b => b.act !== "pause"), mins_ = work.reduce((a, b) => a + b.dur, 0), done = isDoneAll(j, k, bs);
        const segs = sc.map(x => { const p2 = pos(mins(x.start), mins(x.end) - mins(x.start)); return p2 ? `<i class="sc" style="${p2};--c:${esc((subjOfName(x.subject) || {}).color || "#64748b")}"></i>` : ""; }).join("") + work.map(b => { const p2 = pos(mins(b.start), b.dur); return p2 ? `<i style="${p2};--c:${esc(colorOf(b))}"></i>` : ""; }).join("");
        const meta = [j.off[k] ? "Pas cours" : sc.length ? plural(sc.length, "cours", "cours") : "", mins_ ? durTxt(mins_) + " de révision" : ""].filter(Boolean).join(" · ") || "Rien de prévu";
        return `<button class="wkrow${k === today ? " now" : ""}${!sc.length && !work.length && !cs.length ? " empty" : ""}" data-wd="${k}"><span class="wkdate"><span>${d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "")}</span><b>${d.getDate()}</b></span><span class="wkmain">${cs.length ? `<span class="wkexams">${cs.map(x => `<span class="wkexam" style="--c:${esc(x.color)}"><span class="dot"></span>Contrôle de ${esc(x.name)}</span>`).join("")}</span>` : ""}<span class="wkbar" aria-hidden="true">${segs}</span><span class="wkmeta small">${esc(meta)}${done ? ` <span class="wkdone">${I.check}fait</span>` : ""}</span></span><span class="wkgo" aria-hidden="true">${I.back}</span></button>`; }).join("")}</div>
      <p class="small muted wklegend"><i class="lg sc"></i>cours <i class="lg"></i>révisions · de 7 h à 21 h</p>`;
    $("jup").onclick = () => jGo("mois");
    if ($("wtoday")) $("wtoday").onclick = () => jGo("semaine", today);
    $("wprev").onclick = () => { const d = dayOf(jDay); d.setDate(d.getDate() - 7); jGo("semaine", localDay(d)); };
    $("wnext").onclick = () => { const d = dayOf(jDay); d.setDate(d.getDate() + 7); jGo("semaine", localDay(d)); };
    app.querySelectorAll("[data-wd]").forEach(b => b.onclick = () => jGo("jour", b.dataset.wd));
  }
  const isDoneAll = (j, k, bs) => { const w = bs.filter(b => b.act !== "pause"); return w.length > 0 && w.every(b => isDone(j, k, b)); };
  let jDay = null;
  // Grand écran (17 nov.) : une colonne à droite de la journée, pour ne pas laisser la moitié de l'écran vide :
  // le résumé du jour, les cartes à revoir et les prochains contrôles. Cachée sur téléphone (tout est déjà ailleurs).
  function jSide(j, list, school, freeMin) {
    const rev = list.filter(b => b.act !== "pause"), done = rev.filter(b => isDone(j, jDay, b)).length;
    const schoolMin = school.reduce((t, x) => t + mins(x.end) - mins(x.start), 0), due = state.cards ? dueCards(state.cards).length : 0;
    const ups = upCtrls().filter(x => x.c.d >= jDay).slice(0, 4);
    const line = (ic, b, t) => `<div class="jsl"><span class="jsi">${ic}</span><span><b>${b}</b><span class="small muted">${t}</span></span></div>`;
    return `<aside class="jside" aria-label="Résumé"><div class="card pad stack"><h3>${jDay === localDay() ? "Ta journée" : "Ce jour-là"}</h3>
      ${line(I.subj, school.length ? plural(school.length, "cours", "cours") : "Pas cours", school.length ? durTxt(schoolMin) + " au lycée" : "Journée libre")}
      ${line(I.clock, rev.length ? plural(rev.length, "révision", "révisions") : "Aucune révision", rev.length ? done + " faite" + (done > 1 ? "s" : "") + " sur " + rev.length : "Touche + pour en ajouter")}
      ${freeMin ? line(I.home, durTxt(freeMin) + " de libre", "Entre les cours et les révisions") : ""}
      ${due ? `<a class="btn" href="#cartes-jour">Réviser ${plural(due, "carte", "cartes")}</a>` : ""}</div>
      <div class="card pad stack"><h3>Prochains contrôles</h3>${ups.length ? ups.map(x => `<a class="jsctl" href="#matiere-${x.s.id}" style="--c:${esc(x.s.color)}"><span class="dot"></span><span class="grow"><b>${esc(x.s.name)}</b><span class="small muted">${dayOf(x.c.d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</span></span><span class="chev">${I.back}</span></a>`).join("") : `<p class="small muted">Aucun contrôle prévu. Ajoute-les avec le +, le planning de révision s'organise autour.</p>`}</div></aside>`;
  }
  function screenJournee() {
    drawTabs("calendrier"); nowTaskTick();
    const j = jGet(); jDay = jView().day;
    // Première ouverture : on demande l'emploi du temps (PDF ou photo), puis la semaine A ou B.
    if (!j.setup && !edtGet().slots.length) { j.setup = true; jSave(j); setTimeout(() => edtSetupSheet(), 300); }
    const sel = dayOf(jDay), mon = mondayOf(sel), week = [...Array(7)].map((_, i) => { const d = new Date(mon); d.setDate(d.getDate() + i); return localDay(d); });
    const today = localDay(), list = blocksOn(j, jDay), school = schoolOn(j, jDay), ab = weekAB(sel);
    const subj = id => state.subjects.find(x => x.id === id), colorOf = blockColor;
    const ctrlToday = upCtrls().filter(x => x.c.d === jDay), ctrlShown = new Set();
    const month = sel.toLocaleDateString("fr-FR", { month: "long" });
    // Frise : cours du lycée (gris) et blocs (couleur de la matière), avec les trous libres.
    const items = school.map(x => ({ school: true, start: x.start, dur: mins(x.end) - mins(x.start), x })).concat(list.map(b => ({ b, start: b.start, dur: b.dur }))).sort((a, b) => mins(a.start) - mins(b.start));
    let prevEnd = null, freeMin = 0; const rows = [];
    items.forEach(it => {
      const st = mins(it.start);
      if (prevEnd != null && st - prevEnd >= 30) freeMin += st - prevEnd;
      if (prevEnd != null && st - prevEnd >= 30) rows.push(`<button class="jgap" data-gap="${hm(prevEnd)}"><span>${durTxt(st - prevEnd)} de libre</span>${I.plus}</button>`);
      if (it.school) { const sj = subjOfName(it.x.subject), ct = sj && ctrlToday.find(x => x.s.id === sj.id && !ctrlShown.has(x)); if (ct) ctrlShown.add(ct); rows.push(`<div class="jrow school${ct ? " hasctl" : ""}"><span class="jpill" style="--c:${esc(sj ? sj.color : "#475569")};--h:${Math.min(96, Math.max(48, it.dur * .9))}px">${ct ? I.check : I.subj}</span><div class="jtxt"><span class="small muted">${esc(it.x.start)}–${esc(it.x.end)} (${durTxt(it.dur)})</span><b>${ct ? "Contrôle de " + esc(sj.name) : "Cours" + (sj ? " de " + esc(sj.name) : " : " + esc(it.x.subject))}</b>${ct ? `<a class="jctlink" href="#matiere-${sj.id}">${ct.c.ch && ct.c.ch.length ? plural(ct.c.ch.length, "chapitre", "chapitres") + " · " : ""}Réviser</a>` : ""}${it.x.room ? `<span class="small muted">Salle ${esc(it.x.room)}</span>` : ""}</div></div>`); }
      else { const b = it.b, done = isDone(j, jDay, b), s = subj(b.s), a = actOf(b.act), ch = b.ch && state.chapters.find(c => c.id === b.ch), auto = !b.ch && b.auto && b.s && bestChapter(b.s);
        const live = jDay === today && !done && mins(b.start) <= nowMin() && nowMin() < mins(b.start) + b.dur;
        rows.push(`<div class="jrow${done ? " done" : ""}${live ? " live" : ""}" ${live ? liveAttrs(b) + ` ` : ""}style="--c:${esc(colorOf(b))}${live ? ";--p:" + ((nowMin() - mins(b.start)) / b.dur * 100).toFixed(1) + "%" : ""}"><button class="jpill" data-go="${b.id}" style="--h:${Math.min(120, Math.max(48, b.dur * 1.1))}px" aria-label="Lancer : ${esc(b.title || a[1])}">${bIcon(b)}</button>
          <button class="jtxt" data-edit="${b.id}"><span class="small muted">${b.start}–${hm(mins(b.start) + b.dur)} (${durTxt(b.dur)})${b.weekly ? " · chaque semaine" : ""}</span><b>${esc(blockName(b))}</b>${live ? `<span class="small lrem">${remTxt(mins(b.start) + b.dur - nowMin())}</span>` : ""}${(() => { const cl = bChs(b).map(id => state.chapters.find(c => c.id === id).name); return cl.length ? `<span class="small muted">${esc(cl[0])}${cl.length > 1 ? " + " + (cl.length - 1) : ""}</span>` : auto ? `<span class="small muted">${esc(auto.name)}</span>` : ""; })()}</button>
          <button class="jcheck" data-done="${b.id}" role="checkbox" aria-checked="${done}" aria-label="Fait"><span>${done ? I.check : ""}</span></button></div>`); }
      prevEnd = Math.max(prevEnd || 0, st + it.dur);
    });
    // Contrôle d'une matière qui n'a pas d'heure de cours ce jour-là (ou pas d'emploi du temps) : une ligne en fin de journée.
    ctrlToday.filter(x => !ctrlShown.has(x)).forEach(x => rows.push(`<div class="jrow school hasctl"><span class="jpill" style="--c:${esc(x.s.color)};--h:48px">${I.check}</span><div class="jtxt"><b>Contrôle de ${esc(x.s.name)}</b><a class="jctlink" href="#matiere-${x.s.id}">${x.c.ch && x.c.ch.length ? plural(x.c.ch.length, "chapitre", "chapitres") + " · " : ""}Réviser</a></div></div>`));
    const dots = k => { const bs = blocksOn(j, k).filter(b => b.act !== "pause").slice(0, 4); return bs.map(b => `<i style="background:${esc(colorOf(b))}"></i>`).join(""); };
    app.innerHTML = `<div class="jnav"><button class="linkbtn" id="jup">${I.back}Calendrier</button><span class="grow"></span>${jDay !== today ? `<button class="btn sm" id="jback">Aujourd'hui</button>` : ""}<button class="btn sm ghost jai" id="jai" aria-label="Demander à l'IA d'organiser ta journée">${I.spark}IA</button><div class="jmwrap"><button class="iconbtn jmbtn" id="jmenu" aria-label="Ajouter" aria-haspopup="menu" aria-expanded="false">${I.plus}</button><div class="jmenu" id="jmenubox" role="menu" hidden><button role="menuitem" id="jadd">${I.clock}<span>Ajouter une révision</span></button><button role="menuitem" id="jctl">${I.check}<span>Ajouter un contrôle</span></button><button role="menuitem" id="joff" aria-pressed="${!!j.off[jDay]}">${I.home}<span>${j.off[jDay] ? "Remettre les cours" : "Pas cours ce jour-là"}</span></button></div></div></div><div class="jhead"><button class="jtitle" id="jtoday"><b>${sel.getDate()} ${esc(month)}</b> <span>${sel.getFullYear()}</span></button>${edtGet().ab && ab ? `<span class="pill">Sem. ${ab}</span>` : ""}</div>
      <div class="jweek"><button class="iconbtn flat" id="jprev" aria-label="Semaine précédente">${I.back}</button>${week.map(k => { const d = dayOf(k); return `<button class="jd${k === jDay ? " on" : ""}${k === today ? " now" : ""}" data-day="${k}"><span>${d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "")}</span><b>${d.getDate()}</b><span class="jdots">${dots(k)}</span></button>`; }).join("")}<button class="iconbtn flat" id="jnext" aria-label="Semaine suivante" style="transform:scaleX(-1)">${I.back}</button></div>
      <div class="jline">${rows.join("") || `<div class="card pad stack jempty"><b>Rien de prévu ${jDay === today ? "aujourd'hui" : "ce jour-là"}.</b><p class="small muted">Touche + en haut pour ajouter une révision ou un contrôle, ou « IA » pour l'organiser avec tes mots.</p></div>`}</div>
      ${edtGet().slots.length ? "" : `<button class="linkbtn" id="jedt">${I.cal}Ajouter mon emploi du temps</button>`}${jSide(j, list, school, freeMin)}`;
    const re = () => screenJournee();
    $("jup").onclick = () => jGo("mois");
    // En haut à droite (17 nov.) : « IA » (organiser la journée avec ses mots) et un seul « + » qui ouvre Ajouter une révision,
    // Ajouter un contrôle, Pas cours. Plus de bouton rond en bas : deux « + » qui ne faisaient pas la même chose, ce n'était pas clair.
    const mb = $("jmenubox"), closeM = () => { mb.hidden = true; $("jmenu").setAttribute("aria-expanded", "false"); document.removeEventListener("pointerdown", outM, true); };
    const outM = e => { if (!e.target.closest(".jmwrap")) closeM(); };
    $("jmenu").onclick = () => { if (!mb.hidden) return closeM(); mb.hidden = false; $("jmenu").setAttribute("aria-expanded", "true"); document.addEventListener("pointerdown", outM, true); };
    mb.querySelectorAll("button").forEach(b => b.addEventListener("click", closeM));
    app.querySelectorAll(".jweek [data-day]").forEach(b => b.onclick = () => jGo("jour", b.dataset.day));
    // Semaine précédente / suivante : on se place sur le lundi (ou sur aujourd'hui si c'est la semaine en cours).
    const weekJump = n => { const d = mondayOf(dayOf(jDay)); d.setDate(d.getDate() + 7 * n); const k = localDay(d); jGo("jour", localDay(mondayOf(new Date())) === k ? today : k); };
    if ($("jprev")) $("jprev").onclick = () => weekJump(-1);
    if ($("jnext")) $("jnext").onclick = () => weekJump(1);
    $("jtoday").onclick = () => jGo("jour", today);
    if ($("jback")) $("jback").onclick = () => jGo("jour", today);
    $("jctl").onclick = () => ctrlDaySheet(jDay, re);
    $("joff").onclick = () => { const x = jGet(); if (x.off[jDay]) delete x.off[jDay]; else x.off[jDay] = true; jSave(x); toast(x.off[jDay] ? "Pas cours ce jour-là : toute la journée est libre." : "Cours remis."); re(); };
    $("jadd").onclick = () => blockSheet(null);
    if ($("jedt")) $("jedt").onclick = () => edtSetupSheet();
    app.querySelectorAll("[data-gap]").forEach(b => b.onclick = () => blockSheet(null, b.dataset.gap));
    app.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => blockSheet(list.find(x => x.id === b.dataset.edit)));
    app.querySelectorAll("[data-done]").forEach(b => b.onclick = () => { const x = jGet(), key = jDay + "|" + b.dataset.done; if (x.done[key]) delete x.done[key]; else { x.done[key] = true; ping(true); } jSave(x); re(); });
    app.querySelectorAll("[data-go]").forEach(b => b.onclick = () => { const bl = list.find(x => x.id === b.dataset.go); if (!(bl && goBlock(bl))) blockSheet(bl); });
    $("jai").onclick = () => aiSheet();
  }
  // Ajouter ou modifier un bloc : activité, matière, chapitre (choisi par Merge par défaut), heure, durée, répétition.
  // Nom affiché d'un bloc.
  function blockName(b) { const n = bSubs(b).map(id => state.subjects.find(x => x.id === id).name); return b.title || (b.act === "pause" ? "Pause" : actOf(b.act)[1] + (n.length ? " · " + n.join(" + ") : "")); }
  // Tâche en cours : Merge connaît l'heure ; la couleur de la matière remplit le bloc au fil des minutes, avec le temps qui reste.
  const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; };
  function liveAttrs(b) { return `data-lstart="${mins(b.start)}" data-ldur="${b.dur}"`; }
  function remTxt(left) { const m = Math.max(1, Math.ceil(left)); return "il reste " + (m >= 60 ? durTxt(m) : m + " min"); }
  function nowTaskHtml() {
    const j = jGet(), k = localDay(), n = nowMin(), list = blocksOn(j, k).slice().sort((a, b) => mins(a.start) - mins(b.start));
    const cur = list.find(b => !isDone(j, k, b) && mins(b.start) <= n && n < mins(b.start) + b.dur);
    const nx = list.find(b => b !== cur && mins(b.start) > n && !isDone(j, k, b));
    if (!cur && !nx) return '<div id="nowtask"></div>';
    const p = cur ? Math.min(100, (n - mins(cur.start)) / cur.dur * 100) : 0;
    return `<div id="nowtask" class="stack">${cur ? `<a class="nowtask live" ${liveAttrs(cur)} href="#calendrier" data-blkgo="${cur.id}" style="--c:${esc(blockColor(cur))};--p:${p.toFixed(1)}%"><span class="ntfill"></span><span class="ntbody"><span class="small"><b>En cours</b> · <span class="lrem">${remTxt(mins(cur.start) + cur.dur - n)}</span></span><b class="ntname">${esc(blockName(cur))}</b><span class="small">${cur.start}–${hm(mins(cur.start) + cur.dur)}</span></span><span class="ntgo">${I.play}</span></a>` : ""}${nx ? `<a class="ntnext" href="#calendrier"><span class="dot" style="background:${esc(blockColor(nx))}"></span><span class="small">${cur ? "Ensuite" : "Prochaine tâche"} à <b>${nx.start}</b> : ${esc(blockName(nx))}</span></a>` : ""}</div>`;
  }
  // Toutes les 20 s : avance le remplissage et le temps restant (accueil et frise du jour), sans tout redessiner.
  let liveTimer = null;
  function nowTaskTick() {
    clearInterval(liveTimer);
    liveTimer = setInterval(() => {
      const box = $("nowtask"), lives = document.querySelectorAll("[data-lstart]");
      if (!box && !lives.length) { clearInterval(liveTimer); liveTimer = null; return; }
      const n = nowMin();
      if (box) { const t = document.createElement("div"); t.innerHTML = nowTaskHtml(); if (t.firstElementChild.outerHTML !== box.outerHTML) box.replaceWith(t.firstElementChild); }
      document.querySelectorAll(".jrow[data-lstart]").forEach(el => { const st = +el.dataset.lstart, d = +el.dataset.ldur; if (n >= st + d) { el.classList.remove("live"); el.removeAttribute("data-lstart"); const r = el.querySelector(".lrem"); if (r) r.remove(); return; } el.style.setProperty("--p", Math.min(100, (n - st) / d * 100).toFixed(1) + "%"); const r = el.querySelector(".lrem"); if (r) r.textContent = remTxt(st + d - n); });
    }, 20000);
  }
  // Couleur d'un bloc : celle choisie à la main, sinon celle de la matière (gris pour une pause).
  const BCOLORS = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#3b82f6", "#9483ff", "#ec4899"];
  function blockColor(b) { return b.color || (b.act === "pause" ? "#6b7280" : (state.subjects.find(x => x.id === b.s) || {}).color || "#9483ff"); }
  // Dicter : on enregistre la voix puis l'IA écrit ce qui a été dit (même résultat sur iPhone et sur PC, comprend « 14 h 15 »…).
  // Un appui = démarrer (bouton rouge), un appui = arrêter ; jamais bloqué : chaque étape a une limite de temps.
  // Si l'enregistrement n'existe pas sur l'appareil, on se rabat sur la dictée du navigateur.
  const canDictate = () => !!((navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder) || window.SpeechRecognition || window.webkitSpeechRecognition);
  // Bouton micro posé dans un champ de texte (Feuille blanche, Feynman, audio sur mesure…) : même dictée que le Prof.
  function addMic(id) {
    const f = document.getElementById(id); if (!f || f.dataset.mic || !canDictate()) return;
    f.dataset.mic = "1"; const w = document.createElement("div"); w.className = "micwrap"; f.parentNode.insertBefore(w, f); w.appendChild(f);
    const b = document.createElement("button"); b.type = "button"; b.className = "iconbtn micbtn"; b.setAttribute("aria-label", "Dicter"); b.innerHTML = I.mic; w.appendChild(b);
    dictate(b, f);
  }
  function dictate(btn, field, after) {
    let st = "idle", mr = null, stream = null, stopT = null, rec = null;
    const set = s2 => { st = s2; btn.classList.toggle("on", s2 === "rec"); btn.classList.toggle("busy", s2 === "busy"); btn.setAttribute("aria-label", s2 === "rec" ? "Arrêter et écrire" : "Dicter"); btn.setAttribute("aria-pressed", String(s2 === "rec")); };
    const put = t => { const base = field.value.trim(); field.value = (base ? base + " " : "") + t; if (after) after(); field.dispatchEvent(new Event("input")); };
    const release = () => { clearTimeout(stopT); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
    const canRecord = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
    btn.onclick = async () => {
      if (st === "busy") return;
      if (st === "rec") { if (mr && mr.state !== "inactive") { try { mr.stop(); } catch (e) { release(); set("idle"); } } else if (rec) { try { rec.stop(); } catch (e) {} set("idle"); } else { release(); set("idle"); } return; }
      if (!canRecord) {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return toast("La dictée n'est pas disponible ici.");
        rec = new SR(); rec.lang = "fr-FR"; rec.interimResults = true; const base = field.value;
        rec.onresult = e => { field.value = (base ? base + " " : "") + [...e.results].map(r => r[0].transcript).join(""); if (after) after(); };
        rec.onend = () => { rec = null; set("idle"); }; rec.onerror = () => { rec = null; set("idle"); };
        set("rec"); try { rec.start(); } catch (e) { rec = null; set("idle"); } return;
      }
      if (state.offline) return toast("Il faut être connecté à Internet pour dicter.");
      set("rec");
      try { stream = await Promise.race([navigator.mediaDevices.getUserMedia({ audio: true }), new Promise((_, ko) => setTimeout(() => ko(new Error("t")), 10000))]); }
      catch (e) { release(); set("idle"); return toast("Autorise le micro pour dicter (Réglages du téléphone > Merge ou Safari > Micro)."); }
      if (st !== "rec") { release(); return; }
      // Vocaux longs (1er déc.) : avant, l'enregistrement s'arrêtait tout seul au bout d'1 min (et un vocal de 10 min était perdu).
      // Maintenant on enregistre par morceaux de 2 min, envoyés à l'écriture pendant qu'on continue de parler, mis bout à bout
      // dans l'ordre ; jusqu'à 20 min. Son compressé (voix) pour que chaque morceau reste léger.
      let queue = Promise.resolve(), pending = 0, total = 0, heard = false;
      const ph = field.placeholder;
      // Transcription en direct (2 déc., comme dans Claude) : sur Chrome/Edge/Android, la reconnaissance du navigateur écrit
      // dans le champ PENDANT qu'on parle ; à la fin, le texte de Gemini (plus juste) le remplace. Sur iPhone (pas de
      // reconnaissance fiable en même temps que l'enregistrement), les morceaux font 20 s : le texte arrive au fur et à mesure.
      const SRc = window.SpeechRecognition || window.webkitSpeechRecognition;
      const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const useLive = !!(SRc && window.chrome && !apple), SEG = useLive ? 120 : 20;
      const base0 = field.value.trim(), gem = []; let live = null, liveDone = "", liveNow = "", liveOff = false;
      const showLive = () => { if (!useLive || st !== "rec") return; field.value = (base0 ? base0 + " " : "") + (liveDone + liveNow).trim(); if (after) after(); field.scrollTop = field.scrollHeight; field.dispatchEvent(new Event("input")); };
      const startLive = () => {
        if (!useLive || liveOff) return;
        try {
          live = new SRc(); live.lang = "fr-FR"; live.continuous = true; live.interimResults = true;
          live.onresult = e => { let now = ""; for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) liveDone += r[0].transcript.trim() + " "; else now += r[0].transcript; } liveNow = now; showLive(); };
          live.onerror = e => { if (!/no-speech|aborted/.test(e.error || "")) liveOff = true; };
          live.onend = () => { liveDone += liveNow ? liveNow.trim() + " " : ""; liveNow = ""; live = null; if (st === "rec" && !liveOff) setTimeout(startLive, 150); };
          live.start();
        } catch (e) { live = null; liveOff = true; }
      };
      const stopLive = () => { liveOff = true; if (live) { try { live.stop(); } catch (e) {} } };
      // Fin : le texte de Gemini remplace l'aperçu en direct (s'il n'a rien donné, l'aperçu reste).
      const finalize = () => { if (useLive && gem.length) { field.value = (base0 ? base0 + " " : "") + gem.join(" "); if (after) after(); field.dispatchEvent(new Event("input")); } };
      const send = (blob, type) => { pending++; queue = queue.then(async () => {
        try {
          const data = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = ko; r.readAsDataURL(blob); });
          const r = await Promise.race([ai({ action: "transcrire", audio: { mime: type.split(";")[0], data } }, "studio"), new Promise((_, ko) => setTimeout(() => ko(new Error("La dictée a mis trop de temps. Réessaie.")), 120000))]);
          if (r && r.text) { heard = true; if (useLive) gem.push(String(r.text).slice(0, 8000).trim()); else put(String(r.text).slice(0, 8000)); }
        } catch (e) { toast(e.message || "Un morceau de la dictée n'a pas marché."); }
        pending--; if (st === "busy" && !pending) { field.placeholder = ph; set("idle"); finalize(); if (!heard && !liveDone.trim()) toast("Je n'ai rien compris, réessaie."); }
      }); };
      const startSeg = () => {
        const chunks = []; let m;
        try { m = new MediaRecorder(stream, { audioBitsPerSecond: 32000 }); } catch (e) { try { m = new MediaRecorder(stream); } catch (e2) { release(); set("idle"); toast("Le micro ne marche pas ici."); return false; } }
        mr = m; m.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
        m.onstop = () => {
          const type = m.mimeType || "audio/mp4", blob = new Blob(chunks, { type }), more = m._more;
          if (blob.size >= 1500) send(blob, type);
          if (more && st === "rec") { startSeg(); return; }
          mr = null; release(); stopLive();
          if (!pending) { finalize(); set("idle"); if (!heard && blob.size < 1500) toast("Je n'ai rien entendu. Garde le doigt loin du micro et parle normalement."); }
          else { set("busy"); field.placeholder = "J'écris ce que tu as dit…"; }
        };
        m.start(250);
        clearTimeout(stopT); stopT = setTimeout(() => { if (m.state === "inactive") return; total += SEG; m._more = total < 1200; if (!m._more) toast("20 minutes : j'écris ce que tu as dit."); m.stop(); }, SEG * 1000);
        return true;
      };
      if (!startSeg()) return;
      startLive();
      toast(useLive ? "Je t'écoute, le texte s'écrit en direct. Touche encore le micro quand tu as fini." : "Je t'écoute, le texte s'écrit au fur et à mesure. Touche encore le micro quand tu as fini.");
    };
  }
  function blockSheet(b, at) {
    const j = jGet(), edit = !!b, v = Object.assign({ act: "cartes", s: null, ch: null, start: at || hm(Math.max(mins("17:00"), Math.ceil((new Date().getHours() * 60 + new Date().getMinutes()) / 15) * 15)), dur: 30, title: "", weekly: false }, b || {});
    const durs = [15, 20, 30, 45, 60, 90, 120, 150, 180];
    // Matières et chapitres : plusieurs possibles, tout est facultatif ; un 2e appui enlève.
    const ss = new Set(b ? bSubs(b) : []), cc = new Set(b ? bChs(b) : []); let autoCh = !!(b && b.auto);
    const paint = el => {
      const noSubj = v.act === "pause";
      el.querySelector("#bacts").innerHTML = ACTS.map(a => `<button type="button" class="actbtn" data-ba="${a[0]}" aria-pressed="${v.act === a[0]}">${I[a[2]]}<span>${a[1]}</span></button>`).join("");
      const sel = state.subjects.filter(x => ss.has(x.id)), one = sel.length === 1 ? bestChapter(sel[0].id) : null;
      el.querySelector("#bsubj").innerHTML = noSubj ? "" : `<span class="label">Matières (facultatif, plusieurs possibles)</span><div class="chips">${state.subjects.map(x => `<button type="button" class="chip" data-bs="${x.id}" aria-pressed="${ss.has(x.id)}" style="--c:${esc(x.color)}"><span class="dot"></span>${esc(x.name)}</button>`).join("") || '<span class="small muted">Ajoute d\'abord une matière.</span>'}</div>
        ${sel.map(x => { const l = state.chapters.filter(c => c.subject_id === x.id); return l.length ? `<div class="bchgrp" style="--c:${esc(x.color)}"><span class="small muted"><span class="dot"></span>Chapitres de ${esc(x.name)} (facultatif)</span><div class="chips">${l.map(c => `<button type="button" class="chip bchip" data-bch="${c.id}" aria-pressed="${cc.has(c.id)}">${cc.has(c.id) ? I.check : ""}${esc(c.name)}</button>`).join("")}</div></div>` : ""; }).join("")}
        ${one && ![...cc].some(id => (state.chapters.find(c => c.id === id) || {}).subject_id === sel[0].id) ? `<button type="button" class="switch" role="switch" id="bauto" aria-checked="${autoCh}"><i></i><span>Laisser Merge choisir le chapitre (${esc(one.name)})</span></button>` : ""}`;
      el.querySelector("#bcols").innerHTML = `<button type="button" class="bcol auto" data-bc="" aria-pressed="${!v.color}" aria-label="Couleur de la matière" style="--c:${esc(blockColor({ act: v.act, s: state.subjects.filter(x => ss.has(x.id)).map(x => x.id)[0] || null }))}"><i></i><span>Matière</span></button>` + BCOLORS.map(c => `<button type="button" class="bcol" data-bc="${c}" aria-pressed="${v.color === c}" aria-label="Couleur ${c}" style="--c:${c}"><i></i></button>`).join("");
      el.querySelectorAll("[data-bc]").forEach(x => x.onclick = () => { v.color = x.dataset.bc || null; paint(el); });
      el.querySelector("#bicwrap").hidden = v.act === "pause";
      el.querySelector("#bicons").innerHTML = `<button type="button" class="bic" data-bic="" aria-pressed="${!v.ic}" aria-label="Icône de l'activité">${I[actOf(v.act)[2]]}</button>` + BICONS.map(x => `<button type="button" class="bic" data-bic="${x[0]}" aria-pressed="${v.ic === x[0]}" aria-label="${x[1]}" title="${x[1]}">${I[x[0]]}</button>`).join("");
      el.querySelectorAll("[data-bic]").forEach(x => x.onclick = () => { v.ic = x.dataset.bic || null; paint(el); });
      el.querySelector("#bdurs").innerHTML = durs.map(d => `<button type="button" class="chip" data-bd="${d}" aria-pressed="${v.dur === d}">${durTxt(d)}</button>`).join("") + `<button type="button" class="chip" data-bd="libre" aria-pressed="${!durs.includes(v.dur)}">Autre</button>`;
      el.querySelector("#bfree").hidden = durs.includes(v.dur) && !v.free;
      el.querySelector("#bslide").value = v.dur; el.querySelector("#bslv").textContent = durTxt(v.dur);
      // « Autre » : n'importe quelle activité (sport, coloriage, devoir…), matière et chapitre facultatifs, aucune par défaut.
      el.querySelectorAll("[data-ba]").forEach(x => x.onclick = () => { v.act = x.dataset.ba; if (v.act === "pause" && v.dur > 15) v.dur = 5; paint(el); });
      el.querySelectorAll("[data-bs]").forEach(x => x.onclick = () => { const id = x.dataset.bs; if (ss.has(id)) { ss.delete(id); state.chapters.filter(c => c.subject_id === id).forEach(c => cc.delete(c.id)); } else ss.add(id); paint(el); });
      el.querySelectorAll("[data-bch]").forEach(x => x.onclick = () => { const id = x.dataset.bch; cc.has(id) ? cc.delete(id) : cc.add(id); paint(el); });
      if (el.querySelector("#bauto")) el.querySelector("#bauto").onclick = () => { autoCh = !autoCh; paint(el); };
      el.querySelectorAll("[data-bd]").forEach(x => x.onclick = () => { if (x.dataset.bd === "libre") { v.free = true; if (durs.includes(v.dur)) v.dur = Math.min(300, v.dur + 5); } else { v.free = false; v.dur = +x.dataset.bd; } paint(el); });
    };
    sheet(`<h1>${edit ? "Modifier" : "Ajouter au planning"}</h1>
      <div class="bsec"><span class="label">Activité</span><div class="actgrid" id="bacts"></div></div>
      <div class="bsec" id="bsubj"></div>
      <div class="bsec"><label class="label" for="bstart">Début</label><input id="bstart" class="btime" type="time" value="${esc(v.start)}"></div>
      <div class="bsec"><span class="label">Durée</span><div class="chips" id="bdurs"></div><div class="bfree" id="bfree" hidden><input type="range" id="bslide" min="5" max="300" step="5" aria-label="Durée en minutes"><b id="bslv"></b></div></div>
      <div class="bsec" id="bicwrap"><span class="label">Icône</span><div class="bicons" id="bicons"></div></div>
      <div class="bsec"><span class="label">Couleur</span><div class="bcols" id="bcols"></div></div>
      <div class="bsec"><label class="label" for="btitle">Nom (facultatif)</label><input id="btitle" type="text" maxlength="60" value="${esc(v.title || "")}" placeholder="${"Ex. Fiche sur la mitose, Sport, Devoir de philo…"}"></div>
      ${edit && b.weekly ? '<p class="small muted">Ce bloc revient chaque semaine.</p>' : `<button type="button" class="switch" role="switch" id="bweek" aria-checked="false"><i></i><span>Répéter chaque semaine</span></button>`}
      <div class="sheetfoot">${edit ? '<button class="btn ghost" id="bdel">Supprimer</button>' : ""}<button class="btn grow" id="bok">${edit ? "Enregistrer" : "Ajouter"}</button></div>`, el => {
      paint(el); let weekly = false;
      el.querySelector("#bslide").oninput = e => { v.dur = +e.target.value; v.free = true; el.querySelector("#bslv").textContent = durTxt(v.dur); el.querySelectorAll("[data-bd]").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.bd === "libre" ? true : +x.dataset.bd === v.dur && false))); };
      if (el.querySelector("#bweek")) el.querySelector("#bweek").onclick = e => { weekly = !weekly; e.currentTarget.setAttribute("aria-checked", String(weekly)); };
      el.querySelector("#bok").onclick = () => {
        const pause = v.act === "pause", subs = pause ? [] : state.subjects.filter(x => ss.has(x.id)).map(x => x.id), chs = pause ? [] : [...cc].filter(id => subs.includes((state.chapters.find(c => c.id === id) || {}).subject_id));
        const x = jGet(), nb = { id: edit ? b.id : jid(), start: el.querySelector("#bstart").value || v.start, dur: v.dur, s: subs[0] || null, ch: chs[0] || null, act: v.act, title: el.querySelector("#btitle").value.trim().slice(0, 60) };
        if (subs.length > 1) nb.ss = subs; if (chs.length > 1) nb.chs = chs; if (v.color) nb.color = v.color; if (v.ic && v.act !== "pause") nb.ic = v.ic; if (autoCh && subs.length === 1 && !chs.length) nb.auto = true;
        if (v.act === "libre" && !nb.s && !nb.title) return toast("Donne un nom à ton activité.");
        if (edit && b.weekly) { const i = x.weekly.findIndex(y => y.id === b.id); if (i >= 0) x.weekly[i] = Object.assign(nb, { wd: b.wd }); }
        else if (!edit && weekly) x.weekly.push(Object.assign(nb, { wd: (dayOf(jDay).getDay() + 6) % 7 }));
        else { const l = x.blocks[jDay] || []; const i = l.findIndex(y => y.id === nb.id); if (i >= 0) l[i] = nb; else l.push(nb); x.blocks[jDay] = l; }
        jSave(x); closeSheet(); toast(edit ? "Modifié." : "Ajouté à ta journée."); screenJournee();
      };
      if (el.querySelector("#bdel")) el.querySelector("#bdel").onclick = async () => { if (!(await askConfirm("Supprimer ce bloc ?", (b.weekly ? "Il revient chaque semaine : il sera supprimé de toutes les semaines. " : "") + "« " + blockName(b) + " » sera retiré de ton planning."))) return; const x = jGet(); if (b.weekly) x.weekly = x.weekly.filter(y => y.id !== b.id); else x.blocks[jDay] = (x.blocks[jDay] || []).filter(y => y.id !== b.id); jSave(x); closeSheet(); toast("Supprimé."); screenJournee(); };
    });
  }
  // Aperçu d'un plan (fait par Merge ou par l'IA) avant de l'ajouter.
  function previewSheet(plan, intro, byDay) {
    const days = byDay || { [jDay]: plan }, all = Object.entries(days).filter(([, l]) => l.length);
    sheet(`<div class="row"><span class="mico big">${I.spark}</span><h1>Ton plan</h1></div><p class="muted">${intro}</p>
      ${all.map(([k, l]) => `${all.length > 1 || k !== jDay ? `<span class="label">${esc(fmtDate(k))}</span>` : ""}<div class="jprev">${l.map(b => { const s = state.subjects.find(x => x.id === b.s), a = actOf(b.act); return `<div class="row" style="--c:${esc(blockColor(b))}"><span class="jpill sm">${bIcon(b)}</span><span class="grow"><span class="small muted">${b.start} · ${durTxt(b.dur)}</span><br><b>${esc(blockName(b))}</b></span></div>`; }).join("")}</div>`).join("")}
      <button class="btn" id="pok">Ajouter à ma journée</button><button class="btn ghost" data-close>Annuler</button>`, el => {
      el.querySelector("#pok").onclick = () => { const x = jGet(); all.forEach(([k, l]) => { x.blocks[k] = (x.blocks[k] || []).concat(l); }); jSave(x); closeSheet(); toast("Plan ajouté."); screenJournee(); };
    });
  }
  // Mode IA : on écrit (ou on dicte au micro) ce qu'on veut, l'IA range ça dans la journée (1 appel).
  function aiSheet() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    sheet(`<div class="row"><span class="mico big">${I.spark}</span><h1>Organise ma journée</h1></div><p class="muted">Dis ce que tu veux faire, avec tes mots. Exemple : « Ce soir 30 min de maths et un quiz de SVT, je finis à 18 h ».</p>
      <div class="field"><textarea id="aiq" rows="4" maxlength="600" placeholder="Qu'est-ce que tu veux prévoir ?"></textarea></div>
      <div class="row">${canDictate() ? `<button class="iconbtn" id="aimic" aria-label="Dicter">${I.mic}</button>` : ""}<span class="grow"></span><button class="btn" id="aigo">${I.spark}Générer</button></div><p class="note" id="aimsg" role="status"></p>`, el => {
      if (el.querySelector("#aimic")) dictate(el.querySelector("#aimic"), el.querySelector("#aiq"));
      el.querySelector("#aigo").onclick = async () => {
        const q = el.querySelector("#aiq").value.trim(); if (q.length < 4) return toast("Écris ce que tu veux prévoir.");
        if (state.offline) return toast("Il faut être connecté à Internet pour l'IA.");
        const msg = el.querySelector("#aimsg"); msg.textContent = "L'IA prépare ta journée…"; el.querySelector("#aigo").disabled = true;
        try {
          const j = jGet(), days = [...Array(7)].map((_, i) => { const d = dayOf(jDay); d.setDate(d.getDate() + i); return localDay(d); });
          const ctx = { aujourdhui: localDay(), heure: hm(new Date().getHours() * 60 + new Date().getMinutes()), jour_choisi: jDay,
            jours: days.map(k => ({ date: k, pas_cours: !!j.off[k], cours: schoolOn(j, k).map(x => x.start + "-" + x.end + " " + x.subject), deja: blocksOn(j, k).map(b => ({ id: b.id, debut: b.start, duree: b.dur, act: b.act, matiere: (state.subjects.find(x => x.id === b.s) || {}).name || "", fait: isDone(j, k, b) })) })),
            matieres: state.subjects.map(s => ({ id: s.id, nom: s.name, controle: (nextCtrl(s) || {}).d || null, chapitres: state.chapters.filter(c => c.subject_id === s.id && cardsOf(c.id).length).map(c => ({ id: c.id, nom: c.name, a_revoir: dueCards(cardsOf(c.id)).length, maitrise: mastery(cardsOf(c.id)) })) })) };
          const r = await ai({ action: "planjour", demande: q, contexte: ctx }, "studio");
          const ok = (r.blocks || []).map(b => ({ id: jid(), date: days.includes(b.date) ? b.date : jDay, start: /^([01]\d|2[0-3]):[0-5]\d$/.test(b.start || "") ? b.start : null, dur: Math.max(5, Math.min(240, Math.round(+b.dur || 0))), s: state.subjects.some(x => x.id === b.s) ? b.s : null, ch: state.chapters.some(c => c.id === b.ch && c.subject_id === b.s) ? b.ch : null, act: ACTS.some(a => a[0] === b.act) ? b.act : "libre", title: String(b.title || "").slice(0, 60), ...(BICONS.some(x => x[0] === b.ic) ? { ic: b.ic } : {}) })).filter(b => b.start && b.dur);
          const moved = (r.deplacer || []).filter(m => m && m.id && days.includes(m.date) && /^([01]\d|2[0-3]):[0-5]\d$/.test(m.start || ""));
          if (moved.length) { const x = jGet(); moved.forEach(m => { Object.keys(x.blocks).forEach(k => { const i = (x.blocks[k] || []).findIndex(b => b.id === m.id); if (i >= 0) { const [b] = x.blocks[k].splice(i, 1); b.start = m.start; (x.blocks[m.date] = x.blocks[m.date] || []).push(b); } }); }); jSave(x); }
          if (!ok.length && !moved.length) throw new Error(r.message || "L'IA n'a rien proposé. Précise ta demande.");
          const byDay = {}; ok.forEach(b => { (byDay[b.date] = byDay[b.date] || []).push(b); delete b.date; });
          if (!ok.length) { closeSheet(); toast(r.message || "C'est fait."); return screenJournee(); }
          previewSheet(ok, esc(r.message || "Voici ce que je te propose."), byDay);
        } catch (e) { showErr(msg, e); el.querySelector("#aigo").disabled = false; }
      };
      setTimeout(() => el.querySelector("#aiq").focus(), 100);
    });
  }
  // Première ouverture de Journée : envoyer son emploi du temps (PDF ou photo), puis dire si on est en semaine A ou B.
  function edtSetupSheet() {
    sheet(`<div class="row"><span class="mico big">${I.cal}</span><h1>Ton emploi du temps</h1></div><p class="muted">Envoie le PDF (ou une photo) de ton emploi du temps : tes cours s'affichent dans ta journée et tu vois tout de suite quand tu es libre pour réviser.</p>
      <label class="btn" for="sedt">${I.up}Envoyer mon emploi du temps</label><input id="sedt" type="file" accept="application/pdf,image/*" hidden><p class="note" id="sedtmsg" role="status"></p>
      <button class="btn ghost" data-close>Plus tard</button>`, el => {
      el.querySelector("#sedt").onchange = async ev => {
        const f = ev.target.files[0]; if (!f) return; const msg = el.querySelector("#sedtmsg");
        try {
          const got = await edtRead(f, msg); if (!got.length) throw new Error("Je n'ai trouvé aucun cours. Essaie un fichier plus net.");
          const e = edtGet(); e.slots = got; e.ab = got.some(x => x.week); jset("merge.edt", e);
          toast(plural(got.length, "cours ajouté", "cours ajoutés") + ".");
          if (e.ab) abSheet(); else { closeSheet(); screenJournee(); }
        } catch (er) { showErr(msg, er); }
      };
    });
  }
  function abSheet() {
    sheet(`<h1>Semaine A ou B ?</h1><p class="muted">${abQuestion()} Merge alterne ensuite tout seul chaque lundi.</p><div class="row"><button class="btn grow" data-ab="A">Semaine A</button><button class="btn grow" data-ab="B">Semaine B</button></div>`, el => {
      el.querySelectorAll("[data-ab]").forEach(b => b.onclick = () => { const e = edtGet(); e.ab = true; e.ref = { monday: localDay(abMonday()), letter: b.dataset.ab }; jset("merge.edt", e); closeSheet(); toast("Semaine " + b.dataset.ab + " enregistrée."); screenJournee(); });
    });
  }

  // Contrôles d'un jour, depuis la frise : toucher une ou plusieurs matières, puis choisir les chapitres.
  function ctrlDaySheet(k, after) {
    const draw = el => {
      const onDay = ctrls().filter(c => c.d === k);
      // Contrôles déjà prévus ce jour : une ligne chacun avec un vrai bouton « Retirer » (avant : il fallait retoucher la matière).
      el.querySelector("#cdlist").innerHTML = onDay.map(c => { const x = state.subjects.find(y => y.id === c.s) || {}; return `<div class="cdrow" style="--c:${esc(x.color || "#9483ff")}"><span class="dot"></span><b class="grow">${esc(x.name || "Matière")}</b><button class="btn sm ghost softdel" data-cdrm="${c.id}">${I.trash}Retirer</button></div>`; }).join("");
      el.querySelectorAll("[data-cdrm]").forEach(b => b.onclick = async () => { const c = ctrls().find(x => x.id === b.dataset.cdrm), x = c && state.subjects.find(y => y.id === c.s); await ctrlDel(b.dataset.cdrm); toast("Contrôle" + (x ? " de " + x.name : "") + " retiré."); draw(el); });
      el.querySelector("#cdchips").innerHTML = state.subjects.filter(x => !onDay.some(c => c.s === x.id)).map(x => `<button class="chip" data-sub="${x.id}" aria-pressed="false" style="--c:${esc(x.color)}"><span class="dot"></span>&nbsp;${esc(x.name)}</button>`).join("") || (state.subjects.length ? '<span class="muted small">Toutes tes matières ont un contrôle ce jour-là.</span>' : '<span class="muted">Ajoute d\'abord une matière.</span>');
      el.querySelectorAll("[data-sub]").forEach(b => b.onclick = async () => {
        const sub = state.subjects.find(x => x.id === b.dataset.sub), have = ctrls().find(c => c.s === sub.id && c.d === k);
        if (have) { await ctrlDel(have.id); toast("Contrôle de " + sub.name + " retiré."); return draw(el); }
        if (isFree(sub)) { const err = await saveExam(sub.id, { date: null, free: false }); if (err) return fail(err, "Date non enregistrée"); }
        const c = await ctrlAdd(sub.id, k); if (c) ctrlChSheet(c.id, after); else draw(el);
      });
    };
    sheet(`<div class="row"><span class="mico big">${I.check}</span><h1>Contrôles</h1></div><p class="muted">${esc(fmtDate(k))}</p><div class="stack" id="cdlist"></div><p class="label">Ajouter un contrôle de</p><div class="chips" id="cdchips"></div><button class="btn ghost" id="cdok">Terminé</button>`, el => { draw(el); el.querySelector("#cdok").onclick = () => { closeSheet(); after(); }; });
  }
