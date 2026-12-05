  // ---------- utilitaires ----------
  // Bibliothèques lourdes (PDF, fichiers Office) chargées seulement quand on en a besoin : démarrage plus rapide sur téléphone.
  const libP = {};
  function needLib(src, test) { if (test()) return Promise.resolve(); return libP[src] || (libP[src] = new Promise((ok, ko) => { const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = () => { delete libP[src]; ko(new Error("Chargement impossible. Vérifie ta connexion.")); }; document.head.appendChild(sc); })); }
  const needPdf = () => needLib("vendor/pdf.min.js", () => !!window.pdfjsLib), needZip = () => needLib("vendor/jszip.min.js", () => !!window.JSZip);
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  let toastT;
  // ---------- Bouton de lancement (V2, 5 déc.) ----------
  // Le même partout (accueil, matière, chapitre) : dégradé violet, carré arrondi avec une flèche qui glisse vers la droite,
  // titre et petite ligne d'info. cls : classes en plus (gardées pour les tests et le placement).
  const goBtn = (href, title, sub, cls) => `<a class="go${cls ? " " + cls : ""}" href="${href}"><span class="goic" aria-hidden="true">${I.arrowR}</span><span class="got"><b>${title}</b>${sub ? `<span>${sub}</span>` : ""}</span></a>`;
  // ---------- Écrans vides illustrés (V2, 5 déc.) ----------
  // Dessins maison (pas d'images), aux couleurs de l'appli. emptyState(dessin, titre, texte, boutons HTML).
  const ART = {
    livres: '<svg class="art" viewBox="0 0 160 110" aria-hidden="true"><ellipse cx="80" cy="100" rx="58" ry="6" fill="var(--track)"/><rect x="28" y="56" width="104" height="18" rx="5" fill="var(--brand-2)" opacity=".35"/><rect x="36" y="38" width="92" height="18" rx="5" fill="var(--brand)"/><rect x="24" y="74" width="112" height="20" rx="5" fill="var(--surface-2)" stroke="var(--line)"/><path d="M46 47h40M36 84h56" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".85"/><circle cx="126" cy="26" r="13" fill="var(--brand-2)"/><path d="M126 20v12M120 26h12" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>',
    calendrier: '<svg class="art" viewBox="0 0 160 110" aria-hidden="true"><ellipse cx="80" cy="102" rx="54" ry="5" fill="var(--track)"/><rect x="34" y="20" width="92" height="76" rx="12" fill="var(--surface-2)" stroke="var(--line)"/><rect x="34" y="20" width="92" height="22" rx="12" fill="var(--brand)"/><rect x="34" y="32" width="92" height="10" fill="var(--brand)"/><g fill="var(--track)"><rect x="46" y="52" width="14" height="12" rx="3"/><rect x="66" y="52" width="14" height="12" rx="3"/><rect x="86" y="52" width="14" height="12" rx="3"/><rect x="46" y="70" width="14" height="12" rx="3"/><rect x="66" y="70" width="14" height="12" rx="3"/></g><rect x="86" y="70" width="14" height="12" rx="3" fill="var(--brand-2)"/></svg>',
    check: '<svg class="art" viewBox="0 0 160 110" aria-hidden="true"><ellipse cx="80" cy="102" rx="46" ry="5" fill="var(--track)"/><circle cx="80" cy="52" r="38" fill="var(--surface-2)" stroke="var(--line)"/><circle cx="80" cy="52" r="26" fill="var(--brand)"/><path d="M68 52l8 8 16-17" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="124" cy="22" r="5" fill="var(--brand-2)"/><circle cx="34" cy="30" r="4" fill="var(--brand-2)" opacity=".6"/></svg>',
    corbeille: '<svg class="art" viewBox="0 0 160 110" aria-hidden="true"><ellipse cx="80" cy="102" rx="40" ry="5" fill="var(--track)"/><rect x="50" y="34" width="60" height="62" rx="10" fill="var(--surface-2)" stroke="var(--line)"/><rect x="44" y="24" width="72" height="12" rx="6" fill="var(--brand)"/><path d="M68 50v30M80 50v30M92 50v30" stroke="var(--track)" stroke-width="4" stroke-linecap="round"/></svg>',
  };
  const emptyState = (art, title, text, action) => `<div class="card empty">${ART[art] || ""}<h2>${title}</h2>${text ? `<p>${text}</p>` : ""}${action || ""}</div>`;
  // ---------- Menu « appui long », comme dans l'appli Claude (2 déc.) ----------
  // L'élément touché se soulève (léger agrandissement), le reste de l'écran s'assombrit et se floute, et un petit menu
  // apparaît juste en dessous (ou au-dessus s'il n'y a pas la place). items : [{ icon, label, danger, run }].
  function haptic() {
    try { if (navigator.vibrate) { navigator.vibrate(8); return; } } catch (e) { /* rien */ }
    // iPhone (Safari 18+) : basculer un interrupteur <input switch> donne un petit retour haptique.
    try { let l = document.getElementById("hapticlbl"); if (!l) { l = document.createElement("label"); l.id = "hapticlbl"; l.style.cssText = "position:fixed;left:-99px;top:0;opacity:0;pointer-events:none"; l.innerHTML = '<input type="checkbox" switch>'; document.body.appendChild(l); } l.click(); } catch (e) { /* rien */ }
  }
  function pressMenu(target, items, opts) {
    opts = opts || {};
    const old = document.getElementById("pmwrap"); if (old) old.remove();
    const r = target.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    const wrap = document.createElement("div"); wrap.id = "pmwrap"; wrap.className = "pmwrap";
    if (opts.plain) wrap.classList.add("plain");
    const menu = document.createElement("div"); menu.className = "pmenu"; menu.setAttribute("role", "menu");
    menu.innerHTML = items.map((it, k) => it.head ? `<p class="pmh">${esc(it.head)}</p>` : `<button type="button" role="menuitem" class="pmi${it.danger ? " danger" : ""}" data-pmi="${k}"${it.attr ? " " + it.attr : ""}><span>${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ""}</span>${it.icon || ""}</button>`).join("");
    if (!opts.plain) { const clone = target.cloneNode(true); clone.removeAttribute("id"); clone.classList.add("pmclone"); clone.classList.remove("pressing");
      clone.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;` + (opts.cloneBg ? `background:${opts.cloneBg};` : ""); wrap.appendChild(clone); }
    wrap.appendChild(menu); document.body.appendChild(wrap);
    const mw = Math.min(260, W - 24), mh = menu.offsetHeight || items.length * 50;
    let left = opts.alignRight ? r.right - mw : r.left; left = Math.max(12, Math.min(W - mw - 12, left));
    let top = r.bottom + 10; if (top + mh > H - 16) top = Math.max(16, r.top - mh - 10);
    // Élément très grand (long message) : le menu reste visible en bas de l'écran.
    if (top < 16 || top + mh > H - 16) top = H - mh - 24;
    menu.style.cssText = `left:${left}px;top:${top}px;width:${mw}px;transform-origin:${opts.alignRight ? "top right" : "top left"}`;
    requestAnimationFrame(() => wrap.classList.add("open"));
    const esc_ = e => { if (e.key === "Escape") close(); };
    const close = () => { document.removeEventListener("keydown", esc_); wrap.classList.remove("open"); wrap.style.pointerEvents = "none"; setTimeout(() => wrap.remove(), 160); };
    document.addEventListener("keydown", esc_);
    wrap.addEventListener("click", e => { if (!e.target.closest(".pmenu")) close(); });
    // L'action part tout de suite (pas après l'animation) : ouvrir l'appareil photo ou un fichier doit rester dans le geste.
    menu.querySelectorAll("[data-pmi]").forEach(b => b.onclick = () => { close(); const it = items[+b.dataset.pmi]; if (it && it.run) it.run(); });
    try { window.getSelection().removeAllRanges(); } catch (e) { /* rien */ }
  }
  // Branche l'appui long (téléphone) et le clic droit (PC) sur un élément. Pendant l'appui, l'élément rétrécit un peu.
  function onLongPress(el, open) {
    let t = null, sx = 0, sy = 0, fired = false;
    const cancel = () => { if (t) { clearTimeout(t); t = null; } el.classList.remove("pressing"); };
    el.addEventListener("contextmenu", e => { e.preventDefault(); if (!fired) open(); });
    el.addEventListener("touchstart", e => { const q = e.touches[0]; sx = q.clientX; sy = q.clientY; fired = false; el.classList.add("pressing");
      t = setTimeout(() => { t = null; fired = true; el.classList.remove("pressing"); if (navigator.vibrate) haptic(); open(); }, 450); }, { passive: true });
    el.addEventListener("touchmove", e => { const q = e.touches[0]; if (t && Math.hypot(q.clientX - sx, q.clientY - sy) > 10) cancel(); }, { passive: true });
    // iPhone : pas de vibration possible au moment où le menu s'ouvre (pas de geste en cours) ; on vibre quand le doigt se relève.
    el.addEventListener("touchend", e => { if (fired) { e.preventDefault(); fired = false; if (!navigator.vibrate) haptic(); } cancel(); });
    el.addEventListener("touchcancel", cancel);
    el.addEventListener("click", e => { if (el._pmJustFired) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  }
  function toast(m) { toastEl.textContent = m; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (toastEl.hidden = true), 3200); }
  function $(id) { return document.getElementById(id); }
  function safeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  // Ces clés sont gardées sur l'appareil ET dans le compte (table user_kv) : on retrouve la même chose sur téléphone et sur PC.
  // Restent sur l'appareil seulement : kvts (horodatages), file (révisions en attente d'envoi), cache.* et gen.* (copies de la base), erreurs.* (copie de secours de la table mistakes). Le thème est dans le profil.
  const SYNC = /^merge\.(paris|jeux|profmem|fav|typed|resume|pomomute|pomocfg|badges|level|voice|rate|lofivol|lofi|cmore|noinstall|tuto|profTip|note\..+|hl\..+|occl\..+|hist\..+|time\..+|libre\..+|examch\..+|mixsel|controles|boostnext|boostj|journee|exo\..+|prof|boss\..+|mnemo\..+|rewards|wallet|edt|vengine|redresse|methode\..+|bac\..+|sumv\..+|ecoute\..+|flash\..+|jobseen\..+)$/;
  let kvTs = {}, kvQueue = {}, kvTimer = null, kvOff = false, kvAt = 0;
  try { kvTs = JSON.parse(localStorage.getItem("merge.kvts") || "{}") || {}; } catch (e) { kvTs = {}; }
  const kvSaveTs = () => { try { localStorage.setItem("merge.kvts", JSON.stringify(kvTs)); } catch (e) { /* rien */ } };
  function safeSet(k, v) {
    let same = false; try { same = localStorage.getItem(k) === String(v); localStorage.setItem(k, v); } catch (e) { /* stockage indisponible */ }
    if (SYNC.test(k) && !(same && kvTs[k])) { kvTs[k] = Date.now(); kvSaveTs(); kvQueue[k] = String(v); clearTimeout(kvTimer); kvTimer = setTimeout(kvFlush, 900); }
  }
  async function kvFlush() {
    clearTimeout(kvTimer); if (!state.user || kvOff) return;
    // Jamais de valeur coupée (V2, 5 déc.) : un JSON tronqué devenait illisible sur l'autre appareil. Trop gros → gardé ici seulement.
    // merge.prof passe par la table prof_convs quand elle existe (09c-exos.js).
    const rows = Object.entries(kvQueue).filter(([key, value]) => value.length <= 190000 && !(key === "merge.prof" && profTableOn())).map(([key, value]) => ({ user_id: state.user.id, key, value, updated_at: new Date(kvTs[key] || Date.now()).toISOString() })); kvQueue = {};
    if (!rows.length) return;
    try { const r = await sb.from("user_kv").upsert(rows); if (r.error) { if (/user_kv|schema cache|does not exist/i.test(r.error.message || "")) kvOff = true; else rows.forEach(x => { if (kvQueue[x.key] == null) kvQueue[x.key] = x.value; }); } }
    catch (e) { rows.forEach(x => { if (kvQueue[x.key] == null) kvQueue[x.key] = x.value; }); }
  }
  // Récupère ce que les autres appareils ont enregistré ; le plus récent gagne. Renvoie true si quelque chose a changé ici.
  async function kvPull() {
    if (!state.user || kvOff) return false; kvAt = Date.now();
    let r; try { r = await sb.from("user_kv").select("key,value,updated_at").eq("user_id", state.user.id); } catch (e) { return false; }
    if (r.error) { if (/user_kv|schema cache|does not exist/i.test(r.error.message || "")) kvOff = true; return false; }
    state.kvOk = true; let changed = false; const remote = {};
    (r.data || []).forEach(row => {
      const ts = Date.parse(row.updated_at) || 0; remote[row.key] = ts; if (!SYNC.test(row.key)) return;
      if (row.key === "merge.prof" && profTableOn()) return;
      if (!kvTs[row.key] || ts > kvTs[row.key]) { try { if (localStorage.getItem(row.key) !== row.value) { localStorage.setItem(row.key, row.value); changed = true; } } catch (e) { /* rien */ } kvTs[row.key] = ts; }
    });
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!SYNC.test(k)) continue; if (remote[k] == null || (kvTs[k] || 0) > remote[k]) { if (!kvTs[k]) kvTs[k] = Date.now(); kvQueue[k] = localStorage.getItem(k); } } } catch (e) { /* rien */ }
    kvSaveTs(); kvFlush();
    let pc = false; try { pc = await profPull(); } catch (e) { /* prochain passage */ }
    return changed || pc;
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") return void kvFlush();
    if (state.user && state.profile && Date.now() - kvAt > 45000) kvPull().then(ch => { if (ch) applyRewards(); if (ch && /^#?(accueil|matieres|progres|calendrier|chapitre-.*|matiere-.*)?$/.test(location.hash)) route(); });
  });
  window.addEventListener("pagehide", () => { kvFlush(); });
  // Toutes les 2 minutes quand l'appli est ouverte : récupère ce qui a changé sur l'autre appareil.
  setInterval(() => { if (document.visibilityState === "visible" && state.user && state.profile && !state.offline && Date.now() - kvAt > 110000) kvPull().then(ch => { if (ch && /^#?(accueil|matieres|progres|calendrier)?$/.test(location.hash)) route(); }); }, 120000);
  window.addEventListener("online", () => { kvFlush(); });
  // Bouton retour flottant : quand on remonte dans une page longue, un petit bouton translucide apparaît en haut à gauche.
  const fback = document.createElement("button"); fback.className = "floatback"; fback.type = "button"; fback.setAttribute("aria-label", "Retour"); fback.innerHTML = I.back; document.body.appendChild(fback);
  let fbY = scrollY, fbT = null;
  const fbTarget = () => { const a = app.querySelector('a.iconbtn[href^="#"][aria-label^="Retour"], a.iconbtn[href^="#"][aria-label="Fermer"], a.iconbtn[href^="#"][aria-label^="Retour au"], button.iconbtn[aria-label^="Retour"]'); return a; };
  const fbHide = () => { fback.classList.remove("on"); document.documentElement.classList.remove("fbon"); };
  addEventListener("scroll", () => {
    const y = scrollY, up = y < fbY - 4, down = y > fbY + 4; if (up || down) fbY = y;
    if (y < 240 || down || !fbTarget()) fbHide(); else if (up) { fback.classList.add("on"); document.documentElement.classList.add("fbon"); clearTimeout(fbT); fbT = setTimeout(fbHide, 3500); }
  }, { passive: true });
  fback.onclick = () => { const a = fbTarget(); fbHide(); if (a) a.click(); };
  addEventListener("hashchange", fbHide);
  // Temps d'écran (tableau de bord /admin) : secondes passées appli ouverte et visible, envoyées par paquets d'une minute.
  const usage = { acc: 0, last: Date.now() };
  const usagePlace = () => { const ua = navigator.userAgent || ""; const dev = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "Téléphone Android" : "Tablette Android") : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "PC Windows" : /Linux/.test(ua) ? "PC Linux" : "Appareil"; const br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Navigateur"; let tz = ""; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { /* rien */ } return [dev, br + (isStandalone() ? " (appli)" : ""), tz].filter(Boolean).join(" · "); };
  // Ne compte que si quelqu'un utilise vraiment l'appli (toucher, clic, clavier, défilement dans les 5 dernières minutes) :
  // une fenêtre laissée ouverte sur un PC qui se réveille la nuit (mises à jour Windows) ne compte plus, et ne change
  // plus la « dernière connexion » (vu le 3 déc. : 15 s à 4 h du matin sans que l'élève soit là).
  let usageInput = Date.now();
  ["pointerdown", "keydown", "touchstart", "wheel", "scroll"].forEach(ev => addEventListener(ev, () => { usageInput = Date.now(); }, { passive: true, capture: true }));
  function usageTick() { const now = Date.now(); if (document.visibilityState === "visible" && state.user && now - usageInput < 300000) usage.acc += Math.min(60, Math.max(0, (now - usage.last) / 1000)); usage.last = now; }
  function usageFlush() { usageTick(); const s = Math.round(usage.acc); if (!state.user || s < 5 || state.offline) return; usage.acc -= s; Promise.resolve(sb.rpc("track_usage", { p_day: localDay(), p_seconds: Math.min(120, s), p_place: usagePlace() })).catch(() => { usage.acc += s; }); }
  setInterval(usageTick, 15000); setInterval(usageFlush, 60000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") usageFlush(); else usage.last = Date.now(); });
  window.__mergeUsage = usageFlush;
  window.__mergeSync = { pull: kvPull, flush: kvFlush, set: (k, v) => safeSet(k, v), synced: k => SYNC.test(k) };
  function applyLook(p) {
    const r = document.documentElement;
    // V2 (5 déc.) : sombre par défaut. L'ancien choix « Comme mon téléphone » (system) devient sombre aussi.
    let theme = (p && p.theme) || safeGet("merge.theme") || "dark"; if (theme !== "light") theme = "dark";
    r.dataset.theme = theme;
    r.dataset.size = (p && p.text_size) || "normal";
    safeSet("merge.theme", theme);
  }
  // Barre du haut de l'appli installée (2 déc.) : avant, violet vif (theme-color #4b39c8), trop voyant à côté des autres
  // applis. Maintenant de la couleur du fond de l'appli (sombre, clair ou thème de la boutique), mise à jour à chaque changement.
  function syncBar() {
    try {
      const c = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#14151c";
      document.querySelectorAll('meta[name="theme-color"]').forEach(m => { if (m.content !== c) m.content = c; });
    } catch (e) { /* rien */ }
  }
  try {
    new MutationObserver(syncBar).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style", "class", "data-size"] });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncBar);
  } catch (e) { /* vieux navigateur */ }
  setTimeout(syncBar, 0);
  function localDay(d) { d = d || new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function daysUntil(d) { if (!d) return null; const a = new Date(d + "T00:00:00"), b = new Date(); b.setHours(0, 0, 0, 0); return Math.round((a - b) / 86400000); }
  function colorFor(name, i) { return COULEUR_PAR_NOM[name.trim().toLowerCase()] || COULEURS[i % COULEURS.length]; }
  function fail(error, quoi) { console.error(quoi, error); toast(quoi + " : " + (error && error.message ? error.message : "erreur inconnue")); }
  function plural(n, un, des) { return n + " " + (n > 1 ? des : un); }
  // Formules : $…$ et $$…$$ (ou \(…\) et \[…\]) sont affichées comme en cours avec KaTeX (fractions posées, indices, symboles).
  const TEXSYM = { times: "×", cdot: "·", div: "÷", Omega: "Ω", omega: "ω", pi: "π", alpha: "α", beta: "β", lambda: "λ", mu: "µ", Delta: "Δ", delta: "δ", theta: "θ", rho: "ρ", sigma: "σ", phi: "φ", leq: "≤", geq: "≥", le: "≤", ge: "≥", neq: "≠", approx: "≈", infty: "∞", to: "→", rightarrow: "→", Rightarrow: "⇒", leftrightarrow: "↔", pm: "±", degree: "°", circ: "°", sqrt: "√" };
  function mathify(text, bold) {
    const out = [], re = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g; let last = 0, m;
    const plain = t => esc(t.replace(/\\([A-Za-z]+)/g, (x, k) => TEXSYM[k] || x));
    while ((m = re.exec(text))) { out.push(plain(text.slice(last, m.index))); const tex = m[1] || m[2] || m[3] || m[4], disp = !!(m[1] || m[2]); out.push(`<span class="m${disp ? " md" : ""}" data-tex="${esc(tex)}">${esc(tex)}</span>`); last = re.lastIndex; }
    out.push(plain(text.slice(last))); let h = out.join(""); if (bold) h = h.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
    // Texte avec formule : un seul élément, sinon un parent en « flex » mettrait chaque mot et chaque formule en colonne.
    return out.length > 1 ? `<span class="mxw">${h}</span>` : h;
  }
  const mx = t => mathify(String(t == null ? "" : t), false);
  // Version texte d'une formule, pour les endroits où KaTeX ne peut pas s'afficher (bulles SVG, voix, titres).
  const texPlain = t => String(t == null ? "" : t).replace(/\$+/g, "").replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)").replace(/\\(?:text|mathrm|mathbf)\{([^{}]*)\}/g, "$1").replace(/\\([A-Za-z]+)/g, (x, k) => TEXSYM[k] || "").replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
  let katexP = null;
  function loadKatex() {
    if (window.katex) return Promise.resolve(); if (katexP) return katexP;
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "vendor/katex/katex.min.css"; document.head.appendChild(css);
    katexP = new Promise((ok, ko) => { const sc = document.createElement("script"); sc.src = "vendor/katex/katex.min.js"; sc.onload = ok; sc.onerror = () => { katexP = null; ko(); }; document.head.appendChild(sc); });
    return katexP;
  }
  function renderMath(root) {
    const els = (root || document).querySelectorAll("span.m:not([data-ok])"); if (!els.length) return;
    loadKatex().then(() => els.forEach(el => { if (el.dataset.ok) return; try { window.katex.render(el.dataset.tex, el, { displayMode: el.classList.contains("md"), throwOnError: false, strict: false, output: "html" }); } catch (e) { /* formule laissée en texte */ } el.dataset.ok = "1"; })).catch(() => {});
  }
  new MutationObserver(() => { renderMath(document.body); if (typeof fillPics === "function" && state.user) fillPics(document.body); }).observe(document.body, { childList: true, subtree: true });
  function md(text) {
    const out = []; let list = false;
    const inline = s => mathify(s, true);
    String(text || "").split(/\r?\n/).forEach(l => {
      const t = l.trim();
      if (/^[-*•]\s+/.test(t)) { if (!list) { out.push("<ul>"); list = true; } out.push("<li>" + inline(t.replace(/^[-*•]\s+/, "")) + "</li>"); return; }
      if (list) { out.push("</ul>"); list = false; }
      if (/^#{1,4}\s+/.test(t)) out.push("<h3>" + inline(t.replace(/^#{1,4}\s+/, "")) + "</h3>");
      else if (t) out.push("<p>" + inline(t) + "</p>");
    });
    if (list) out.push("</ul>");
    return out.join("");
  }

  // Markdown « riche » pour le Prof (2 déc.), comme dans les applis de chat : titres sur 2 niveaux, listes à puces et numérotées,
  // encadrés (> …), séparateurs (---), formules seules sur leur ligne ($$…$$) et tableaux (| a | b |). Les lignes vides
  // séparent les blocs : le texte respire au lieu de faire un gros bloc.
  function mdRich(text) {
    const out = [], inline = s => mathify(s, true), lines = String(text || "").split(/\r?\n/);
    let list = null, quote = [];
    const close = () => { if (list) { out.push(`</${list}>`); list = null; } if (quote.length) { out.push(`<div class="mdnote">${quote.map(q => `<p>${inline(q)}</p>`).join("")}</div>`); quote = []; } };
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      // Blocs ``` : formule interactive, schéma SVG dessiné par le prof, ou code. Bloc pas encore fermé (réponse en cours) : en attente.
      const fm = t.match(/^```\s*([a-z]*)/i);
      if (fm) {
        close(); const kind = fm[1].toLowerCase(), buf = []; let j = i + 1;
        while (j < lines.length && !/^```/.test(lines[j].trim())) { buf.push(lines[j]); j++; }
        const closed = j < lines.length; i = j;
        if (!closed) { out.push(`<div class="mdwait small muted">${kind === "svg" ? "Je dessine le schéma…" : kind === "formule" ? "J'écris la formule…" : "…"}</div>`); continue; }
        out.push(kind === "formule" ? formulaHtml(buf.join("\n")) : kind === "svg" ? svgHtml(buf.join("\n")) : `<pre class="mdcode"><code>${esc(buf.join("\n"))}</code></pre>`);
        continue;
      }
      if (/^>\s?/.test(t)) { if (list) { out.push(`</${list}>`); list = null; } quote.push(t.replace(/^>\s?/, "")); continue; }
      if (quote.length && t) { close(); }
      if (/^\|.*\|$/.test(t) && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1].trim())) {
        close(); const row = r => r.trim().replace(/^\||\|$/g, "").split("|").map(x => x.trim());
        const head = row(t); i += 2; const body = [];
        while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) { body.push(row(lines[i])); i++; } i--;
        out.push(`<div class="mdtable"><table><thead><tr>${head.map(h => `<th>${inline(h)}</th>`).join("")}</tr></thead><tbody>${body.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
        continue;
      }
      let m;
      if ((m = t.match(/^[-*•]\s+(.*)/))) { if (list !== "ul") { close(); out.push("<ul>"); list = "ul"; } out.push("<li>" + inline(m[1]) + "</li>"); continue; }
      if ((m = t.match(/^(\d{1,2})[.)]\s+(.*)/))) { if (list !== "ol") { close(); out.push(`<ol start="${m[1]}">`); list = "ol"; } out.push("<li>" + inline(m[2]) + "</li>"); continue; }
      if (!t) { close(); continue; }
      close();
      if (/^-{3,}$|^\*{3,}$/.test(t)) out.push("<hr>");
      else if ((m = t.match(/^(#{1,2})\s+(.*)/))) out.push("<h2>" + inline(m[2]) + "</h2>");
      else if ((m = t.match(/^#{3,6}\s+(.*)/))) out.push("<h3>" + inline(m[1]) + "</h3>");
      else if (/^\$\$[\s\S]*\$\$$/.test(t)) out.push(`<div class="mdmath">${inline(t)}</div>`);
      else out.push("<p>" + inline(t) + "</p>");
    }
    close();
    return out.join("");
  }
  // ---------- formule interactive (bloc ```formule) ----------
  // {"titre","tex","res":{k,s,n,u},"vars":[{k,s,n,u,v}],"calc":"expression"} : on touche chaque lettre pour voir ce qu'elle
  // veut dire, et on calcule avec ses propres valeurs (petit calculateur sûr : nombres, + - * / ^, parenthèses, fonctions usuelles).
  function formulaHtml(src) {
    let f; try { f = JSON.parse(String(src).trim()); } catch (e) { try { f = JSON.parse(String(src).trim().replace(/\\(?!["\\/bfnrtu])/g, "\\\\")); } catch (e2) { return `<div class="mdmath">${mathify("$$" + String(src).replace(/[{}]/g, " ") + "$$", true)}</div>`; } }
    const vars = (Array.isArray(f.vars) ? f.vars : []).filter(v => v && /^[A-Za-z_][A-Za-z0-9_]{0,20}$/.test(String(v.k || ""))).slice(0, 8), res = f.res && /^[A-Za-z_][A-Za-z0-9_]{0,20}$/.test(String(f.res.k || "")) ? f.res : null;
    const sym = v => mathify("$" + String(v.s || v.k) + "$", true), all = (res ? [res] : []).concat(vars);
    const calc = String(f.calc || "").slice(0, 300), canCalc = !!(calc && res && vars.length && evalExpr(calc, Object.fromEntries(vars.map(v => [v.k, +v.v || 1]))) != null);
    const id = "fx" + Math.random().toString(36).slice(2, 8);
    return `<div class="fwidget" id="${id}" data-calc="${esc(calc)}" data-res="${esc(res ? res.k : "")}">${f.titre ? `<b class="fwt">${esc(String(f.titre).slice(0, 80))}</b>` : ""}
      <div class="fwf">${mathify("$$" + String(f.tex || "") + "$$", true)}</div>
      <div class="fwvars">${all.map(v => `<button type="button" class="fwv" data-fv="${esc(v.k)}"><span class="fws">${sym(v)}</span></button>`).join("")}</div>
      <div class="fwinfo small muted">Touche une lettre pour savoir ce qu'elle veut dire.</div>
      <div class="fwdefs" hidden>${all.map(v => `<div data-fdef="${esc(v.k)}" hidden><span class="fws">${sym(v)}</span> : ${esc(String(v.n || ""))}${v.u ? ` <span class="muted">(en ${esc(String(v.u))})</span>` : ""}</div>`).join("")}</div>
      ${canCalc ? `<details class="fwcalc"><summary>Calculer avec mes valeurs</summary><div class="fwin">${vars.map(v => `<label><span class="fws">${sym(v)}</span><input type="number" step="any" inputmode="decimal" data-fin="${esc(v.k)}" value="${esc(String(v.v ?? ""))}"><span class="small muted">${esc(String(v.u || ""))}</span></label>`).join("")}</div><div class="fwout"><span class="fws">${sym(res)}</span> = <b data-fout></b> <span class="small muted">${esc(String(res.u || ""))}</span></div></details>` : ""}</div>`;
  }
  function evalExpr(src, vars) {
    const s = String(src), F = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, ln: Math.log, log: Math.log10, exp: Math.exp, abs: Math.abs };
    let i = 0; const ws = () => { while (s[i] === " ") i++; };
    const num = () => { ws(); const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i)); if (m) { i += m[0].length; return +m[0]; } const w = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i)); if (w) { i += w[0].length; const n = w[0]; ws(); if (s[i] === "(") { i++; const a = add(); ws(); if (s[i] !== ")") throw 0; i++; if (!F[n]) throw 0; return F[n](a); } if (n === "pi") return Math.PI; if (n in vars) return +vars[n]; throw 0; } if (s[i] === "(") { i++; const a = add(); ws(); if (s[i] !== ")") throw 0; i++; return a; } if (s[i] === "-") { i++; return -pow(); } throw 0; };
    const pow = () => { const b = num(); ws(); if (s[i] === "^") { i++; return Math.pow(b, pow()); } return b; };
    const mul = () => { let a = pow(); for (;;) { ws(); if (s[i] === "*") { i++; a *= pow(); } else if (s[i] === "/") { i++; a /= pow(); } else return a; } };
    const add = () => { let a = mul(); for (;;) { ws(); if (s[i] === "+") { i++; a += mul(); } else if (s[i] === "-") { i++; a -= mul(); } else return a; } };
    try { const r = add(); ws(); return i === s.length && isFinite(r) ? r : null; } catch (e) { return null; }
  }
  const fmtNum = x => { if (x == null || !isFinite(x)) return "—"; const a = Math.abs(x); return a !== 0 && (a < 1e-3 || a >= 1e5) ? x.toExponential(3).replace("e", " × 10^").replace(/\^\+?/, "^") : String(+x.toPrecision(4)).replace(".", ","); };
  // ---------- schéma SVG dessiné par le prof (bloc ```svg), nettoyé : seulement des formes et du texte ----------
  function svgHtml(src) {
    try {
      const doc = new DOMParser().parseFromString(String(src).slice(0, 8000), "image/svg+xml"), root = doc.documentElement;
      if (!root || root.nodeName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) return "";
      const OK_T = /^(svg|g|line|rect|circle|ellipse|path|polyline|polygon|text|tspan|defs|marker|title|lineargradient|stop)$/i;
      const OK_A = /^(viewbox|xmlns|x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|width|height|d|points|fill|stroke|stroke-width|stroke-dasharray|stroke-linecap|stroke-linejoin|opacity|fill-opacity|stroke-opacity|font-size|font-weight|font-style|text-anchor|dominant-baseline|transform|id|marker-end|marker-start|markerwidth|markerheight|refx|refy|orient|offset|stop-color|gradientunits|x1|x2)$/i;
      const walk = el => { [...el.children].forEach(c => { if (!OK_T.test(c.nodeName)) { c.remove(); return; } [...c.attributes].forEach(a => { if (!OK_A.test(a.name) || /url\((?!#)/i.test(a.value) || /javascript:/i.test(a.value)) c.removeAttribute(a.name); }); walk(c); }); };
      [...root.attributes].forEach(a => { if (!OK_A.test(a.name)) root.removeAttribute(a.name); });
      walk(root); root.removeAttribute("width"); root.removeAttribute("height"); root.setAttribute("role", "img");
      return `<figure class="psvg">${new XMLSerializer().serializeToString(root)}</figure>`;
    } catch (e) { return ""; }
  }
  // Interactions des formules (un seul branchement par écran) : définition d'une lettre, calcul en direct.
  function wireInteractive(root) {
    root.querySelectorAll(".fwidget").forEach(w => {
      if (w.dataset.wired) return; w.dataset.wired = "1";
      w.querySelectorAll("[data-fv]").forEach(b => b.onclick = () => {
        const on = !b.classList.contains("on"); w.querySelectorAll("[data-fv]").forEach(x => x.classList.remove("on")); const defs = w.querySelector(".fwdefs");
        defs.querySelectorAll("[data-fdef]").forEach(d => d.hidden = !(on && d.dataset.fdef === b.dataset.fv)); defs.hidden = !on; w.querySelector(".fwinfo").hidden = on; if (on) b.classList.add("on");
      });
      const out = w.querySelector("[data-fout]"); if (!out) return;
      const upd = () => { const v = {}; w.querySelectorAll("[data-fin]").forEach(x => v[x.dataset.fin] = parseFloat(String(x.value).replace(",", "."))); const r = Object.values(v).every(isFinite) ? evalExpr(w.dataset.calc, v) : null; out.textContent = fmtNum(r); };
      w.querySelectorAll("[data-fin]").forEach(x => x.oninput = upd); upd();
    });
  }
  // L'IA double parfois les barres obliques (« \\n » au lieu d'un vrai retour à la ligne) : on remet de vrais retours,
  // sans toucher aux commandes LaTeX qui commencent par n (\nu, \neq, \nabla, \neg, \not, \newline).
  const fixNl = t => String(t || "").replace(/\\n(?!(?:u|eq|abla|eg|ot|otin|ewline)(?![a-zA-Z]))/g, "\n").replace(/\\t(?![a-zA-Z])/g, " ");

  // ---------- FSRS ----------
  function toFsrs(row) {
    if (!row.last_review) return F.createEmptyCard(new Date());
    return { due: new Date(row.due_at), stability: row.stability || 0, difficulty: row.difficulty || 0, elapsed_days: row.elapsed_days || 0, scheduled_days: row.scheduled_days || 0, reps: row.reps || 0, lapses: row.lapses || 0, learning_steps: 0, state: row.state || 0, last_review: new Date(row.last_review) };
  }
  // Maîtrise = part des cartes réussies : « Juste » la fait entrer dans la jauge, « Faux » l'en retire jusqu'à la prochaine réussite.
  // Sans la colonne cards.mastered (base pas encore migrée), on retombe sur l'état FSRS « en révision ».
  const isMastered = c => c.mastered != null ? !!c.mastered : c.state === 2;
  function mastery(cards) { if (!cards.length) return 0; return Math.floor(cards.filter(isMastered).length / cards.length * 100); }
  function cardsOf(chapterId) { return state.cards.filter(c => c.chapter_id === chapterId); }
  // Cartes à revoir = celles que la répétition espacée (FSRS) ramène aujourd'hui, PLUS, avant un contrôle proche, toutes les cartes
  // des chapitres du contrôle pas encore vues aujourd'hui (réglage « Avant un contrôle » : 7 jours par défaut, 0 = jamais).
  // Une de ces cartes « en plus » réussie ne touche pas à son calendrier FSRS (elle est juste notée vue aujourd'hui) ;
  // ratée, elle repasse par FSRS comme n'importe quelle carte oubliée.
  const boostDays = () => { const n = +jget("merge.boostj", 7); return [0, 3, 7, 14].includes(n) ? n : 7; };
  // Chapitres concernés → date du contrôle le plus proche qui les contient.
  function boostChapters() {
    const n = boostDays(); if (!n || !state.chapters) return null; const ids = new Map();
    upCtrls().forEach(({ c, s }) => { if (daysUntil(c.d) > n) return; (c.ch && c.ch.length ? c.ch : state.chapters.filter(x => x.subject_id === s.id).map(x => x.id)).forEach(i => { if (!ids.has(i) || c.d < ids.get(i)) ids.set(i, c.d); }); });
    return ids.size ? ids : null;
  }
  // Prochain passage de chaque carte en révision de contrôle (merge.boostnext, synchronisé) : « Trop facile » → après le contrôle,
  // « Juste » → dans 2 jours, « Juste, mais à revoir » → demain, « Faux » → aujourd'hui même.
  const boostNext = () => { const v = jget("merge.boostnext", null); return v && typeof v === "object" ? v : {}; };
  function setBoostNext(id, rating, prev) {
    const b = boostChapters(), row = state.cards.find(c => c.id === id); if (!b || !row || !b.has(row.chapter_id)) return;
    const m = boostNext(), t = new Date(localDay() + "T12:00:00"), plus = n => localDay(new Date(t.getTime() + n * 86400000));
    if (prev !== undefined) { if (prev === null) delete m[id]; else m[id] = prev; }
    else m[id] = rating === F.Rating.Easy ? plus(daysUntil(b.get(row.chapter_id)) + 1) : rating === F.Rating.Good ? plus(2) : rating === F.Rating.Hard ? plus(1) : localDay();
    const old = localDay(new Date(Date.now() - 30 * 86400000)); Object.keys(m).forEach(k => { if (m[k] < old) delete m[k]; });
    jset("merge.boostnext", m);
  }
  const fsrsDue = c => new Date(c.due_at).getTime() <= Date.now();
  // keep = true : on garde aussi les chapitres « au repos » (révision lancée exprès depuis le chapitre ou la matière).
  function dueCards(list, keep) { const b = boostChapters(), m = b ? boostNext() : null, today = localDay(), r = keep ? null : restedChapters(); return list.filter(c => (!r || !r.has(c.chapter_id)) && (fsrsDue(c) || (b && b.has(c.chapter_id) && (!m[c.id] || m[c.id] <= today)))); }
  // Chapitres « au repos » (22 nov.) : leur contrôle est passé, ils ne reviennent plus dans la révision du jour.
  // Automatique : chapitre coché dans un contrôle dont la date est passée, et dans aucun contrôle à venir (ni contrôle à venir
  // de toute la matière). À la main : merge.chrest = { idChapitre: "off" (retiré) | "on" (remis) }, qui l'emporte toujours.
  function restedChapters() {
    const today = localDay(), man = (() => { try { return JSON.parse(localStorage.getItem("merge.chrest") || "{}") || {}; } catch (_) { return {}; } })(), out = new Set();
    let l = []; try { l = typeof ctrls === "function" ? ctrls() : []; } catch (_) { l = []; }
    const future = l.filter(c => c.d >= today), subjOf = id => (state.chapters.find(c => c.id === id) || {}).subject_id;
    for (const c of l) if (c.d < today && Array.isArray(c.ch)) for (const id of c.ch) if (!future.some(f => (Array.isArray(f.ch) ? f.ch.includes(id) : f.s === subjOf(id)))) out.add(id);
    for (const [id, v] of Object.entries(man)) { if (v === "off") out.add(id); else if (v === "on") out.delete(id); }
    return out;
  }
  function restWhy(id) { const v = (() => { try { return (JSON.parse(localStorage.getItem("merge.chrest") || "{}") || {})[id]; } catch (_) { return null; } })(); return v === "off" ? "main" : restedChapters().has(id) ? "auto" : null; }
  function setRest(id, v) { let m = {}; try { m = JSON.parse(localStorage.getItem("merge.chrest") || "{}") || {}; } catch (_) {} m[id] = v; try { localStorage.setItem("merge.chrest", JSON.stringify(m)); } catch (_) {} }
  const VACANCES_ZONES = {
    A: [["Toussaint", "2026-10-17", "2026-11-01"], ["Noël", "2026-12-19", "2027-01-03"], ["Hiver", "2027-02-13", "2027-02-28"], ["Printemps", "2027-04-10", "2027-04-25"], ["Été", "2027-07-03", "2027-08-31"]],
    B: [["Toussaint", "2026-10-17", "2026-11-01"], ["Noël", "2026-12-19", "2027-01-03"], ["Hiver", "2027-02-20", "2027-03-07"], ["Printemps", "2027-04-17", "2027-05-02"], ["Été", "2027-07-03", "2027-08-31"]],
    C: [["Toussaint", "2026-10-17", "2026-11-01"], ["Noël", "2026-12-19", "2027-01-03"], ["Hiver", "2027-02-06", "2027-02-21"], ["Printemps", "2027-04-03", "2027-04-18"], ["Été", "2027-07-03", "2027-08-31"]],
  };
  // Série de jours révisés. Gel de série : un jour raté par semaine (du lundi au dimanche) ne casse pas la série.
  function streakInfo() {
    const days = new Set(state.sessions.filter(s => s.cards_reviewed > 0).map(s => s.day)); let n = 0, frozen = 0; const d = new Date(), used = new Set();
    const week = x => { const m = new Date(x); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return localDay(m); }, thisWeek = week(d);
    if (!days.has(localDay(d))) d.setDate(d.getDate() - 1);
    for (;;) {
      if (days.has(localDay(d))) { n++; d.setDate(d.getDate() - 1); continue; }
      const before = new Date(d); before.setDate(before.getDate() - 1); const w = week(d);
      if (n > 0 && !used.has(w) && days.has(localDay(before))) { used.add(w); if (w === thisWeek) frozen++; d.setDate(d.getDate() - 1); continue; }
      break;
    }
    return { n, frozen, left: used.has(thisWeek) ? 0 : 1 };
  }
  function streak() { return streakInfo().n; }

