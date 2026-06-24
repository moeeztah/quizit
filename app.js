const appEl = document.getElementById('app');
const headerTitleEl = document.getElementById('headerTitle');
const backBtn = document.getElementById('backBtn');

const LS_PREFIX = 'quizit:lastScore:';
const PROGRESS_PREFIX = 'quizit:progress:';

/** @type {{view: string, banks: any[], bank: any, mode: string,
 *  examConfig: {count:number, minutes:number, threshold:number},
 *  session: any[], index: number, selections: any[], revealed: boolean[],
 *  timerEnd: number|null, timerHandle: number|null, startedAt: number|null,
 *  wrongOnlySource: any|null}} */
let state = {
  view: 'home',
  banks: [],
  bank: null,
  mode: 'practice',
  examConfig: { count: 10, minutes: 20, threshold: 70 },
  session: [],
  index: 0,
  selections: [],
  revealed: [],
  timerEnd: null,
  timerHandle: null,
  startedAt: null,
  wrongOnlySource: null,
};

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildSession(questions, { count, doShuffle }) {
  let pool = questions.map((q, i) => ({ ...q, originalIndex: i }));
  if (doShuffle) pool = shuffle(pool);
  if (count && count < pool.length) pool = pool.slice(0, count);
  return pool.map((q) => {
    if (!doShuffle) return { ...q, options: q.options.slice(), answer: q.answer.slice() };
    const order = shuffle(q.options.map((_, i) => i));
    const newOptions = order.map((i) => q.options[i]);
    const newAnswer = q.answer.map((a) => order.indexOf(a)).sort((a, b) => a - b);
    return { ...q, options: newOptions, answer: newAnswer };
  });
}

function setHeader(title, showBack) {
  headerTitleEl.textContent = title;
  backBtn.hidden = !showBack;
}

function goHome() {
  stopTimer();
  state.view = 'home';
  state.bank = null;
  state.wrongOnlySource = null;
  render();
}

backBtn.addEventListener('click', () => {
  if (state.view === 'modeChooser' || state.view === 'examConfig') {
    state.view = 'home';
  } else if (state.view === 'question') {
    goHome();
    return;
  } else if (state.view === 'results') {
    goHome();
    return;
  } else {
    state.view = 'home';
  }
  render();
});

async function loadBanks() {
  const res = await fetch('tests/index.json');
  const data = await res.json();
  state.banks = data.tests;
}

async function openBank(meta) {
  const res = await fetch(`tests/${meta.file}`);
  const bank = await res.json();
  state.bank = { ...meta, ...bank };
  state.view = 'modeChooser';
  render();
}

function lastScoreFor(id) {
  const raw = localStorage.getItem(LS_PREFIX + id);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

function saveScore(id, pct, mode) {
  localStorage.setItem(LS_PREFIX + id, JSON.stringify({ pct, mode, date: new Date().toISOString() }));
}

function saveProgress() {
  if (!state.bank || state.view !== 'question') return;
  const data = {
    bankMeta: { id: state.bank.id, title: state.bank.title, file: state.bank.file },
    mode: state.mode,
    examConfig: state.examConfig,
    session: state.session,
    index: state.index,
    selections: state.selections,
    revealed: state.revealed,
    timerEnd: state.timerEnd,
    startedAt: state.startedAt,
    savedAt: Date.now(),
  };
  localStorage.setItem(PROGRESS_PREFIX + state.bank.id, JSON.stringify(data));
}

function loadProgress(id) {
  const raw = localStorage.getItem(PROGRESS_PREFIX + id);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

function clearProgress(id) {
  localStorage.removeItem(PROGRESS_PREFIX + id);
}

function resumeSession() {
  const saved = loadProgress(state.bank.id);
  if (!saved) return;
  state.mode = saved.mode;
  state.examConfig = saved.examConfig;
  state.session = saved.session;
  state.index = saved.index;
  state.selections = saved.selections;
  state.revealed = saved.revealed;
  state.timerEnd = saved.timerEnd;
  state.startedAt = saved.startedAt;
  state.view = 'question';

  if (state.mode === 'exam' && state.timerEnd !== null && Date.now() >= state.timerEnd) {
    finishSession();
    return;
  }
  render();
  if (state.mode === 'exam') startTimer();
}

function startPractice() {
  state.mode = 'practice';
  state.session = buildSession(state.bank.questions, { count: null, doShuffle: true });
  state.index = 0;
  state.selections = state.session.map(() => []);
  state.revealed = state.session.map(() => false);
  state.startedAt = Date.now();
  state.timerEnd = null;
  state.view = 'question';
  render();
  saveProgress();
}

function startExam() {
  state.mode = 'exam';
  const count = Math.min(state.examConfig.count, state.bank.questions.length);
  state.session = buildSession(state.bank.questions, { count, doShuffle: true });
  state.index = 0;
  state.selections = state.session.map(() => []);
  state.revealed = state.session.map(() => false);
  state.startedAt = Date.now();
  state.timerEnd = Date.now() + state.examConfig.minutes * 60 * 1000;
  state.view = 'question';
  render();
  saveProgress();
  startTimer();
}

function startWrongOnly() {
  const wrong = state.wrongOnlySource.session.filter((_, i) => !isCorrect(state.wrongOnlySource, i));
  state.mode = 'practice';
  state.session = wrong.map((q) => ({ ...q }));
  state.index = 0;
  state.selections = state.session.map(() => []);
  state.revealed = state.session.map(() => false);
  state.startedAt = Date.now();
  state.timerEnd = null;
  state.view = 'question';
  render();
  saveProgress();
}

function isCorrect(sessionState, i) {
  const sel = (sessionState.selections[i] || []).slice().sort((a, b) => a - b);
  const ans = sessionState.session[i].answer.slice().sort((a, b) => a - b);
  return sel.length === ans.length && sel.every((v, idx) => v === ans[idx]);
}

function stopTimer() {
  if (state.timerHandle) {
    clearInterval(state.timerHandle);
    state.timerHandle = null;
  }
}

function startTimer() {
  stopTimer();
  state.timerHandle = setInterval(() => {
    if (Date.now() >= state.timerEnd) {
      stopTimer();
      finishSession();
      return;
    }
    const timerEl = document.getElementById('timerDisplay');
    if (timerEl) {
      const remaining = Math.max(0, state.timerEnd - Date.now());
      timerEl.textContent = formatTime(remaining);
      timerEl.classList.toggle('low-time', remaining < 60000);
    }
  }, 1000);
}

function formatTime(ms) {
  const totalSec = Math.ceil(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function toggleOption(qIndex, optIndex) {
  const q = state.session[qIndex];
  const isMulti = q.answer.length > 1;
  let sel = state.selections[qIndex];
  if (isMulti) {
    sel = sel.includes(optIndex) ? sel.filter((v) => v !== optIndex) : [...sel, optIndex];
  } else {
    sel = [optIndex];
  }
  state.selections[qIndex] = sel;
  render();
  saveProgress();
}

function submitOrReveal() {
  state.revealed[state.index] = true;
  render();
  saveProgress();
}

function nextQuestion() {
  if (state.index < state.session.length - 1) {
    state.index++;
    render();
    saveProgress();
  } else {
    finishSession();
  }
}

function prevQuestion() {
  if (state.index > 0) {
    state.index--;
    render();
    saveProgress();
  }
}

function finishSession() {
  stopTimer();
  const total = state.session.length;
  const correctCount = state.session.reduce((acc, _, i) => acc + (isCorrect(state, i) ? 1 : 0), 0);
  const pct = total ? Math.round((correctCount / total) * 100) : 0;
  state.lastResult = {
    correctCount,
    total,
    pct,
    elapsedMs: Date.now() - state.startedAt,
    pass: state.mode === 'exam' ? pct >= state.examConfig.threshold : null,
  };
  saveScore(state.bank.id, pct, state.mode);
  clearProgress(state.bank.id);
  state.wrongOnlySource = { session: state.session, selections: state.selections };
  state.view = 'results';
  render();
}

function render() {
  switch (state.view) {
    case 'home': return renderHome();
    case 'modeChooser': return renderModeChooser();
    case 'examConfig': return renderExamConfig();
    case 'question': return renderQuestion();
    case 'results': return renderResults();
  }
}

function renderHome() {
  setHeader('QuizIT', false);
  if (!state.banks.length) {
    appEl.innerHTML = `<div class="empty-state">No question banks found in tests/index.json.</div>`;
    return;
  }
  appEl.innerHTML = state.banks.map((b) => {
    const last = lastScoreFor(b.id);
    const inProgress = loadProgress(b.id);
    const status = inProgress
      ? `In progress &middot; Q${inProgress.index + 1} / ${inProgress.session.length}`
      : (last ? `Last score: ${last.pct}% (${last.mode})` : 'Not attempted yet');
    return `
      <div class="list-item" data-id="${b.id}">
        <div>
          <div class="title">${escapeHtml(b.title)}</div>
          <div class="count">${status}</div>
        </div>
        <span>&rsaquo;</span>
      </div>`;
  }).join('');
  appEl.querySelectorAll('.list-item').forEach((el) => {
    el.addEventListener('click', () => {
      const meta = state.banks.find((b) => b.id === el.dataset.id);
      openBank(meta);
    });
  });
}

function renderModeChooser() {
  setHeader(state.bank.title, true);
  const saved = loadProgress(state.bank.id);
  const resumeHtml = saved ? `
    <button class="btn btn-primary" id="resumeBtn">
      Resume in-progress session
      <div class="mode-desc">${saved.mode === 'exam' ? 'Exam' : 'Practice'} &middot; Q${saved.index + 1} / ${saved.session.length}</div>
    </button>
    <button class="btn btn-secondary" id="discardBtn">Discard saved progress</button>
  ` : '';
  appEl.innerHTML = `
    ${resumeHtml}
    <button class="btn" id="practiceBtn">
      Practice mode
      <div class="mode-desc">Immediate feedback after each answer. No timer. Free navigation.</div>
    </button>
    <button class="btn" id="examBtn">
      Exam mode
      <div class="mode-desc">Configurable question count + countdown timer. Score and review at the end.</div>
    </button>
  `;
  const resumeBtn = document.getElementById('resumeBtn');
  if (resumeBtn) resumeBtn.addEventListener('click', resumeSession);
  const discardBtn = document.getElementById('discardBtn');
  if (discardBtn) discardBtn.addEventListener('click', () => {
    clearProgress(state.bank.id);
    render();
  });
  document.getElementById('practiceBtn').addEventListener('click', startPractice);
  document.getElementById('examBtn').addEventListener('click', () => {
    state.examConfig.count = state.bank.questions.length;
    state.view = 'examConfig';
    render();
  });
}

function renderExamConfig() {
  setHeader('Exam setup', true);
  const max = state.bank.questions.length;
  appEl.innerHTML = `
    <div class="field">
      <label>Number of questions (max ${max})</label>
      <input type="number" id="cfgCount" min="1" max="${max}" value="${state.examConfig.count}" />
    </div>
    <div class="field">
      <label>Time limit (minutes)</label>
      <input type="number" id="cfgMinutes" min="1" value="${state.examConfig.minutes}" />
    </div>
    <div class="field">
      <label>Pass threshold (%)</label>
      <input type="number" id="cfgThreshold" min="1" max="100" value="${state.examConfig.threshold}" />
    </div>
    <button class="btn btn-primary" id="startExamBtn">Start exam</button>
  `;
  document.getElementById('startExamBtn').addEventListener('click', () => {
    const count = clamp(parseInt(document.getElementById('cfgCount').value, 10) || max, 1, max);
    const minutes = Math.max(1, parseInt(document.getElementById('cfgMinutes').value, 10) || 20);
    const threshold = clamp(parseInt(document.getElementById('cfgThreshold').value, 10) || 70, 1, 100);
    state.examConfig = { count, minutes, threshold };
    startExam();
  });
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function renderQuestion() {
  setHeader(state.bank.title, true);
  const i = state.index;
  const q = state.session[i];
  const total = state.session.length;
  const sel = state.selections[i];
  const isMulti = q.answer.length > 1;
  const revealed = state.mode === 'practice' && state.revealed[i];
  const showCorrectness = revealed;

  const timerHtml = state.mode === 'exam'
    ? `<span id="timerDisplay" class="timer">${formatTime(Math.max(0, state.timerEnd - Date.now()))}</span>`
    : '';

  const optionsHtml = q.options.map((opt, oi) => {
    const isSelected = sel.includes(oi);
    let cls = `option ${isMulti ? '' : 'radio'} ${isSelected ? 'selected' : ''}`;
    if (showCorrectness) {
      const isAnswer = q.answer.includes(oi);
      if (isAnswer) cls += ' correct';
      else if (isSelected) cls += ' incorrect';
      cls += ' disabled';
    }
    const marker = isMulti
      ? (isSelected ? '✓' : '')
      : (isSelected ? '●' : '');
    return `<div class="${cls}" data-opt="${oi}">
      <span class="marker">${marker}</span>
      <span>${escapeHtml(opt)}</span>
    </div>`;
  }).join('');

  const explanationHtml = (revealed && q.explanation)
    ? `<div class="explanation">${escapeHtml(q.explanation)}</div>`
    : '';

  const canSubmit = sel.length > 0;
  const actionBtn = (state.mode === 'practice' && !revealed)
    ? `<button class="btn btn-primary" id="actionBtn" ${canSubmit ? '' : 'disabled'}>Check answer</button>`
    : `<button class="btn btn-primary" id="actionBtn">${i === total - 1 ? 'Finish' : 'Next'}</button>`;

  appEl.innerHTML = `
    <div class="progress-bar"><div class="progress-fill" style="width:${((i + 1) / total) * 100}%"></div></div>
    <div class="meta-row">
      <span>Q${i + 1} / ${total}</span>
      ${timerHtml}
    </div>
    <p class="question-text">${escapeHtml(q.q)}</p>
    ${isMulti ? '<p class="mode-desc">Select all that apply.</p>' : ''}
    ${optionsHtml}
    ${explanationHtml}
    <div class="nav-row">
      ${i > 0 && state.mode === 'practice' ? '<button class="btn btn-secondary" id="prevBtn">Back</button>' : ''}
      ${actionBtn}
    </div>
  `;

  if (!revealed) {
    appEl.querySelectorAll('.option').forEach((el) => {
      el.addEventListener('click', () => toggleOption(i, parseInt(el.dataset.opt, 10)));
    });
  }
  const prevBtn = document.getElementById('prevBtn');
  if (prevBtn) prevBtn.addEventListener('click', prevQuestion);

  document.getElementById('actionBtn').addEventListener('click', () => {
    if (state.mode === 'practice' && !revealed) {
      submitOrReveal();
    } else {
      nextQuestion();
    }
  });
}

function renderResults() {
  setHeader('Results', true);
  const r = state.lastResult;
  const passFailHtml = r.pass === null ? '' : `<div class="label">${r.pass ? 'PASS' : 'FAIL'}</div>`;
  const badgeClass = r.pass === null ? '' : (r.pass ? 'pass' : 'fail');

  const reviewHtml = state.session.map((q, i) => {
    const correct = isCorrect(state, i);
    if (correct && state.mode === 'exam') return '';
    if (correct && state.mode === 'practice') return '';
    const sel = state.selections[i];
    const selText = sel.length ? sel.map((idx) => q.options[idx]).join(', ') : '(no answer)';
    const ansText = q.answer.map((idx) => q.options[idx]).join(', ');
    return `
      <div class="review-item">
        <div class="q-text">Q${i + 1}. ${escapeHtml(q.q)}</div>
        <div class="answer-line wrong">Your answer: ${escapeHtml(selText)}</div>
        <div class="answer-line right">Correct answer: ${escapeHtml(ansText)}</div>
        ${q.explanation ? `<div class="explanation">${escapeHtml(q.explanation)}</div>` : ''}
      </div>`;
  }).join('');

  const missedCount = state.session.filter((_, i) => !isCorrect(state, i)).length;

  appEl.innerHTML = `
    <div class="score-badge ${badgeClass}">
      <div class="pct">${r.pct}%</div>
      ${passFailHtml}
      <div class="sub">${r.correctCount} / ${r.total} correct${state.mode === 'exam' ? ` &middot; ${formatTime(r.elapsedMs)}` : ''}</div>
    </div>
    ${missedCount > 0 ? '<button class="btn btn-primary" id="retryWrongBtn">Retry wrong only</button>' : ''}
    <button class="btn" id="doneBtn">Back to home</button>
    ${missedCount > 0 ? `<h3>Missed questions (${missedCount})</h3>${reviewHtml}` : '<p class="mode-desc">All correct, nice work.</p>'}
  `;

  const retryBtn = document.getElementById('retryWrongBtn');
  if (retryBtn) retryBtn.addEventListener('click', startWrongOnly);
  document.getElementById('doneBtn').addEventListener('click', goHome);
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

document.addEventListener('keydown', (e) => {
  if (state.view !== 'question') return;
  const i = state.index;
  const q = state.session[i];
  const revealed = state.mode === 'practice' && state.revealed[i];

  if (!revealed && /^[1-9]$/.test(e.key)) {
    const optIndex = parseInt(e.key, 10) - 1;
    if (optIndex < q.options.length) toggleOption(i, optIndex);
  } else if (e.key === 'Enter') {
    const actionBtn = document.getElementById('actionBtn');
    if (actionBtn && !actionBtn.disabled) actionBtn.click();
  }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('SW registration failed', err));
  });
}

loadBanks().then(render);
