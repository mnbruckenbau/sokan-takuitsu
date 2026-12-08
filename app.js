'use strict';

/* =========================================================
 * 中項目マスタ（総合技術監理 キーワード集 2026 準拠）
 * questions.json の subcategory は「2.2 品質の管理」のように
 * 先頭に番号を付けてください（番号で照合します）。
 * ========================================================= */
const CATEGORIES = [
  { name: '経済性管理', short: '経済性', subs: [
    '2.1 事業企画', '2.2 品質の管理', '2.3 工程管理', '2.4 原価管理・管理会計',
    '2.5 財務会計', '2.6 設備管理', '2.7 計画・管理の数理的手法'] },
  { name: '人的資源管理', short: '人的資源', subs: [
    '3.1 人の行動と組織', '3.2 労働関係法と労務管理', '3.3 人材活用計画', '3.4 人材開発'] },
  { name: '情報管理', short: '情報', subs: [
    '4.1 情報分析と情報活用', '4.2 コミュニケーション', '4.3 知的財産権と情報の保護と活用',
    '4.4 情報通信技術動向', '4.5 情報セキュリティ'] },
  { name: '安全管理', short: '安全', subs: [
    '5.1 安全の概念', '5.2 安全に関するリスクマネジメント', '5.3 労働安全衛生管理',
    '5.4 事故・災害の未然防止活動・技術', '5.5 危機管理', '5.6 システム安全工学手法'] },
  { name: '社会環境管理', short: '社会環境', subs: [
    '6.1 地球的規模の環境問題', '6.2 地域環境問題', '6.3 環境保全の基本原則',
    '6.4 組織の社会的責任と環境管理活動'] },
];

const SET_SIZE = 5;

/* =========================================================
 * 保存層（現在は localStorage。将来 Firestore に差し替える場合は
 * この Store オブジェクトの load/save だけを書き換えればOK）
 * 形式: { [questionId]: { attempts, correct, incorrect, lastAt } }
 * ========================================================= */
const Store = {
  KEY: 'sokan_history_v1',
  load() {
    try { return JSON.parse(localStorage.getItem(this.KEY)) || {}; }
    catch { return {}; }
  },
  save(history) { localStorage.setItem(this.KEY, JSON.stringify(history)); },
  DAYS_KEY: 'sokan_days_v1',   // 学習した日付 ['YYYY-MM-DD', ...]
  loadDays() {
    try { return JSON.parse(localStorage.getItem(this.DAYS_KEY)) || []; }
    catch { return []; }
  },
  saveDays(days) { localStorage.setItem(this.DAYS_KEY, JSON.stringify([...days].sort())); },
};

/* ---------- ユーティリティ ---------- */
const $ = (id) => document.getElementById(id);
const toHalf = (s) => String(s).replace(/[０-９．]/g, (c) =>
  c === '．' ? '.' : String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
const subCode = (s) => (toHalf(s).match(/^\s*(\d+\.\d+)/) || [])[1] || toHalf(s).trim();
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- 状態 ---------- */
let questions = [];
let history = Store.load();
let studyDays = new Set(Store.loadDays());
let session = null;   // { items: [], index, results: [] }
let activeTab = 0;
let radarChart = null;

/* =========================================================
 * 出題アルゴリズム（重み付き非復元抽選）
 *  - 未解答: 重み 6
 *  - 解答済: 重み = max(0.5, 2 + 1.5 × (不正解数 − 正解数))
 *    → 間違いが多いほど出やすく、正解を重ねるほど出にくい
 * ========================================================= */
function weightOf(q) {
  const h = history[q.id];
  if (!h || !h.attempts) return 6;
  return Math.max(0.5, 2 + 1.5 * ((h.incorrect || 0) - (h.correct || 0)));
}

function pickQuestions(n, source = questions) {
  const pool = source.map((q) => ({ q, w: weightOf(q) }));
  const picked = [];
  while (picked.length < n && pool.length) {
    const total = pool.reduce((s, p) => s + p.w, 0);
    let r = Math.random() * total;
    let i = 0;
    for (; i < pool.length - 1; i++) { r -= pool[i].w; if (r <= 0) break; }
    picked.push(pool.splice(i, 1)[0].q);
  }
  return picked;
}

/* =========================================================
 * 出題範囲（分野を選んで出題）
 *  scope = { cat: 管理技術index | null, sub: '2.1' 等 | null }
 * ========================================================= */
function catIndexOf(q) {
  const code = subCode(q.subcategory || '');
  const n = parseInt(code, 10);
  if (n >= 2 && n <= 6) return n - 2;
  return CATEGORIES.findIndex((c) => c.name === q.category);
}

function filterByScope(scope) {
  if (!scope) return questions;
  return questions.filter((q) =>
    (scope.cat == null || catIndexOf(q) === scope.cat) &&
    (scope.sub == null || subCode(q.subcategory || '') === scope.sub));
}

function scopeLabel(scope) {
  if (!scope || scope.cat == null) return '';
  const cat = CATEGORIES[scope.cat];
  if (scope.sub == null) return `📚 ${cat.name}`;
  return `📚 ${cat.name} › ${cat.subs.find((s) => subCode(s) === scope.sub) || scope.sub}`;
}

function readScope() {
  const c = $('scope-cat').value;
  const s = $('scope-sub').value;
  return { cat: c === '' ? null : Number(c), sub: s === '' ? null : s };
}

function initScopeSelectors() {
  const catSel = $('scope-cat');
  catSel.innerHTML = '<option value="">すべての管理技術</option>' +
    CATEGORIES.map((c, i) => `<option value="${i}">${escapeHtml(c.name)}</option>`).join('');
  catSel.onchange = () => { renderSubOptions(); updateScopeCount(); };
  $('scope-sub').onchange = updateScopeCount;
  renderSubOptions();
}

function renderSubOptions() {
  const c = $('scope-cat').value;
  const sel = $('scope-sub');
  if (c === '') {
    sel.innerHTML = '<option value="">（管理技術を先に選択）</option>';
    sel.disabled = true;
    return;
  }
  const cat = CATEGORIES[Number(c)];
  sel.disabled = false;
  sel.innerHTML = '<option value="">すべての中項目</option>' + cat.subs.map((s) => {
    const n = filterByScope({ cat: Number(c), sub: subCode(s) }).length;
    return `<option value="${subCode(s)}">${escapeHtml(s)}（${n}問）</option>`;
  }).join('');
}

function updateScopeCount() {
  const scope = readScope();
  const list = filterByScope(scope);
  const unsolved = list.filter((q) => !history[q.id]?.attempts).length;
  $('scope-count').textContent = list.length
    ? `対象 ${list.length}問（未解答 ${unsolved}問）${list.length < SET_SIZE ? `　※${list.length}問のみ出題` : ''}`
    : 'この範囲の問題はまだありません';
  $('btn-scope-start').disabled = !list.length;
}

/* =========================================================
 * 画面制御
 * ========================================================= */
function show(screenId) {
  document.querySelectorAll('.screen').forEach((el) => el.classList.remove('active'));
  $(screenId).classList.add('active');
  window.scrollTo({ top: 0 });
}

/* ---------- ホーム ---------- */
function renderHome() {
  const done = questions.filter((q) => history[q.id]?.attempts).length;
  let att = 0, cor = 0;
  questions.forEach((q) => { const h = history[q.id]; if (h) { att += h.attempts; cor += h.correct; } });
  $('stat-total').textContent = questions.length;
  $('stat-done').textContent = done;
  $('stat-rate').textContent = att ? Math.round((cor / att) * 100) + '%' : '0%';
  renderStreak();
  if ($('scope-cat').options.length) { const v = $('scope-sub').value; renderSubOptions(); $('scope-sub').value = v; updateScopeCount(); }
  renderTabs();
  renderRadar();
}

/* =========================================================
 * 連続学習日数（1問でも解答した日を「学習日」とする）
 *  - 今日学習済み: 今日から遡って数える
 *  - 今日未学習: 昨日から遡って数える（今日解けば継続）
 * ========================================================= */
const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

function calcStreak() {
  const today = new Date();
  const doneToday = studyDays.has(dayKey(today));
  let cur = doneToday ? today : addDays(today, -1);
  let n = 0;
  while (studyDays.has(dayKey(cur))) { n++; cur = addDays(cur, -1); }
  return { n, doneToday };
}

function markStudied() {
  const k = dayKey();
  if (!studyDays.has(k)) { studyDays.add(k); Store.saveDays(studyDays); }
}

function renderStreak() {
  const { n, doneToday } = calcStreak();
  $('streak-num').textContent = n;
  $('streak-card').classList.toggle('off', n === 0);
  $('streak-sub').textContent =
    doneToday ? '今日の学習は完了！明日も続けましょう' :
    n > 0 ? `今日解くと ${n + 1}日連続になります` :
    '今日から連続記録をスタートしよう';
  const W = ['日', '月', '火', '水', '木', '金', '土'];
  const today = new Date();
  $('streak-week').innerHTML = [6, 5, 4, 3, 2, 1, 0].map((i) => {
    const d = addDays(today, -i);
    const cls = [studyDays.has(dayKey(d)) ? 'on' : '', i === 0 ? 'today' : ''].join(' ');
    return `<span class="${cls}">${W[d.getDay()]}</span>`;
  }).join('');
}

function renderTabs() {
  const wrap = $('category-tabs');
  wrap.innerHTML = '';
  CATEGORIES.forEach((c, i) => {
    const b = document.createElement('button');
    b.className = 'tab' + (i === activeTab ? ' active' : '');
    b.id = `tab-${i}`;
    b.role = 'tab';
    b.setAttribute('aria-selected', i === activeTab);
    b.textContent = c.name;
    b.onclick = () => { activeTab = i; renderTabs(); renderRadar(); };
    wrap.appendChild(b);
  });
}

function subStats(cat) {
  return cat.subs.map((label) => {
    const code = subCode(label);
    let att = 0, cor = 0, count = 0;
    questions.forEach((q) => {
      if (subCode(q.subcategory || '') !== code) return;
      count++;
      const h = history[q.id];
      if (h) { att += h.attempts; cor += h.correct; }
    });
    return { label, count, att, cor, rate: att ? Math.round((cor / att) * 100) : 0 };
  });
}

function renderRadar() {
  const cat = CATEGORIES[activeTab];
  const stats = subStats(cat);
  const labels = stats.map((s) => wrapLabel(s.label));
  const data = stats.map((s) => s.rate);

  $('sub-list').innerHTML = stats.map((s) => `
    <li><span>${escapeHtml(s.label)}</span>
      <span class="val">${s.att ? s.rate + '%' : '未解答'}（${s.cor}/${s.att}・${s.count}問）</span>
      <span class="bar"><i style="width:${s.rate}%"></i></span></li>`).join('');

  if (typeof Chart === 'undefined') return;
  if (radarChart) {
    radarChart.data.labels = labels;
    radarChart.data.datasets[0].data = data;
    radarChart.update();
    return;
  }
  const ctx = $('radar-chart').getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 300, 300);
  grad.addColorStop(0, 'rgba(26, 158, 143, .28)');
  grad.addColorStop(1, 'rgba(29, 43, 68, .12)');
  radarChart = new Chart(ctx, {
    type: 'radar',
    data: { labels, datasets: [{
      label: '正答率', data, fill: true, backgroundColor: grad,
      borderColor: '#1a9e8f', borderWidth: 2,
      pointBackgroundColor: '#1d2b44', pointRadius: 4,
    }] },
    options: {
      maintainAspectRatio: false,
      animation: { duration: 600 },
      plugins: { legend: { display: false },
        tooltip: { callbacks: { label: (c) => ` ${c.raw}%` } } },
      scales: { r: {
        min: 0, max: 100, ticks: { stepSize: 25, display: true, color: '#9aa6ba', backdropColor: 'transparent', font: { size: 10 } },
        grid: { color: '#e2e6ee' }, angleLines: { color: '#e2e6ee' },
        pointLabels: { color: '#1d2b44', font: { size: 11, family: 'Noto Sans JP' } },
      } },
    },
  });
}

// 長いラベルを改行してスマホで見切れにくくする
function wrapLabel(s, len = 8) {
  const out = [];
  for (let i = 0; i < s.length; i += len) out.push(s.slice(i, i + len));
  return out;
}

/* ---------- 出題 ---------- */
function startSession(scope = null) {
  const source = filterByScope(scope);
  if (!source.length) { alert('出題できる問題がありません。'); return; }
  session = { items: pickQuestions(SET_SIZE, source), index: 0, results: [], scope };
  $('quiz-scope').textContent = scopeLabel(scope);
  $('quiz-scope').hidden = !scopeLabel(scope);
  show('screen-quiz');
  renderQuestion();
}

function renderQuestion() {
  const q = session.items[session.index];
  const total = session.items.length;
  $('progress-text').textContent = `${session.index + 1}/${total}`;
  $('progress-bar').style.width = `${(session.index / total) * 100}%`;
  $('q-category').textContent = q.category || '';
  $('q-sub').textContent = q.subcategory || '';
  $('q-source').textContent = q.source || '';
  $('q-text').textContent = q.question;
  $('feedback').hidden = true;
  $('btn-next').hidden = true;

  const wrap = $('choices');
  wrap.innerHTML = '';
  q.choices.forEach((text, i) => {
    const b = document.createElement('button');
    b.className = 'choice';
    b.id = `choice-${i + 1}`;
    b.innerHTML = `<span class="num">${i + 1}</span><span>${escapeHtml(text)}</span>`;
    b.onclick = () => answer(i);
    wrap.appendChild(b);
  });
}

function answer(choiceIdx) {
  const q = session.items[session.index];
  const ok = choiceIdx === q.answer;
  const btns = [...$('choices').children];
  btns.forEach((b, i) => {
    b.disabled = true;
    if (i === q.answer) b.classList.add('correct');
    else if (i === choiceIdx) b.classList.add('wrong');
    else b.classList.add('dim');
  });

  // 履歴更新
  const h = history[q.id] || { attempts: 0, correct: 0, incorrect: 0 };
  h.attempts++; ok ? h.correct++ : h.incorrect++;
  h.lastAt = new Date().toISOString();
  history[q.id] = h;
  Store.save(history);
  markStudied();
  session.results.push({ q, ok });

  if (navigator.vibrate) navigator.vibrate(ok ? 20 : [30, 40, 30]);

  const v = $('verdict');
  v.textContent = ok ? '◯ 正解！' : `✕ 不正解（正解は ${q.answer + 1}）`;
  v.className = 'verdict ' + (ok ? 'ok' : 'ng');
  $('explanation').textContent = q.explanation || '（解説なし）';
  $('feedback').hidden = false;
  const last = session.index === session.items.length - 1;
  $('btn-next').textContent = last ? '結果を見る' : '次の問題へ';
  $('btn-next').hidden = false;
  $('progress-bar').style.width = `${((session.index + 1) / session.items.length) * 100}%`;
  setTimeout(() => $('feedback').scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
}

function next() {
  session.index++;
  if (session.index < session.items.length) { renderQuestion(); window.scrollTo({ top: 0 }); }
  else renderResult();
}

/* ---------- 結果 ---------- */
function renderResult() {
  const total = session.results.length;
  const score = session.results.filter((r) => r.ok).length;
  show('screen-result');
  $('score-text').textContent = `${score}/${total}`;
  const pct = total ? (score / total) * 100 : 0;
  const ring = $('score-ring');
  let p = 0;
  const step = () => { p = Math.min(pct, p + 3); ring.style.setProperty('--p', p); if (p < pct) requestAnimationFrame(step); };
  ring.style.setProperty('--p', 0); requestAnimationFrame(step);

  $('result-msg').textContent =
    pct === 100 ? 'パーフェクト！この調子で継続しましょう。' :
    pct >= 60 ? '合格ライン到達。間違えた問題は次回優先して出題されます。' :
    '間違えた問題は次回以降に優先して出題されます。';
  $('result-streak').textContent = `🔥 ${calcStreak().n}日連続で学習中`;

  $('result-list').innerHTML = session.results.map(({ q, ok }) => `
    <li><span class="mark ${ok ? 'ok' : 'ng'}">${ok ? '◯' : '✕'}</span>
      <div><small>${escapeHtml(q.subcategory || '')}</small>${escapeHtml(q.question)}</div></li>`).join('');
}

/* ---------- メタ情報（バックアップ日時など） ---------- */
const META_KEY = 'sokan_meta_v1';
const DAY_MS = 86400000;
const loadMeta = () => { try { return JSON.parse(localStorage.getItem(META_KEY)) || {}; } catch { return {}; } };
const saveMeta = (m) => localStorage.setItem(META_KEY, JSON.stringify(m));

function checkBackupReminder() {
  const m = loadMeta();
  const now = Date.now();
  if (!Object.keys(history).length) { $('backup-alert').hidden = true; return; }
  if (!m.firstUse) { m.firstUse = now; saveMeta(m); }
  const base = m.lastExport || m.firstUse;
  const due = now - base >= 30 * DAY_MS && now >= (m.snoozeUntil || 0);
  $('backup-msg').textContent = m.lastExport
    ? `前回のバックアップから${Math.floor((now - base) / DAY_MS)}日経ちました。学習履歴を書き出して保存しておきましょう。`
    : 'まだバックアップがありません。学習履歴を書き出して保存しておきましょう。';
  $('backup-alert').hidden = !due;
}

/* ---------- データ管理 ---------- */
async function exportData() {
  const json = JSON.stringify({ app: 'sokan-trainer', version: 2, history, studyDays: [...studyDays].sort() }, null, 2);
  const name = `sokan-history-${dayKey()}.json`;
  const file = new File([json], name, { type: 'application/json' });
  try {
    // iPhone: 共有シートから「ファイルに保存」で iCloud Drive 等へ
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: '総監択一アプリ バックアップ' });
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  } catch (e) {
    if (e.name === 'AbortError') return; // 共有をキャンセル
    alert('書き出しに失敗しました。');
    return;
  }
  const m = loadMeta(); m.lastExport = Date.now(); delete m.snoozeUntil; saveMeta(m);
  checkBackupReminder();
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const obj = JSON.parse(reader.result);
      const h = obj.history || obj;
      if (typeof h !== 'object') throw new Error();
      if (!confirm('現在の履歴を読み込んだデータで上書きします。よろしいですか？')) return;
      history = h; Store.save(history);
      if (Array.isArray(obj.studyDays)) { studyDays = new Set(obj.studyDays); Store.saveDays(studyDays); }
      renderHome();
      alert('読み込みました。');
    } catch { alert('ファイル形式が正しくありません。'); }
  };
  reader.readAsText(file);
}

/* ---------- 初期化 ---------- */
async function init() {
  $('btn-start').onclick = () => startSession(null);
  $('btn-scope-start').onclick = () => startSession(readScope());
  $('btn-next').onclick = next;
  $('btn-again').onclick = () => startSession(session ? session.scope : null);
  $('btn-home').onclick = () => { show('screen-home'); renderHome(); };
  $('btn-quit').onclick = () => {
    if (confirm('学習を中断してホームに戻りますか？（解答済みの問題は記録されています）')) { show('screen-home'); renderHome(); }
  };
  $('btn-export').onclick = exportData;
  $('btn-backup-now').onclick = exportData;
  $('btn-backup-later').onclick = () => {
    const m = loadMeta(); m.snoozeUntil = Date.now() + 3 * DAY_MS; saveMeta(m);
    $('backup-alert').hidden = true;
  };
  $('file-import').onchange = (e) => { if (e.target.files[0]) importData(e.target.files[0]); e.target.value = ''; };
  $('btn-reset').onclick = () => {
    if (confirm('解答履歴をすべて削除します。元に戻せません。よろしいですか？')) { history = {}; Store.save(history); studyDays = new Set(); Store.saveDays(studyDays); renderHome(); }
  };

  try {
    const res = await fetch('questions.json', { cache: 'no-cache' });
    questions = (await res.json()).filter((q) => q.id && Array.isArray(q.choices));
  } catch (e) {
    alert('questions.json を読み込めませんでした。ローカルサーバー経由で開いてください。');
  }
  initScopeSelectors();
  renderHome();
  checkBackupReminder();

  // 保存の保護: ブラウザに「自動削除しないで」と申請
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persisted().then((p) => { if (!p) navigator.storage.persist(); }).catch(() => {});
  }

  // オフライン対応
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', init);
