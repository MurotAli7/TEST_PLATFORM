const qs = (selector) => document.querySelector(selector);

const rolePanel = qs('#rolePanel');
const adminLoginPanel = qs('#adminLoginPanel');
const adminPanel = qs('#adminPanel');
const userPanel = qs('#userPanel');
const roleAdmin = qs('#roleAdmin');
const roleUser = qs('#roleUser');

const adminLoginForm = qs('#adminLoginForm');
const adminUsername = qs('#adminUsername');
const adminPassword = qs('#adminPassword');
const loginMessage = qs('#loginMessage');
const logoutAdmin = qs('#logoutAdmin');

const testsList = qs('#testsList');
const attemptsResult = qs('#attemptsResult');
const newTestBtn = qs('#newTestBtn');
const testForm = qs('#testForm');
const formTitle = qs('#formTitle');
const manualTitle = qs('#manualTitle');
const manualTimeMinutes = qs('#manualTimeMinutes');
const manualShuffle = qs('#manualShuffle');
const manualStatus = qs('#manualStatus');
const manualQuestions = qs('#manualQuestions');
const addQuestionBtn = qs('#addQuestionBtn');
const saveTestBtn = qs('#saveTestBtn');

const userInfo = qs('#userInfo');
const userNameForm = qs('#userNameForm');
const userNameInput = qs('#userNameInput');
const userNameSave = qs('#userNameSave');
const changeUserName = qs('#changeUserName');
const publishedList = qs('#publishedList');
const userAttempts = qs('#userAttempts');
const testPlayArea = qs('#testPlayArea');

let adminToken = localStorage.getItem('adminToken') || '';
let selectedTestId = null;
let activeTest = null;
let activeAnswers = {};
let activeQuestionIndex = 0;
let startedAt = 0;
let timerInterval = null;
let isSubmitting = false;

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function showPanel(panel) {
  [rolePanel, adminLoginPanel, adminPanel, userPanel].forEach(item => {
    item.style.display = item === panel ? 'block' : 'none';
  });
}

function authHeaders(json = true) {
  const headers = {};
  if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
  if (json) headers['Content-Type'] = 'application/json';
  return headers;
}

function setAdminToken(token) {
  adminToken = token || '';
  if (adminToken) localStorage.setItem('adminToken', adminToken);
  else localStorage.removeItem('adminToken');
}

async function readJson(res) {
  try {
    return await res.json();
  } catch (err) {
    return {};
  }
}

function handleAuthError(res, data) {
  if (res.status === 401 || res.status === 403) {
    setAdminToken('');
    showPanel(adminLoginPanel);
    loginMessage.textContent = data.error || 'Sessiya tugagan. Qayta kiring.';
    return true;
  }
  return false;
}

function formatTime(seconds) {
  const value = Math.max(0, Number.parseInt(seconds, 10) || 0);
  const min = Math.floor(value / 60);
  const sec = value % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function isAnswered(index) {
  return Array.isArray(activeAnswers[index]) && activeAnswers[index].length > 0;
}

function clearTestForm() {
  selectedTestId = null;
  formTitle.textContent = 'Yangi test';
  manualTitle.value = '';
  manualTimeMinutes.value = '30';
  manualShuffle.checked = false;
  manualStatus.value = 'draft';
  manualQuestions.innerHTML = '';
  manualQuestions.appendChild(createQuestionEditor());
  renumberQuestionEditors();
}

function createQuestionEditor(question = {}) {
  const container = document.createElement('div');
  container.className = 'question-editor';
  container.innerHTML = `
    <div class="question-editor-head">
      <strong class="question-number"></strong>
      <button class="btn secondary small remove-q" type="button">O'chirish</button>
    </div>
    <label>Savol matni
      <textarea class="mq-question" rows="3">${escapeHtml(question.question || '')}</textarea>
    </label>
    <div class="mq-options"></div>
    <label>Izoh (natijada ko'rinadi)
      <input class="mq-explanation" value="${escapeHtml(question.explanation || '')}" />
    </label>
    <div class="actions-row">
      <button class="btn secondary small add-opt" type="button">Variant qo'shish</button>
    </div>
  `;

  const opts = container.querySelector('.mq-options');

  function addOption(text = '', isCorrect = false) {
    const row = document.createElement('div');
    row.className = 'option-row';
    row.innerHTML = `
      <label class="inline-label">
        <input type="checkbox" class="mq-correct" ${isCorrect ? 'checked' : ''} />
        <input class="mq-opt" value="${escapeHtml(text)}" />
      </label>
    `;
    opts.appendChild(row);
  }

  const options = Array.isArray(question.options) && question.options.length ? question.options : ['Variant 1', 'Variant 2'];
  options.forEach((option, index) => addOption(option, Array.isArray(question.correct) && question.correct.includes(index)));

  container.querySelector('.add-opt').onclick = () => addOption('');
  container.querySelector('.remove-q').onclick = () => {
    container.remove();
    renumberQuestionEditors();
  };

  renumberQuestionEditors();
  return container;
}

function renumberQuestionEditors() {
  manualQuestions.querySelectorAll('.question-editor').forEach((node, index) => {
    const label = node.querySelector('.question-number');
    if (label) label.textContent = `${index + 1}-savol`;
  });
}

function getFormQuestions() {
  return Array.from(manualQuestions.querySelectorAll('.question-editor')).map(node => {
    const question = node.querySelector('.mq-question').value.trim();
    const explanation = node.querySelector('.mq-explanation').value.trim();
    const optionInputs = Array.from(node.querySelectorAll('.mq-opt'));
    const correctInputs = Array.from(node.querySelectorAll('.mq-correct'));
    const options = [];
    const correct = [];

    optionInputs.forEach((input, originalIndex) => {
      const value = input.value.trim();
      if (!value) return;
      const newIndex = options.length;
      options.push(value);
      if (correctInputs[originalIndex].checked) correct.push(newIndex);
    });

    return { question, options, correct, explanation };
  });
}

function fillTestForm(test) {
  selectedTestId = test.id;
  formTitle.textContent = 'Testni tahrirlash';
  manualTitle.value = test.title || '';
  manualTimeMinutes.value = String(Math.round((test.timeLimitSeconds || 0) / 60));
  manualShuffle.checked = !!test.shuffleOptions;
  manualStatus.value = test.status || 'draft';
  manualQuestions.innerHTML = '';
  (test.questions || []).forEach(question => manualQuestions.appendChild(createQuestionEditor(question)));
  if (!manualQuestions.children.length) manualQuestions.appendChild(createQuestionEditor());
  renumberQuestionEditors();
}

function renderAdminTests(tests) {
  testsList.innerHTML = '';

  if (!tests.length) {
    testsList.innerHTML = '<div class="muted">Hozircha test yo\'q.</div>';
    return;
  }

  tests.forEach(test => {
    const item = document.createElement('div');
    item.className = 'list-item';
    item.innerHTML = `
      <div class="list-title">
        <strong>${escapeHtml(test.title)}</strong>
        <span class="status">${escapeHtml(test.status || 'draft')}</span>
      </div>
      <div class="muted">${test.questionCount || 0} savol, vaqt: ${test.timeLimitSeconds ? formatTime(test.timeLimitSeconds) : 'cheklanmagan'}</div>
      <div class="actions-row">
        <button class="btn small" data-action="edit" data-id="${escapeHtml(test.id)}">Tahrirlash</button>
        <button class="btn small" data-action="publish" data-id="${escapeHtml(test.id)}">Publish</button>
        <button class="btn secondary small" data-action="attempts" data-id="${escapeHtml(test.id)}">Natijalar</button>
      </div>
    `;
    testsList.appendChild(item);
  });

  testsList.querySelectorAll('button').forEach(button => {
    button.onclick = async () => {
      const id = button.dataset.id;
      const action = button.dataset.action;
      if (action === 'edit') await loadTestForEdit(id);
      if (action === 'publish') await publishTest(id);
      if (action === 'attempts') await loadAdminAttempts(id);
    };
  });
}

async function loadAdminTests() {
  const res = await fetch('/api/tests', { headers: authHeaders(false) });
  const data = await readJson(res);
  if (!res.ok) {
    if (handleAuthError(res, data)) return;
    return alert('Xato: ' + (data.error || JSON.stringify(data)));
  }
  renderAdminTests(data.tests || []);
}

async function loadTestForEdit(id) {
  const res = await fetch(`/api/tests/${id}`, { headers: authHeaders(false) });
  const data = await readJson(res);
  if (!res.ok) {
    if (handleAuthError(res, data)) return;
    return alert('Xato: ' + (data.error || JSON.stringify(data)));
  }
  fillTestForm(data.test);
  testForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function publishTest(id) {
  const res = await fetch(`/api/tests/${id}/approve`, { method: 'POST', headers: authHeaders(false) });
  const data = await readJson(res);
  if (!res.ok) {
    if (handleAuthError(res, data)) return;
    return alert('Xato: ' + (data.error || JSON.stringify(data)));
  }
  await loadAdminTests();
}

async function loadAdminAttempts(id) {
  const res = await fetch(`/api/tests/${id}/attempts`, { headers: authHeaders(false) });
  const data = await readJson(res);
  if (!res.ok) {
    if (handleAuthError(res, data)) return;
    return alert('Xato: ' + (data.error || JSON.stringify(data)));
  }
  renderAttempts(attemptsResult, data.attempts || [], { mode: 'admin' });
}

function renderAttempts(container, attempts, { mode = 'user' } = {}) {
  container.innerHTML = attempts.length
    ? attempts.map(attempt => `
        <div class="result-row">
          <div><strong>${escapeHtml(mode === 'admin' ? (attempt.userName || 'Nomsiz') : (attempt.testTitle || attempt.testId || 'Test'))}</strong></div>
          <div>${attempt.score}% (${attempt.correctCount}/${attempt.total})</div>
          <div class="muted">${attempt.durationSeconds ? `Sarflangan vaqt: ${formatTime(attempt.durationSeconds)} · ` : ''}${new Date(attempt.createdAt).toLocaleString()}</div>
        </div>
      `).join('')
    : '<div class="muted">Natija yo\'q.</div>';
}

async function loadPublishedTests() {
  const res = await fetch('/api/tests');
  const data = await readJson(res);
  if (!res.ok) return alert('Xato: ' + (data.error || JSON.stringify(data)));

  const tests = data.tests || [];
  publishedList.innerHTML = tests.length
    ? tests.map(test => `
        <div class="list-item">
          <div class="list-title">
            <strong>${escapeHtml(test.title)}</strong>
            <span class="muted">${test.questionCount || 0} savol</span>
          </div>
          <div class="muted">Umumiy vaqt: ${test.timeLimitSeconds ? formatTime(test.timeLimitSeconds) : 'cheklanmagan'}</div>
          <button class="btn small" data-id="${escapeHtml(test.id)}">Boshlash</button>
        </div>
      `).join('')
    : '<div class="muted">Hozircha ochiq test yo\'q.</div>';

  publishedList.querySelectorAll('button').forEach(button => {
    button.onclick = () => startTest(button.dataset.id);
  });
}

async function loadUserAttempts() {
  const userName = localStorage.getItem('userName') || '';
  if (!userName) {
    userAttempts.innerHTML = '<div class="muted">Natijalarni ko\'rish uchun ismingizni kiriting.</div>';
    return;
  }

  const res = await fetch(`/api/attempts?userName=${encodeURIComponent(userName)}`);
  const data = await readJson(res);
  if (!res.ok) return alert('Xato: ' + (data.error || JSON.stringify(data)));
  renderAttempts(userAttempts, data.attempts || [], { mode: 'user' });
}

function shuffledOptions(question) {
  const options = (question.options || []).map((text, originalIndex) => ({ text, originalIndex }));
  if (!activeTest.shuffleOptions) return options;

  const copy = [...options];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function prepareRuntimeTest(test) {
  return {
    ...test,
    questions: (test.questions || []).map(question => ({
      ...question,
      runtimeOptions: shuffledOptions(question)
    }))
  };
}

function renderQuestionNavigator() {
  return `
    <div class="question-nav">
      ${activeTest.questions.map((question, index) => `
        <button type="button" class="nav-dot ${index === activeQuestionIndex ? 'current' : ''} ${isAnswered(index) ? 'answered' : 'unanswered'}" data-index="${index}">
          ${index + 1}
        </button>
      `).join('')}
    </div>
  `;
}

function renderActiveQuestion() {
  const question = activeTest.questions[activeQuestionIndex];
  const type = question.multiple ? 'checkbox' : 'radio';
  const selected = activeAnswers[activeQuestionIndex] || [];

  testPlayArea.innerHTML = `
    <div class="test-header">
      <div>
        <h3>${escapeHtml(activeTest.title)}</h3>
        <div class="muted">${activeQuestionIndex + 1}/${activeTest.questions.length} savol</div>
      </div>
      <div id="timer" class="timer"></div>
    </div>
    ${renderQuestionNavigator()}
    <div class="question">
      <div class="question-title"><strong>${activeQuestionIndex + 1}.</strong> ${escapeHtml(question.question)}</div>
      ${question.runtimeOptions.map(option => `
        <label class="answer-option">
          <input type="${type}" name="answer" value="${option.originalIndex}" ${selected.includes(option.originalIndex) ? 'checked' : ''} />
          <span>${escapeHtml(option.text)}</span>
        </label>
      `).join('')}
    </div>
    <div class="actions-row split">
      <button id="prevQuestion" class="btn secondary" type="button" ${activeQuestionIndex === 0 ? 'disabled' : ''}>Oldingi</button>
      <button id="nextQuestion" class="btn secondary" type="button" ${activeQuestionIndex === activeTest.questions.length - 1 ? 'disabled' : ''}>Keyingi</button>
      <button id="finishTest" class="btn" type="button">Yakunlash</button>
    </div>
  `;

  testPlayArea.querySelectorAll('.nav-dot').forEach(button => {
    button.onclick = () => {
      activeQuestionIndex = Number.parseInt(button.dataset.index, 10);
      renderActiveQuestion();
      updateTimer();
    };
  });

  testPlayArea.querySelectorAll('input[name="answer"]').forEach(input => {
    input.onchange = () => {
      const values = Array.from(testPlayArea.querySelectorAll('input[name="answer"]:checked'))
        .map(item => Number.parseInt(item.value, 10));
      activeAnswers[activeQuestionIndex] = values;
      renderActiveQuestion();
      updateTimer();
    };
  });

  qs('#prevQuestion').onclick = () => {
    if (activeQuestionIndex > 0) activeQuestionIndex--;
    renderActiveQuestion();
    updateTimer();
  };

  qs('#nextQuestion').onclick = () => {
    if (activeQuestionIndex < activeTest.questions.length - 1) activeQuestionIndex++;
    renderActiveQuestion();
    updateTimer();
  };

  qs('#finishTest').onclick = submitActiveTest;
  updateTimer();
}

function updateTimer() {
  const timer = qs('#timer');
  if (!timer || !activeTest) return;
  const limit = activeTest.timeLimitSeconds || 0;
  if (!limit) {
    timer.textContent = 'Vaqt cheklanmagan';
    return;
  }

  const elapsed = Math.floor((Date.now() - startedAt) / 1000);
  const remaining = Math.max(0, limit - elapsed);
  timer.textContent = `Qolgan vaqt: ${formatTime(remaining)}`;
  if (remaining <= 0) submitActiveTest();
}

async function startTest(id) {
  const userName = localStorage.getItem('userName') || '';
  if (!userName) return alert('Avval ismingizni kiriting.');

  const res = await fetch(`/api/tests/${id}`);
  const data = await readJson(res);
  if (!res.ok) return alert('Xato: ' + (data.error || JSON.stringify(data)));

  activeTest = prepareRuntimeTest(data.test);
  activeAnswers = {};
  activeQuestionIndex = 0;
  isSubmitting = false;
  startedAt = Date.now();
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(updateTimer, 1000);
  renderActiveQuestion();
}

function renderResult(result) {
  if (timerInterval) clearInterval(timerInterval);

  const rows = (result.details || []).map(detail => {
    const question = activeTest.questions[detail.index] || {};
    const options = question.options || [];
    const given = (detail.given || []).map(i => options[i]).filter(Boolean).join(', ') || '-';
    const correct = (detail.correct || []).map(i => options[i]).filter(Boolean).join(', ') || '-';

    return `
      <div class="result-row ${detail.ok ? 'ok' : 'bad'}">
        <div><strong>${detail.index + 1}-savol:</strong> ${detail.ok ? 'To\'g\'ri' : 'Xato'}</div>
        <div class="muted">Siz belgilagan: ${escapeHtml(given)}</div>
        <div class="muted">To'g'ri javob: ${escapeHtml(correct)}</div>
        ${detail.explanation ? `<div>${escapeHtml(detail.explanation)}</div>` : ''}
      </div>
    `;
  }).join('');

  testPlayArea.innerHTML = `
    <div class="score-box">
      <h3>Natija: ${result.score}%</h3>
      <div>${result.correctCount}/${result.total} ta to'g'ri javob</div>
      <div class="muted">Sarflangan vaqt: ${formatTime(Math.floor((Date.now() - startedAt) / 1000))}</div>
    </div>
    ${rows}
  `;
}

async function submitActiveTest() {
  if (!activeTest || isSubmitting) return;
  isSubmitting = true;
  if (timerInterval) clearInterval(timerInterval);

  const userName = localStorage.getItem('userName') || '';
  const durationSeconds = Math.floor((Date.now() - startedAt) / 1000);
  const res = await fetch(`/api/tests/${activeTest.id}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName, answers: activeAnswers, durationSeconds })
  });
  const data = await readJson(res);
  if (!res.ok) {
    isSubmitting = false;
    return alert('Xato: ' + (data.error || JSON.stringify(data)));
  }

  renderResult(data);
  await loadUserAttempts();
}

roleAdmin.onclick = () => showPanel(adminLoginPanel);

roleUser.onclick = async () => {
  const userName = localStorage.getItem('userName') || '';
  if (userName) {
    userInfo.textContent = `Salom, ${userName}!`;
    userNameForm.style.display = 'none';
    showPanel(userPanel);
    await loadPublishedTests();
    await loadUserAttempts();
  } else {
    userInfo.textContent = '';
    userNameForm.style.display = 'block';
    showPanel(userPanel);
    publishedList.innerHTML = '';
    userAttempts.innerHTML = '';
    testPlayArea.innerHTML = '';
  }
};

adminLoginForm.onsubmit = async (event) => {
  event.preventDefault();
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminUsername.value.trim(), password: adminPassword.value })
  });
  const data = await readJson(res);

  if (!res.ok) {
    loginMessage.textContent = "Login yoki parol noto'g'ri.";
    return;
  }

  setAdminToken(data.token);
  loginMessage.textContent = '';
  showPanel(adminPanel);
  clearTestForm();
  await loadAdminTests();
};

logoutAdmin.onclick = () => {
  setAdminToken('');
  showPanel(rolePanel);
};

newTestBtn.onclick = clearTestForm;

addQuestionBtn.onclick = () => {
  manualQuestions.appendChild(createQuestionEditor());
  renumberQuestionEditors();
};

testForm.onsubmit = async (event) => {
  event.preventDefault();
  const payload = {
    title: manualTitle.value.trim(),
    timeLimitSeconds: (Number.parseInt(manualTimeMinutes.value, 10) || 0) * 60,
    shuffleOptions: manualShuffle.checked,
    status: manualStatus.value,
    questions: getFormQuestions()
  };

  const url = selectedTestId ? `/api/tests/${selectedTestId}` : '/api/tests';
  const method = selectedTestId ? 'PUT' : 'POST';
  const res = await fetch(url, {
    method,
    headers: authHeaders(),
    body: JSON.stringify(payload)
  });
  const data = await readJson(res);

  if (!res.ok) {
    if (handleAuthError(res, data)) return;
    return alert('Xato: ' + (data.error || JSON.stringify(data)));
  }

  fillTestForm(data.test);
  await loadAdminTests();
  alert('Saqlandi');
};

userNameSave.onclick = async () => {
  const name = userNameInput.value.trim();
  if (!name) return alert('Iltimos ism yozing.');
  localStorage.setItem('userName', name);
  userInfo.textContent = `Salom, ${name}!`;
  userNameForm.style.display = 'none';
  await loadPublishedTests();
  await loadUserAttempts();
};

changeUserName.onclick = () => {
  localStorage.removeItem('userName');
  userInfo.textContent = '';
  userNameInput.value = '';
  userNameForm.style.display = 'block';
  publishedList.innerHTML = '';
  userAttempts.innerHTML = '';
  testPlayArea.innerHTML = '';
};

if (adminToken) {
  showPanel(adminPanel);
  clearTestForm();
  loadAdminTests();
} else {
  showPanel(rolePanel);
}
