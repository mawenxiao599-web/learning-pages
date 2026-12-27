"use strict";
// Chinese for Arabic speakers — trade first, daily second.
// Progress is stored in this browser only (localStorage).
const CDN_BASE = "https://cdn.jsdelivr.net/gh/mawenxiao599-web/learning-pages@main/chinese/assets/audio/";
const LOCAL_BASE = "assets/audio/";
const UNIT_AR = { basics: "الأساسيات", trade: "صينية التجارة", daily: "الصينية اليومية" };
const TOTAL_ITEMS = LESSONS.reduce((n, l) => n + l.items.length, 0);

// ---------- progress ----------
const KEY = "zh-ar-progress-v1";
let progress = { completed: [], bestQuiz: {}, checkins: [], points: 0 };
try {
  const raw = localStorage.getItem(KEY);
  if (raw) progress = Object.assign(progress, JSON.parse(raw));
} catch (e) { /* fresh start */ }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(progress)); } catch (e) { /* ignore */ }
}
const completedSet = () => new Set(progress.completed);
function todayKey() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function streak() {
  const set = new Set(progress.checkins);
  let n = 0;
  const d = new Date();
  const key = (x) => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
  if (!set.has(key(d))) d.setDate(d.getDate() - 1);
  while (set.has(key(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// ---------- audio: per-lesson sprite decoded into memory ----------
const buffers = new Map();
const pending = new Map();
let actx = null;
let currentSource = null;
let playState = null; // {key, status}
function ctx() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  return actx;
}
function lessonFile(id) { return "lesson-" + String(id).padStart(3, "0") + "-v3.mp3"; }
function loadAudio(lessonId) {
  if (buffers.has(lessonId)) return Promise.resolve(buffers.get(lessonId));
  if (pending.has(lessonId)) return pending.get(lessonId);
  const p = (async () => {
    let bytes = null;
    for (const base of [CDN_BASE, LOCAL_BASE]) {
      try {
        const res = await fetch(base + lessonFile(lessonId));
        if (res.ok) { bytes = await res.arrayBuffer(); break; }
      } catch (e) { /* try next */ }
    }
    if (!bytes) throw new Error("audio load failed");
    const buf = await ctx().decodeAudioData(bytes);
    buffers.set(lessonId, buf);
    pending.delete(lessonId);
    return buf;
  })();
  pending.set(lessonId, p);
  p.catch(() => pending.delete(lessonId));
  return p;
}
function preload(lessonId) { loadAudio(lessonId).catch(() => {}); }
let playToken = 0;
async function playItem(lessonId, idx) {
  const token = ++playToken;
  const key = lessonId + ":" + idx;
  const clip = (CLIPS[lessonId] || [])[idx];
  if (!clip) return;
  if (currentSource) { try { currentSource.stop(); } catch (e) {} currentSource = null; }
  if (!buffers.has(lessonId)) { playState = { key, status: "loading" }; renderPlayStates(); }
  try {
    const buf = await loadAudio(lessonId);
    if (token !== playToken) return;
    const c = ctx();
    if (c.state === "suspended") await c.resume();
    const src = c.createBufferSource();
    src.buffer = buf;
    src.connect(c.destination);
    currentSource = src;
    playState = { key, status: "playing" };
    renderPlayStates();
    src.onended = () => {
      if (currentSource === src) { currentSource = null; playState = null; renderPlayStates(); }
    };
    src.start(0, clip[0], clip[1] + 0.05);
  } catch (e) {
    playState = null;
    renderPlayStates();
    showNotice("تعذّر تشغيل الصوت، تحقق من الاتصال وحاول مرة أخرى.");
  }
}
function renderPlayStates() {
  document.querySelectorAll("[data-play]").forEach((btn) => {
    const key = btn.getAttribute("data-play");
    const st = playState && playState.key === key ? playState.status : null;
    btn.innerHTML = st === "loading" ? spinnerSvg : playSvg;
    btn.style.background = st === "playing" ? "var(--amber)" : "var(--accent)";
    btn.style.color = st === "playing" ? "#3a2a05" : "var(--on-accent)";
  });
}
const playSvg = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
const spinnerSvg = '<svg class="spinner" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.2-8.56" stroke-linecap="round"/></svg>';

// ---------- helpers ----------
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function showNotice(msg) {
  const el = document.getElementById("notice");
  el.textContent = msg;
  el.style.display = msg ? "block" : "none";
}
function similarity(a, b) {
  const clean = (s) => s.replace(/[，。？！、,.?!\s]/g, "");
  const x = clean(a), y = clean(b);
  if (!x || !y) return 0;
  const setY = new Set(y);
  let hit = 0;
  for (const ch of x) if (setY.has(ch)) hit++;
  return Math.round((hit / Math.max(x.length, y.length)) * 100);
}
function dailyItem() {
  const now = new Date();
  const seed = now.getFullYear() * 372 + (now.getMonth() + 1) * 31 + now.getDate();
  const flat = seed % TOTAL_ITEMS;
  return { lesson: LESSONS[Math.floor(flat / 5)], idx: flat % 5 };
}

// ---------- views ----------
let view = { tab: "home", lessonId: null, quiz: false, unit: "all", vocab: "" };
const app = document.getElementById("app");

function itemCard(lesson, idx, follow) {
  const item = lesson.items[idx];
  return `<div class="card item">
    <button type="button" class="play-btn" data-play="${lesson.id}:${idx}" aria-label="استمع إلى: ${esc(item.zh)}">${playSvg}</button>
    <div class="item-body">
      <p class="zh zh-big" dir="ltr">${esc(item.zh)}</p>
      <p class="py" dir="ltr">${esc(item.py)}</p>
      <p class="ar">${esc(item.ar)}</p>
      ${follow ? `<div class="follow" data-follow="${esc(item.zh)}">
        <button type="button" class="rec-btn" data-rec>🎙 ردّد بصوتك</button>
        <span class="follow-out"></span>
      </div>` : ""}
    </div>
  </div>`;
}

function homeView() {
  const done = completedSet();
  const daily = dailyItem();
  preload(daily.lesson.id);
  const next = LESSONS.find((l) => !done.has(l.id)) || LESSONS[0];
  const checked = progress.checkins.includes(todayKey());
  const unitCards = Object.keys(UNIT_AR).map((u) => {
    const total = LESSONS.filter((l) => l.unit === u).length;
    const dn = LESSONS.filter((l) => l.unit === u && done.has(l.id)).length;
    return `<button type="button" class="card unit-card" data-unit="${u}"><b>${UNIT_AR[u]}</b><span>${dn}/${total} درسًا</span></button>`;
  }).join("");
  return `
    <h1 class="title">تعلّم الصينية<br><span class="accent">للتجارة والحياة</span></h1>
    <p class="dim">${LESSONS.length} درسًا · ${TOTAL_ITEMS} جملة وكلمة · صينية التجارة أولًا، واليومية ثانيًا</p>
    <div class="stats">
      <div class="card stat"><p class="stat-num amber">${progress.points}</p><p class="stat-label">نقطة</p></div>
      <div class="card stat"><p class="stat-num coral">${streak()} 🔥</p><p class="stat-label">يوم متتالٍ</p></div>
      <div class="card stat"><p class="stat-num accent">${done.size}/${LESSONS.length}</p><p class="stat-label">درس مكتمل</p></div>
    </div>
    <button type="button" id="checkin" class="btn ${checked ? "btn-soft" : "btn-amber"}" ${checked ? "disabled" : ""}>
      ${checked ? "✓ سجّلت حضور اليوم" : "تسجيل حضور اليوم (+5 نقاط)"}
    </button>
    <h2>جملة اليوم</h2>
    ${itemCard(daily.lesson, daily.idx, true)}
    <button type="button" class="link" data-open="${daily.lesson.id}">من درس: ${esc(daily.lesson.titleAr)} ←</button>
    <h2>تابع التعلّم</h2>
    <button type="button" class="continue" data-open="${next.id}">
      <span class="continue-sub">${UNIT_AR[next.unit]} · الدرس ${next.id}</span>
      <span class="continue-title">${esc(next.titleAr)}</span>
      <span class="zh continue-zh" dir="ltr">${esc(next.titleZh)}</span>
    </button>
    <div class="units">${unitCards}</div>`;
}

function lessonsView() {
  const done = completedSet();
  const chips = [["all", "الكل"], ["basics", UNIT_AR.basics], ["trade", UNIT_AR.trade], ["daily", UNIT_AR.daily]]
    .map(([k, label]) => `<button type="button" class="chip ${view.unit === k ? "chip-on" : ""}" data-filter="${k}">${label}</button>`).join("");
  const rows = LESSONS.filter((l) => view.unit === "all" || l.unit === view.unit).map((l) => `
    <button type="button" class="card lesson-row" data-open="${l.id}" aria-label="الدرس ${l.id}: ${esc(l.titleAr)}">
      <span class="badge ${done.has(l.id) ? "badge-done" : ""}">${done.has(l.id) ? "✓" : l.id}</span>
      <span class="lesson-meta"><b>${esc(l.titleAr)}</b><span class="zh dim" dir="ltr">${esc(l.titleZh)} · ${UNIT_AR[l.unit]}</span></span>
      ${progress.bestQuiz[l.id] !== undefined ? `<span class="quiz-score">اختبار ${progress.bestQuiz[l.id]}/5</span>` : ""}
    </button>`).join("");
  return `<h1 class="title-sm">الدروس</h1><div class="chips">${chips}</div><div class="list">${rows}</div>`;
}

function lessonView(lesson) {
  preload(lesson.id);
  const done = completedSet().has(lesson.id);
  return `
    <button type="button" class="link back" data-tab="lessons">› الدروس</button>
    <p class="dim">${UNIT_AR[lesson.unit]} · الدرس ${lesson.id}</p>
    <h1 class="title-sm">${esc(lesson.titleAr)} <span class="zh dim" dir="ltr">${esc(lesson.titleZh)}</span></h1>
    <div class="list">${lesson.items.map((_, i) => itemCard(lesson, i, true)).join("")}</div>
    <div class="row2">
      <button type="button" id="complete" class="btn btn-accent" ${done ? "disabled" : ""}>${done ? "✓ أكملت هذا الدرس" : "أنهيت الدرس (+10)"}</button>
      <button type="button" id="start-quiz" class="btn btn-amber">اختبار الدرس</button>
    </div>
    <div class="prev-next">
      <button type="button" class="link" data-open="${lesson.id - 1}" ${lesson.id <= 1 ? "disabled" : ""}>→ السابق</button>
      <button type="button" class="link" data-open="${lesson.id + 1}" ${lesson.id >= LESSONS.length ? "disabled" : ""}>التالي ←</button>
    </div>`;
}

function vocabView() {
  const q = view.vocab.trim().toLowerCase();
  let results = "";
  if (q) {
    const out = [];
    for (const lesson of LESSONS) {
      lesson.items.forEach((item, idx) => {
        if (item.zh.includes(q) || item.py.toLowerCase().includes(q) || item.ar.includes(q)) out.push({ lesson, idx });
      });
      if (out.length >= 60) break;
    }
    results = out.length
      ? out.slice(0, 60).map(({ lesson, idx }) =>
          itemCard(lesson, idx, false) +
          `<button type="button" class="link small" data-open="${lesson.id}">الدرس ${lesson.id}: ${esc(lesson.titleAr)} ←</button>`
        ).join("")
      : `<p class="dim">لا نتائج. جرّب كلمة أخرى.</p>`;
  }
  return `<h1 class="title-sm">المفردات</h1>
    <p class="dim small">ابحث بالصينية أو البينيين أو العربية في ${TOTAL_ITEMS} جملة وكلمة</p>
    <input id="vocab-input" aria-label="بحث في المفردات" placeholder="ابحث… مثال: 价格 أو jiàgé أو سعر" value="${esc(view.vocab)}">
    <div class="list">${results}</div>`;
}

function quizTabView() {
  const done = completedSet();
  const rows = LESSONS.filter((l) => done.has(l.id)).slice(-20).reverse().map((l) => `
    <button type="button" class="card lesson-row" data-quiz="${l.id}">
      <b>${l.id}. ${esc(l.titleAr)}</b>
      <span class="dim small">${progress.bestQuiz[l.id] !== undefined ? "أفضل نتيجة " + progress.bestQuiz[l.id] + "/5" : "لم يُختبر بعد"}</span>
    </button>`).join("");
  return `<h1 class="title-sm">اختبار سريع</h1>
    <p class="dim small">اختر درسًا لاختبار جُمله الخمس، أو جرّب درسًا عشوائيًا</p>
    <button type="button" id="random-lesson" class="btn btn-amber">درس عشوائي</button>
    <div class="list">${rows || '<p class="dim">أكمل درسًا أولًا، ثم عد هنا للاختبار. أو افتح أي درس واضغط «اختبار الدرس».</p>'}</div>`;
}

// ---------- quiz ----------
let quiz = null;
function buildQuiz(lesson) {
  const pool = LESSONS.filter((l) => l.unit === lesson.unit);
  return lesson.items.map((_, idx) => {
    const options = [{ lesson, idx }];
    const used = new Set([lesson.items[idx].zh]);
    while (options.length < 4) {
      const l = pool[Math.floor(Math.random() * pool.length)];
      const i = Math.floor(Math.random() * l.items.length);
      if (used.has(l.items[i].zh)) continue;
      used.add(l.items[i].zh);
      options.push({ lesson: l, idx: i });
    }
    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = options[i]; options[i] = options[j]; options[j] = t;
    }
    return { lesson, idx, options, listen: idx % 2 === 1 };
  });
}
function quizView(lesson) {
  preload(lesson.id);
  if (!quiz || quiz.lessonId !== lesson.id) {
    quiz = { lessonId: lesson.id, questions: buildQuiz(lesson), step: 0, picked: null, correct: 0, finished: false };
  }
  if (quiz.finished) {
    return `<button type="button" class="link back" data-open="${lesson.id}">› ${esc(lesson.titleAr)}</button>
      <div class="card result">
        <p class="result-num">${quiz.correct} / ${quiz.questions.length}</p>
        <p class="dim">${quiz.correct === quiz.questions.length ? "علامة كاملة! رائع 🎉" : quiz.correct >= 3 ? "أحسنت! واصل التدرّب" : "لا بأس، راجع الدرس وحاول مجددًا"}</p>
        <p class="amber bold">+${quiz.correct * 2} نقطة</p>
        <button type="button" class="btn btn-accent" data-open="${lesson.id}">عودة إلى الدرس</button>
      </div>`;
  }
  const q = quiz.questions[quiz.step];
  const answer = q.lesson.items[q.idx];
  const head = q.listen
    ? `<p class="bold center">استمع واختر الجملة الصحيحة</p>
       <button type="button" class="play-big" data-play="${q.lesson.id}:${q.idx}" aria-label="استمع إلى السؤال">${playSvg}</button>`
    : `<p class="quiz-q">ما معنى: «${esc(answer.ar)}» بالصينية؟</p>`;
  const opts = q.options.map((opt) => {
    const zh = opt.lesson.items[opt.idx].zh;
    let cls = "opt";
    if (quiz.picked) {
      if (zh === answer.zh) cls += " opt-right";
      else if (zh === quiz.picked) cls += " opt-wrong";
    }
    return `<button type="button" class="${cls} zh" dir="ltr" data-pick="${esc(zh)}">${esc(zh)}${quiz.picked && zh === answer.zh ? `<span class="opt-py">${esc(answer.py)}</span>` : ""}</button>`;
  }).join("");
  return `<button type="button" class="link back" data-open="${lesson.id}">› ${esc(lesson.titleAr)}</button>
    <h1 class="title-sm">اختبار: ${esc(lesson.titleAr)}</h1>
    <p class="dim small">السؤال ${quiz.step + 1} من ${quiz.questions.length} · النقاط حتى الآن: ${quiz.correct}</p>
    <div class="card quiz-card">${head}<div class="opts">${opts}</div>
    ${quiz.picked ? `<button type="button" id="quiz-next" class="btn btn-amber">${quiz.step + 1 >= quiz.questions.length ? "عرض النتيجة" : "السؤال التالي"}</button>` : ""}
    </div>`;
}

// ---------- follow-read ----------
function bindFollow(root) {
  root.querySelectorAll("[data-follow]").forEach((box) => {
    const target = box.getAttribute("data-follow");
    const btn = box.querySelector("[data-rec]");
    const out = box.querySelector(".follow-out");
    let recorder = null;
    let recording = false;
    btn.addEventListener("click", async () => {
      if (recording) { recorder && recorder.stop(); return; }
      out.innerHTML = "";
      const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (Ctor) {
        try {
          const rec = new Ctor();
          rec.lang = "zh-CN";
          rec.interimResults = false;
          rec.onresult = (e) => {
            const heard = e.results[0][0].transcript;
            const score = similarity(target, heard);
            out.innerHTML = `<span class="dim small">سمعتُ: <span class="zh" dir="ltr">${esc(heard)}</span> · <b style="color:${score >= 70 ? "var(--accent)" : "var(--coral)"}">التطابق ${score}٪${score >= 90 ? " ممتاز!" : score >= 70 ? " أحسنت!" : " حاول مرة أخرى"}</b></span>`;
          };
          rec.onerror = () => {};
          rec.start();
        } catch (e) { /* optional */ }
      } else {
        out.innerHTML = `<span class="coral small">المتصفح لا يدعم التعرف على الصوت، يمكنك التسجيل والاستماع للمقارنة.</span>`;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        recorder = new MediaRecorder(stream);
        const chunks = [];
        recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        recorder.onstop = () => {
          recording = false;
          btn.textContent = "🎙 ردّد بصوتك";
          btn.classList.remove("recording");
          const url = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
          const playBtn = document.createElement("button");
          playBtn.type = "button";
          playBtn.className = "listen-btn";
          playBtn.textContent = "▶ استمع لتسجيلك";
          playBtn.addEventListener("click", () => { new Audio(url).play().catch(() => {}); });
          out.appendChild(playBtn);
          stream.getTracks().forEach((t) => t.stop());
        };
        recorder.start();
        recording = true;
        btn.textContent = "جارٍ التسجيل… اضغط للإيقاف";
        btn.classList.add("recording");
      } catch (e) {
        out.innerHTML = `<span class="coral small">تعذّر الوصول إلى الميكروفون. اسمح بالوصول من إعدادات المتصفح.</span>`;
      }
    });
  });
}

// ---------- render ----------
function render() {
  showNotice("");
  let html = "";
  const lesson = view.lessonId ? LESSONS.find((l) => l.id === view.lessonId) : null;
  if (lesson && view.quiz) html = quizView(lesson);
  else if (lesson) html = lessonView(lesson);
  else if (view.tab === "home") html = homeView();
  else if (view.tab === "lessons") html = lessonsView();
  else if (view.tab === "vocab") html = vocabView();
  else html = quizTabView();
  app.innerHTML = html;
  document.querySelectorAll("[data-tab-btn]").forEach((b) => {
    b.classList.toggle("nav-on", b.getAttribute("data-tab-btn") === view.tab && !view.lessonId);
  });
  bind();
  renderPlayStates();
}

function openLesson(id) {
  if (id < 1 || id > LESSONS.length) return;
  view.lessonId = id;
  view.quiz = false;
  quiz = null;
  window.scrollTo(0, 0);
  render();
}

function bind() {
  app.querySelectorAll("[data-play]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [lid, idx] = btn.getAttribute("data-play").split(":").map(Number);
      playItem(lid, idx);
    });
  });
  app.querySelectorAll("[data-open]").forEach((btn) => {
    btn.addEventListener("click", () => openLesson(Number(btn.getAttribute("data-open"))));
  });
  app.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      view.tab = btn.getAttribute("data-tab");
      view.lessonId = null;
      view.quiz = false;
      render();
    });
  });
  app.querySelectorAll("[data-filter]").forEach((btn) => {
    btn.addEventListener("click", () => { view.unit = btn.getAttribute("data-filter"); render(); });
  });
  app.querySelectorAll("[data-unit]").forEach((btn) => {
    btn.addEventListener("click", () => { view.unit = btn.getAttribute("data-unit"); view.tab = "lessons"; render(); });
  });
  app.querySelectorAll("[data-quiz]").forEach((btn) => {
    btn.addEventListener("click", () => {
      view.lessonId = Number(btn.getAttribute("data-quiz"));
      view.quiz = true;
      quiz = null;
      window.scrollTo(0, 0);
      render();
    });
  });
  const checkin = document.getElementById("checkin");
  if (checkin) checkin.addEventListener("click", () => {
    if (!progress.checkins.includes(todayKey())) {
      progress.checkins.push(todayKey());
      progress.points += 5;
      save();
    }
    render();
  });
  const complete = document.getElementById("complete");
  if (complete) complete.addEventListener("click", () => {
    if (!progress.completed.includes(view.lessonId)) {
      progress.completed.push(view.lessonId);
      progress.points += 10;
      save();
    }
    render();
  });
  const startQuiz = document.getElementById("start-quiz");
  if (startQuiz) startQuiz.addEventListener("click", () => { view.quiz = true; quiz = null; render(); });
  const random = document.getElementById("random-lesson");
  if (random) random.addEventListener("click", () => openLesson(LESSONS[Math.floor(Math.random() * LESSONS.length)].id));
  const vocabInput = document.getElementById("vocab-input");
  if (vocabInput) vocabInput.addEventListener("input", () => {
    view.vocab = vocabInput.value;
    const pos = vocabInput.selectionStart;
    render();
    const el = document.getElementById("vocab-input");
    if (el) { el.focus(); el.setSelectionRange(pos, pos); }
  });
  app.querySelectorAll("[data-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!quiz || quiz.picked) return;
      const zh = btn.getAttribute("data-pick");
      quiz.picked = zh;
      const q = quiz.questions[quiz.step];
      if (zh === q.lesson.items[q.idx].zh) quiz.correct++;
      render();
    });
  });
  const next = document.getElementById("quiz-next");
  if (next) next.addEventListener("click", () => {
    if (quiz.step + 1 >= quiz.questions.length) {
      quiz.finished = true;
      const id = quiz.lessonId;
      if (progress.bestQuiz[id] === undefined || quiz.correct > progress.bestQuiz[id]) progress.bestQuiz[id] = quiz.correct;
      if (!progress.completed.includes(id)) progress.completed.push(id);
      progress.points += quiz.correct * 2;
      save();
    } else {
      quiz.step++;
      quiz.picked = null;
    }
    render();
  });
  bindFollow(app);
}

document.querySelectorAll("[data-tab-btn]").forEach((btn) => {
  btn.addEventListener("click", () => {
    view.tab = btn.getAttribute("data-tab-btn");
    view.lessonId = null;
    view.quiz = false;
    quiz = null;
    window.scrollTo(0, 0);
    render();
  });
});

render();
