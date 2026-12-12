(function () {
  "use strict";

  const DATA = window.RIFTBOUND_DATA;
  const $ = (id) => document.getElementById(id);

  if (!DATA || !Array.isArray(DATA.cards) || !DATA.cards.length) {
    document.querySelector("main").innerHTML =
      '<div class="fatal"><h2>No card data found</h2><p>The file <code>data/cards.js</code> is missing or empty. ' +
      "Run <code>node scripts/fetch-cards.mjs</code> in this folder to download the cards from the official Riftbound card gallery, then reload.</p></div>";
    return;
  }

  // ---------- constants ----------
  const SET_ORDER = ["OGN", "OGS", "SFD", "UNL", "VEN", "RAD"];
  const DOMAINS = ["Fury", "Calm", "Mind", "Body", "Chaos", "Order", "Colorless"];
  const TYPES = ["Unit", "Champion", "Spell", "Gear", "Legend", "Battlefield", "Token"];
  const RARITIES = ["Common", "Uncommon", "Rare", "Epic"];
  const STORE_KEY = "riftbound-flashcards-v1";

  // ---------- helpers ----------
  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const domainColor = (d) => `var(--${String(d).toLowerCase()})`;
  const hasText = (t) => !!t && !/\[NO TEXT\]/i.test(t) && t.replace(/<[^>]+>/g, "").trim() !== "";
  const plain = (html) => (html || "").replace(/<[^>]+>/g, " ").replace(/:rb_[a-z0-9_]+:/g, " ").replace(/&[a-z]+;/g, " ");

  // Card text comes as simple HTML. Keep only a few harmless tags, then draw the icons.
  function rules(html) {
    if (!hasText(html)) return "";
    let s = html
      .replace(/<(?!\/?(?:p|br|ul|li)\b)[^>]*>/gi, "")
      .replace(/<(\/?)(p|br|ul|li)\b[^>]*>/gi, "<$1$2>");
    s = s.replace(/:rb_energy_(\d+):/g, '<span class="ico energy" title="Energy">$1</span>');
    s = s.replace(/:rb_rune_rainbow:/g, '<span class="ico rainbow" title="Power of any domain">&nbsp;</span>');
    s = s.replace(/:rb_rune_([a-z]+):/g, (m, d) => `<span class="ico" style="--c:var(--${d})" title="${d} power">${d[0].toUpperCase()}</span>`);
    s = s.replace(/:rb_exhaust:/g, '<span class="ico" title="Exhaust">↷</span>');
    s = s.replace(/:rb_might:/g, '<span class="ico might" title="Might">⚔</span>');
    s = s.replace(/\[(&gt;&gt;|&gt;)\]/g, '<span class="kw">▸</span>');
    s = s.replace(/\[([A-Za-z][A-Za-z0-9 \-]*)\]/g, '<span class="kw">$1</span>');
    return s;
  }

  // ---------- build unique cards from printings ----------
  const groups = new Map();
  for (const p of DATA.cards) {
    if (p.superType === "Basic") continue; // basic runes have nothing to recall
    const key = [p.name, p.subtitle || "", p.type].join("|");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }

  const CHAMPION_NAMES = new Set(DATA.cards.filter((p) => p.superType === "Champion").map((p) => p.name));
  const rarityRank = (r) => { const i = RARITIES.indexOf(r); return i < 0 ? 99 : i; };
  const CARDS = [...groups.entries()].map(([key, prints]) => {
    // Main printing: the regular (non-showcase) one, from the earliest set.
    const sorted = prints.slice().sort((a, b) =>
      rarityRank(a.rarity) - rarityRank(b.rarity) || SET_ORDER.indexOf(a.set) - SET_ORDER.indexOf(b.set));
    const main = sorted[0];
    // Use the longest text so reminder text is included.
    const text = prints.map((p) => p.text).filter(hasText).sort((a, b) => b.length - a.length)[0] || null;
    const effect = prints.map((p) => p.effect).filter(hasText).sort((a, b) => b.length - a.length)[0] || null;
    const sets = SET_ORDER.filter((s) => prints.some((p) => p.set === s))
      .concat([...new Set(prints.map((p) => p.set))].filter((s) => !SET_ORDER.includes(s)));
    const setNames = {};
    prints.forEach((p) => (setNames[p.set] = p.setName));
    const tags = [...new Set(prints.flatMap((p) => p.tags || []))];
    const kind = main.type === "Legend" ? "Legend" : main.superType === "Champion" ? "Champion" : main.superType === "Token" ? "Token" : main.type;
    // Legends are shown by their champion (e.g. "Ezreal"), with the legend name underneath.
    let name = main.name, subtitle = main.subtitle;
    if (main.type === "Legend") {
      const champ = tags.find((t) => CHAMPION_NAMES.has(t)) || tags[tags.length - 1];
      if (champ && champ !== main.name) { name = champ; subtitle = main.name; }
    }
    return {
      key, name, subtitle, isLegend: main.type === "Legend", type: main.type, superType: main.superType, kind,
      rarity: main.rarity, domain: main.domain || [], energy: main.energy, power: main.power,
      might: main.might, mightBonus: main.mightBonus, tags, text, effect, sets, setNames,
      img: main.img ? main.img.replace(/^~/, DATA.imgPrefix || "") : null,
      orientation: main.orientation, codes: sorted.map((p) => p.code),
      search: (main.name + " " + (main.subtitle || "") + " " + tags.join(" ") + " " + plain(text) + " " + plain(effect)).toLowerCase(),
    };
  }).sort((a, b) => a.name.localeCompare(b.name) || (a.subtitle || "").localeCompare(b.subtitle || ""));

  const SET_NAMES = {};
  DATA.cards.forEach((p) => (SET_NAMES[p.set] = p.setName));
  const ALL_SETS = SET_ORDER.filter((s) => SET_NAMES[s]).concat(Object.keys(SET_NAMES).filter((s) => !SET_ORDER.includes(s)));

  // ---------- saved state ----------
  // store.srs[cardKey] = { e: ease, i: interval in days, r: successful reviews in a row, d: due day, u: last updated (ms) }
  let store = { srs: {}, filters: {}, opts: {}, newDay: { day: 0, count: 0 } };
  try { store = Object.assign(store, JSON.parse(localStorage.getItem(STORE_KEY) || "{}")); } catch (e) { /* ignore */ }
  const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) { /* ignore */ } };

  // Day number in local time, so "due today" changes at local midnight.
  const today = () => { const d = new Date(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000); };

  // Cards marked "Got it" in the first version start as reviewed once, due tomorrow.
  if (store.known) {
    for (const k of Object.keys(store.known)) if (!store.srs[k]) store.srs[k] = { e: 2.5, i: 1, r: 1, d: today() + 1, u: Date.now() };
    delete store.known; save();
  }

  // ---------- spaced repetition (SM-2) ----------
  // Buttons map to SM-2 quality scores: Again = 2 (fail), Hard = 3, Good = 4, Easy = 5.
  const QUALITY = { 1: 2, 2: 3, 3: 4, 4: 5 };
  function schedule(prev, grade) {
    const q = QUALITY[grade];
    let e = prev ? prev.e : 2.5, r = prev ? prev.r : 0, i = prev ? prev.i : 0;
    e = Math.max(1.3, e + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
    if (q < 3) { r = 0; i = 0; }               // failed: repeat today, start over
    else {
      r += 1;
      // Standard SM-2 steps: 1 day, 6 days, then the last gap times the ease.
      // One addition: "Easy" on a first review jumps to 4 days, so cards you already know don't return tomorrow.
      i = r === 1 ? (q === 5 ? 4 : 1) : r === 2 ? Math.max(6, i + 1) : Math.max(i + 1, Math.round(i * e));
    }
    return { e: Math.round(e * 100) / 100, i, r, d: today() + i, u: Date.now() };
  }
  const fmtDays = (n) => n <= 0 ? "today" : n === 1 ? "1 day" : n < 60 ? n + " days" : n < 730 ? Math.round(n / 30) + " months" : (n / 365).toFixed(1) + " years";
  const newToday = () => (store.newDay && store.newDay.day === today() ? store.newDay.count : 0);
  const isDue = (c, t) => !!store.srs[c.key] && store.srs[c.key].d <= t;

  const filters = {
    set: new Set(store.filters.set || []),
    domain: new Set(store.filters.domain || []),
    kind: new Set(store.filters.kind || []),
    rarity: new Set(store.filters.rarity || []),
    q: "",
  };
  const saveFilters = () => {
    store.filters = { set: [...filters.set], domain: [...filters.domain], kind: [...filters.kind], rarity: [...filters.rarity] };
    save();
  };

  // ---------- filters UI ----------
  const GROUPS = [
    { id: "set", label: "Set", values: ALL_SETS, text: (v) => SET_NAMES[v] || v },
    { id: "domain", label: "Domain", values: DOMAINS, text: (v) => v, dot: true },
    { id: "kind", label: "Type", values: TYPES, text: (v) => v },
    { id: "rarity", label: "Rarity", values: RARITIES, text: (v) => v },
  ];

  function renderFilters() {
    $("filterGroups").innerHTML = GROUPS.map((g) =>
      `<div class="group"><div class="group-label">${g.label}</div><div class="chips">` +
      g.values.map((v) =>
        `<button class="chip${filters[g.id].has(v) ? " on" : ""}" data-group="${g.id}" data-value="${esc(v)}">` +
        (g.dot ? `<span class="dot" style="--c:${domainColor(v)}"></span>` : "") + esc(g.text(v)) + "</button>").join("") +
      "</div></div>").join("");
  }

  $("filterGroups").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    const set = filters[chip.dataset.group];
    const v = chip.dataset.value;
    set.has(v) ? set.delete(v) : set.add(v);
    chip.classList.toggle("on");
    saveFilters();
    startSession();
  });
  $("search").addEventListener("input", (e) => { filters.q = e.target.value.trim().toLowerCase(); startSession(); });
  $("resetFilters").addEventListener("click", () => {
    ["set", "domain", "kind", "rarity"].forEach((k) => filters[k].clear());
    filters.q = ""; $("search").value = "";
    saveFilters(); renderFilters(); startSession();
  });

  function matches(c) {
    if (filters.set.size && !c.sets.some((s) => filters.set.has(s))) return false;
    if (filters.domain.size && !c.domain.some((d) => filters.domain.has(d))) return false;
    if (filters.kind.size && !filters.kind.has(c.kind)) return false;
    if (filters.rarity.size && !filters.rarity.has(c.rarity)) return false;
    if (filters.q && !c.search.includes(filters.q)) return false;
    return true;
  }

  // ---------- quiz modes ----------
  // Each mode hides one thing on the card and asks for it as multiple choice.
  // The wrong answers come from other cards, so they look like real answers.
  const powerOf = (c) => (c.energy == null ? null : c.power == null ? "0" : String(c.power)); // no power cost printed = 0
  const textOf = (c) => rules(c.text) + (c.effect ? `<div class="label">While equipped</div>${rules(c.effect)}` : "");
  const QUIZ = {
    off: null,
    power: { label: "Power", stat: "power", has: (c) => powerOf(c) != null, value: powerOf,
      prompt: "What is this card's Power cost?" },
    might: { label: "Might", stat: "might", has: (c) => c.type === "Unit" && c.might != null, value: (c) => String(c.might),
      prompt: "What is this unit's Might?" },
    text: { label: "Text", stat: "text", has: (c) => !!(c.text || c.effect), value: (c) => plain(textOf(c)).replace(/\s+/g, " ").trim(),
      prompt: "Which text belongs to this card?" },
  };
  const NUM_CHOICES = 4;

  // Numbers: values printed on similar cards (same type, cost within 1) first, then the nearest other values.
  function numberChoices(c, q) {
    const right = q.value(c);
    const all = CARDS.filter(q.has);
    const similar = all.filter((x) => x.kind === c.kind && Math.abs(Number(x.energy) - Number(c.energy)) <= 1);
    const wrong = shuffle([...new Set(similar.map(q.value))].filter((v) => v !== right)).slice(0, NUM_CHOICES - 1);
    const nearest = shuffle([...new Set(all.map(q.value))])
      .filter((v) => v !== right && !wrong.includes(v))
      .sort((a, b) => Math.abs(a - right) - Math.abs(b - right));
    while (wrong.length < NUM_CHOICES - 1 && nearest.length) wrong.push(nearest.shift());
    return [right, ...wrong].sort((a, b) => a - b).map((v) => ({ value: v, html: esc(v) }));
  }

  // Text: other cards of the same type, sharing a domain if possible, so the wording fits.
  function textChoices(c, q) {
    const right = q.value(c);
    const others = shuffle(CARDS.filter((x) => x !== c && q.has(x)));
    const tiers = [
      others.filter((x) => x.kind === c.kind && x.domain.some((d) => c.domain.includes(d))),
      others.filter((x) => x.kind === c.kind),
      others,
    ];
    const picked = [], seen = new Set([right]);
    for (const tier of tiers) for (const x of tier) {
      if (picked.length >= NUM_CHOICES - 1) break;
      const v = q.value(x);
      if (!seen.has(v)) { seen.add(v); picked.push(x); }
    }
    return shuffle([c, ...picked]).map((x) => ({ value: q.value(x), html: textOf(x) }));
  }

  let question = null; // { choices, right, picked }
  let score = { right: 0, asked: 0 };
  function makeQuestion() {
    const c = queue[0], q = QUIZ[opts.quiz];
    if (!c || !q) { question = null; return; }
    const choices = q.stat === "text" ? textChoices(c, q) : numberChoices(c, q);
    question = { choices, right: choices.findIndex((ch) => ch.value === q.value(c)), picked: null };
  }

  function pick(i) {
    if (!question || question.picked != null || !question.choices[i]) return;
    question.picked = i;
    score.asked++;
    if (i === question.right) score.right++;
    render();
  }

  function nextQuestion() {
    if (!question || question.picked == null) return;
    const c = queue.shift();
    if (question.picked !== question.right) {
      // Missed: ask again a few cards later.
      queue.splice(Math.min(queue.length, 4 + Math.floor(Math.random() * 4)), 0, c);
    } else {
      done++;
    }
    makeQuestion(); render();
  }

  $("choices").addEventListener("click", (e) => {
    const b = e.target.closest("[data-choice]");
    if (b) pick(Number(b.dataset.choice));
  });

  // ---------- study session ----------
  let queue = [], total = 0, done = 0, flipped = false, poolSize = 0;

  const opts = Object.assign({ quiz: "off", front: "name", image: true, mode: "daily", newPerDay: 20 }, store.opts);
  if (!QUIZ[opts.quiz]) opts.quiz = "off";
  $("quizMode").value = opts.quiz;
  $("frontMode").value = opts.front;
  $("showImage").checked = opts.image;
  $("studyMode").value = opts.mode;
  $("newPerDay").value = opts.newPerDay;
  const saveOpts = () => { store.opts = opts; save(); };
  $("quizMode").addEventListener("change", (e) => { opts.quiz = e.target.value; saveOpts(); startSession(); });
  $("frontMode").addEventListener("change", (e) => { opts.front = e.target.value; saveOpts(); startSession(); });
  $("showImage").addEventListener("change", (e) => { opts.image = e.target.checked; saveOpts(); render(); });
  $("studyMode").addEventListener("change", (e) => { opts.mode = e.target.value; saveOpts(); startSession(); });
  $("newPerDay").addEventListener("change", (e) => {
    opts.newPerDay = Math.max(0, Math.min(999, parseInt(e.target.value, 10) || 0));
    e.target.value = opts.newPerDay; saveOpts(); startSession();
  });
  $("restartDeck").addEventListener("click", startSession);

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  function startSession() {
    let pool = CARDS.filter(matches);
    const quiz = QUIZ[opts.quiz];
    if (quiz) {
      // Quizzes are free practice over every matching card and do not change the review schedule.
      pool = pool.filter(quiz.has);
      poolSize = pool.length;
      queue = shuffle(pool.slice());
      total = queue.length; done = 0; flipped = false;
      score = { right: 0, asked: 0 };
      makeQuestion(); render();
      return;
    }
    poolSize = pool.length;
    // Text-first cards need text to show.
    if (opts.front === "text") pool = pool.filter((c) => c.text || c.effect);
    if (opts.front === "art") pool = pool.filter((c) => c.img);
    if (opts.mode === "all") {
      queue = shuffle(pool.slice());
    } else {
      // Daily review: everything that is due, then today's allowance of new cards.
      const t = today();
      const due = shuffle(pool.filter((c) => isDue(c, t)));
      const fresh = shuffle(pool.filter((c) => !store.srs[c.key]));
      queue = due.concat(fresh.slice(0, Math.max(0, opts.newPerDay - newToday())));
    }
    total = queue.length; done = 0; flipped = false;
    render();
  }

  function statBox(label, value) {
    return value == null ? "" : `<div class="stat"><b>${esc(value)}</b><span>${label}</span></div>`;
  }

  function imgTag(c) {
    return `<img src="${esc(c.img)}" alt="${esc(c.name)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.style.display='none'">`;
  }

  function frontHtml(c) {
    if (opts.front === "text") {
      return `<div class="front"><div class="rules">${rules(c.text)}${c.effect ? `<div class="label">While equipped</div>${rules(c.effect)}` : ""}</div>` +
        `<div class="hint">Which card is this? Click or press Space to flip.</div></div>`;
    }
    if (opts.front === "art") {
      return `<div class="front">${imgTag(c)}<div class="hint">Click or press Space to flip.</div></div>`;
    }
    return `<div class="front">${c.isLegend ? '<div class="front-kind">Legend</div>' : ""}<div class="card-name">${esc(c.name)}</div>` +
      (c.subtitle ? `<div class="card-sub">${esc(c.subtitle)}</div>` : "") +
      `<div class="hint">Recall its cost, Might, type, domain and text. Click or press Space to flip.</div></div>`;
  }

  // hide: "power", "might" or "text" to keep that part secret (quiz question); reveal: highlight it after answering.
  function backHtml(c, hide, reveal) {
    const typeLine = [c.superType, c.type].filter(Boolean).join(" ");
    // The card image shows every value, so it stays hidden until the quiz question is answered.
    const showImg = opts.image && c.img && (hide ? false : reveal ? true : opts.front !== "art");
    const secret = '<b class="secret">?</b>';
    const box = (label, value, key) => {
      if (key && key === hide) return `<div class="stat asked">${secret}<span>${label}</span></div>`;
      if (key && key === reveal) return `<div class="stat asked">${value == null ? "" : `<b>${esc(value)}</b>`}<span>${label}</span></div>`;
      return statBox(label, value);
    };
    const textBlock = hide === "text"
      ? `<div class="rules hidden-text">${secret}<span>Card text hidden</span></div>`
      : `<div class="rules${reveal === "text" ? " asked" : ""}">${rules(c.text) || '<p style="color:var(--muted)">No ability text.</p>'}` +
        (c.effect ? `<div class="label">While equipped</div>${rules(c.effect)}` : "") + `</div>`;
    return `<div class="back"><div class="info">` +
      `<div class="card-name">${esc(c.name)}</div>` +
      (c.subtitle ? `<div class="card-sub">${esc(c.subtitle)}</div>` : "") +
      `<div class="meta">` +
      `<span class="pill">${esc(typeLine)}</span>` +
      c.domain.map((d) => `<span class="pill"><span class="dot" style="--c:${domainColor(d)}"></span>${esc(d)}</span>`).join("") +
      (c.rarity ? `<span class="pill">${esc(c.rarity)}</span>` : "") +
      c.tags.map((t) => `<span class="pill">${esc(t)}</span>`).join("") +
      `</div>` +
      `<div class="stats">${statBox("Energy", c.energy)}${box("Power", hide === "power" || reveal === "power" ? powerOf(c) : c.power, "power")}` +
      (c.mightBonus ? statBox("Might bonus", c.mightBonus) : box("Might", c.might, "might")) + `</div>` +
      textBlock +
      `<div class="printings">${c.sets.map((s) => esc(c.setNames[s] || s)).join(", ")} · ${esc(c.codes[0])}` +
      (c.codes.length > 1 ? ` and ${c.codes.length - 1} other printing${c.codes.length > 2 ? "s" : ""}` : "") + `</div>` +
      `</div>` +
      (showImg ? `<div class="art ${c.orientation === "landscape" ? "landscape" : ""}">${imgTag(c)}</div>` : "") +
      `</div>`;
  }

  function render() {
    const t = today();
    const dueAll = CARDS.filter((c) => isDue(c, t)).length;
    const started = Object.keys(store.srs).length;
    const newLeft = Math.max(0, opts.newPerDay - newToday());
    $("topstats").textContent = `${dueAll} due today · ${newLeft} new left today · ${started} of ${CARDS.length} started`;
    $("sessionFill").style.width = total ? (100 * done / total) + "%" : "0";
    $("newPerDayWrap").hidden = opts.mode !== "daily";
    const fc = $("flashcard");
    const c = queue[0];
    const gradeBtns = [1, 2, 3, 4].map((g) => $("btnGrade" + g));
    const quiz = QUIZ[opts.quiz];
    $("frontModeWrap").hidden = !!quiz;
    $("studyModeWrap").hidden = !!quiz;
    if (quiz) $("newPerDayWrap").hidden = true;
    fc.classList.toggle("quiz", !!quiz);
    $("btnFlip").innerHTML = quiz ? "Next card <kbd>Space</kbd>" : "Show answer <kbd>Space</kbd>";
    if (quiz) { renderQuiz(quiz, c, fc, gradeBtns); return; }
    $("choices").hidden = true;

    if (!c) {
      $("sessionLabel").textContent = `${poolSize} card${poolSize === 1 ? "" : "s"} match your filters`;
      let msg;
      if (!poolSize) {
        msg = `<h2>No cards match</h2><p>Try removing a filter.</p>`;
      } else if (opts.mode === "all") {
        msg = `<h2>Session complete</h2><p>You went through all ${total} cards. Press “Shuffle and restart” to go again.</p>`;
      } else {
        const pool = CARDS.filter(matches);
        const upcoming = pool.map((x) => store.srs[x.key]).filter((x) => x && x.d > t).map((x) => x.d);
        const unseen = pool.filter((x) => !store.srs[x.key]).length;
        const next = upcoming.length ? Math.min(...upcoming) : null;
        msg = `<h2>${total ? "Done for today" : "Nothing due right now"}</h2>` +
          (next != null ? `<p>Next review in this selection: in ${fmtDays(next - t)} (${upcoming.filter((d) => d === next).length} card${upcoming.filter((d) => d === next).length === 1 ? "" : "s"}).</p>` : "") +
          (unseen ? `<p>${unseen} card${unseen === 1 ? " here is" : "s here are"} still new. Raise “New cards per day” to learn more today, or switch to “All cards” to practise freely.</p>`
                  : `<p>Switch to “All cards” if you want to practise ahead of schedule.</p>`);
      }
      fc.innerHTML = `<div class="empty">${msg}</div>`;
      $("btnFlip").disabled = true;
      $("btnFlip").hidden = false;
      gradeBtns.forEach((b) => (b.hidden = true));
      return;
    }
    const st = store.srs[c.key];
    const status = !st ? "New card" : st.d <= t ? "Review" : `Not due for ${fmtDays(st.d - t)}`;
    $("sessionLabel").textContent = `Card ${Math.min(done + 1, total)} of ${total} · ${status} · ${poolSize} match your filters`;
    fc.innerHTML = flipped ? backHtml(c) : frontHtml(c);
    $("btnFlip").disabled = false;
    $("btnFlip").hidden = flipped;
    const counts = !st || st.d <= t; // rating a card early does not change its schedule, unless you miss it
    gradeBtns.forEach((b, idx) => {
      b.hidden = !flipped;
      const g = idx + 1;
      const hint = g === 1 ? "again soon" : counts ? fmtDays(schedule(st, g).i) : "no change";
      b.querySelector("small").textContent = hint;
    });
  }

  function renderQuiz(q, c, fc, gradeBtns) {
    gradeBtns.forEach((b) => (b.hidden = true));
    const pct = score.asked ? Math.round(100 * score.right / score.asked) : 0;
    const scoreText = `${score.right} of ${score.asked} right` + (score.asked ? ` (${pct}%)` : "");
    if (!c || !question) {
      $("sessionLabel").textContent = `${poolSize} card${poolSize === 1 ? "" : "s"} match your filters`;
      fc.innerHTML = `<div class="empty">` + (!poolSize
        ? `<h2>No cards to quiz</h2><p>No card matching your filters has a ${q.label === "Text" ? "card text" : q.label + " value"}. Try removing a filter.</p>`
        : `<h2>Quiz complete</h2><p>You went through all ${total} cards: ${scoreText} on the first try or later.</p><p>Press “Shuffle and restart” to go again.</p>`) + `</div>`;
      $("choices").hidden = true;
      $("btnFlip").hidden = false; $("btnFlip").disabled = true;
      return;
    }
    const answered = question.picked != null;
    $("sessionLabel").textContent = `Card ${Math.min(done + 1, total)} of ${total} · ${scoreText} · ${poolSize} match your filters`;
    const result = !answered ? "" : question.picked === question.right
      ? `<div class="verdict right">Correct</div>` : `<div class="verdict wrong">Not quite. The right answer is highlighted.</div>`;
    fc.innerHTML = `<div class="quiz-wrap"><div class="quiz-prompt">${esc(q.prompt)}</div>${result}` +
      backHtml(c, answered ? null : q.stat, answered ? q.stat : null) + `</div>`;
    const box = $("choices");
    box.hidden = false;
    box.className = "choices" + (q.stat === "text" ? " text" : "");
    box.innerHTML = question.choices.map((ch, i) => {
      const cls = !answered ? "" : i === question.right ? " right" : i === question.picked ? " wrong" : " dim";
      return `<button class="btn choice${cls}" data-choice="${i}"${answered ? " disabled" : ""}>` +
        `<kbd>${i + 1}</kbd><span class="choice-body${q.stat === "text" ? " rules" : ""}">${ch.html}</span></button>`;
    }).join("");
    $("btnFlip").hidden = !answered;
    $("btnFlip").disabled = !answered;
  }

  function flip() {
    if (QUIZ[opts.quiz]) { nextQuestion(); return; }
    if (queue.length) { flipped = !flipped; render(); }
  }

  function answer(grade) {
    if (QUIZ[opts.quiz]) { pick(grade - 1); return; }
    if (!queue.length || !flipped) return;
    const c = queue.shift();
    const prev = store.srs[c.key];
    const counts = !prev || prev.d <= today();
    if (counts || grade === 1) {
      store.srs[c.key] = schedule(prev, grade);
      markDirty(c.key);
      if (!prev) store.newDay = { day: today(), count: newToday() + 1 };
    }
    if (grade === 1) {
      // Bring it back a few cards later so it gets another try this session.
      queue.splice(Math.min(queue.length, 4 + Math.floor(Math.random() * 4)), 0, c);
    } else {
      done++;
    }
    save(); flipped = false; render();
  }

  $("flashcard").addEventListener("click", () => { if (!QUIZ[opts.quiz]) flip(); });
  $("btnFlip").addEventListener("click", flip);
  [1, 2, 3, 4].forEach((g) => $("btnGrade" + g).addEventListener("click", () => answer(g)));
  document.addEventListener("keydown", (e) => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    const onButton = e.target.tagName === "BUTTON"; // buttons handle Space and Enter themselves
    if (e.key === " " || e.key === "Enter") { if (!onButton) { e.preventDefault(); flip(); } }
    else if (/^[1-4]$/.test(e.key)) answer(Number(e.key));
  });

  $("resetProgress").addEventListener("click", () => {
    const btn = $("resetProgress");
    if (btn.dataset.armed) {
      store.srs = {}; store.dirty = {}; store.newDay = { day: 0, count: 0 }; save();
      if (sb && user) sb.from("card_progress").delete().eq("user_id", user.id).then(({ error }) => setSync(error ? "Could not erase online progress" : "Synced"));
      delete btn.dataset.armed; btn.textContent = "Reset my progress"; startSession();
    } else {
      btn.dataset.armed = "1"; btn.textContent = "Click again to erase all progress";
      setTimeout(() => { delete btn.dataset.armed; btn.textContent = "Reset my progress"; }, 4000);
    }
  });

  const when = DATA.retrieved ? new Date(DATA.retrieved).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : "";
  $("sourceLine").innerHTML = `Card data and images: <a href="${esc(DATA.sourceUrl)}" target="_blank" rel="noopener">official Riftbound card gallery</a>` +
    (when ? `, retrieved ${esc(when)}` : "") + `. ${CARDS.length} unique cards from ${DATA.cards.length} printings.`;

  // ---------- accounts and sync (Supabase) ----------
  // Progress always lives in this browser. When signed in, it is also copied to Supabase
  // and merged with what is stored there (the most recently rated version of each card wins).
  const CFG = window.RIFTBOUND_CONFIG || {};
  let sb = null, user = null, flushTimer = null;
  if (!store.dirty) store.dirty = {};

  function setSync(msg) { $("syncStatus").textContent = msg; }
  const toRow = (key, s) => ({ user_id: user.id, card_key: key, ease: s.e, interval_days: s.i, reps: s.r, due_day: s.d, updated_at: s.u });
  const fromRow = (r) => ({ e: Number(r.ease), i: r.interval_days, r: r.reps, d: r.due_day, u: Number(r.updated_at) });

  function markDirty(key) {
    if (!sb) return;
    store.dirty[key] = 1;
    if (user) { clearTimeout(flushTimer); flushTimer = setTimeout(flush, 1200); }
  }

  // Upload every card that changed since the last successful save.
  async function flush() {
    if (!sb || !user) return;
    const keys = Object.keys(store.dirty).filter((k) => store.srs[k]);
    if (!keys.length) { setSync("Synced"); return; }
    setSync("Saving…");
    for (let i = 0; i < keys.length; i += 500) {
      const batch = keys.slice(i, i + 500).map((k) => [k, store.srs[k].u]);
      let error;
      try {
        ({ error } = await sb.from("card_progress").upsert(batch.map(([k]) => toRow(k, store.srs[k])), { onConflict: "user_id,card_key" }));
      } catch (e) { error = e; }
      if (error) { console.warn("Sync failed", error); setSync("Not saved online yet, will retry"); return; }
      // Only clear cards that were not rated again while the request was running.
      batch.forEach(([k, u]) => { if (store.srs[k] && store.srs[k].u === u) delete store.dirty[k]; });
      save();
    }
    setSync("Synced");
  }

  async function pullAndMerge() {
    setSync("Syncing…");
    const remote = {};
    try {
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from("card_progress")
          .select("card_key,ease,interval_days,reps,due_day,updated_at").order("card_key").range(from, from + 999);
        if (error) throw error;
        data.forEach((r) => (remote[r.card_key] = fromRow(r)));
        if (data.length < 1000) break;
      }
    } catch (e) { console.warn("Could not load progress", e); setSync("Could not load your online progress"); return; }
    if (!user) return;
    // A different account signing in on this browser starts from its own online progress only.
    if (store.uid && store.uid !== user.id) { store.srs = {}; store.dirty = {}; store.newDay = { day: 0, count: 0 }; }
    for (const k of Object.keys(remote)) {
      const local = store.srs[k];
      if (!local || remote[k].u > local.u) { store.srs[k] = remote[k]; delete store.dirty[k]; }
    }
    for (const k of Object.keys(store.srs)) {
      if (!remote[k] || store.srs[k].u > remote[k].u) store.dirty[k] = 1;
    }
    store.uid = user.id; save();
    await flush();
    if (!flipped && !QUIZ[opts.quiz]) startSession(); else render();
  }

  function renderAccount() {
    $("signIn").hidden = !!user;
    $("signOut").hidden = !user;
    $("userName").textContent = user ? ((user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || user.email || "Signed in") : "";
    if (!user) setSync("");
  }

  function initAccounts() {
    if (!CFG.supabaseUrl || !CFG.supabaseKey || !window.supabase || !window.supabase.createClient) return;
    try { sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey); } catch (e) { console.warn(e); sb = null; return; }
    $("account").hidden = false;
    renderAccount();

    $("signIn").addEventListener("click", async () => {
      if (location.protocol === "file:") { setSync("Sign-in only works on the hosted site, not from a file."); return; }
      const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
      if (error) setSync("Sign-in failed: " + error.message);
    });
    $("signOut").addEventListener("click", async () => {
      await flush();
      await sb.auth.signOut();
    });

    sb.auth.onAuthStateChange((event, session) => {
      const next = session ? session.user : null;
      const changed = (next && next.id) !== (user && user.id);
      user = next;
      renderAccount();
      // Supabase calls must not run inside this callback, so defer them.
      if (changed && user) setTimeout(pullAndMerge, 0);
    });
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
  }

  renderFilters();
  startSession();
  initAccounts();
})();
