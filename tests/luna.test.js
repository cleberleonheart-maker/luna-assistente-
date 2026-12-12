const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const appjs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function createApp(seed) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', () => {});
  const dom = new JSDOM(html, {
    url: 'http://localhost/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole
  });
  const { window } = dom;
  window.fetch = () => Promise.reject(new Error('offline'));
  window.Element.prototype.scrollTo = function() {};
  window.confirm = () => true;
  window.prompt = () => null;
  window.addEventListener('error', () => {});
  if (seed) window.localStorage.setItem('luna_assistente_v1', JSON.stringify(seed));
  window.eval(appjs);
  return window;
}

const getState = (w) => JSON.parse(w.localStorage.getItem('luna_assistente_v1') || '{}');

async function ask(w, text) {
  const input = w.document.querySelector('#chatInput');
  const delay = 450 + Math.min(text.length * 8, 900);
  input.value = text;
  w.document.querySelector('#sendBtn').click();
  await sleep(delay + 200);
  const bubbles = w.document.querySelectorAll('#chatMessages .message.bot .msg-bubble');
  const last = bubbles[bubbles.length - 1];
  return last ? last.textContent : '';
}

async function ready(t, seed) {
  const w = createApp(seed);
  if (t && typeof t.after === 'function') t.after(() => w.close());
  await sleep(300);
  const skip = w.document.querySelector('#onboardingSkipBtn');
  if (skip) skip.click();
  await sleep(50);
  return w;
}

test('comandos do chat criam anotações e tarefas', async (t) => {
  const w = await ready(t);
  let r = await ask(w, 'anotar comprar leite');
  assert.match(r, /Anotado/);
  assert.ok(getState(w).notes.some((n) => n.text.includes('comprar leite')));

  r = await ask(w, 'anote comprar pão');
  assert.ok(getState(w).notes.some((n) => n.text.includes('comprar pão')));

  r = await ask(w, 'tarefa estudar 30 minutos');
  assert.ok(getState(w).tasks.some((t) => t.text.includes('estudar 30 minutos')));
  assert.doesNotMatch(r, /conselho sobre estudos/);

  r = await ask(w, 'tarefa pagar conta amanhã alta prioridade');
  const task = getState(w).tasks.find((t) => t.text.includes('pagar conta'));
  assert.ok(task);
  assert.equal(task.priority, 'alta');
  assert.match(task.due, /^\d{4}-\d{2}-\d{2}$/);
});

test('comandos de lembrete, listagem e ajuda funcionam', async (t) => {
  const w = await ready(t);
  let r = await ask(w, 'lembrar amanhã às 8h de beber água');
  assert.match(r, /Lembrete criado/);
  assert.equal(getState(w).reminders.length, 1);

  r = await ask(w, 'tarefa revisar anotações');
  assert.match(r, /Tarefa adicionada/);

  r = await ask(w, 'mostrar minhas tarefas');
  assert.match(r, /tarefa\(s\) pendente\(s\)/);

  r = await ask(w, 'ajuda');
  assert.match(r, /Aqui vai o que eu posso fazer/);

  r = await ask(w, 'limpar conversa');
  assert.match(r, /Limpei a conversa/);
});

test('nome com acento e salvamento de conselho em favoritos', async (t) => {
  const w = await ready(t);
  let r = await ask(w, 'meu nome é Ana');
  assert.match(r, /Prazer, Ana/);
  assert.equal(getState(w).settings.userName, 'Ana');

  await ask(w, 'me dê um conselho sobre amor');
  r = await ask(w, 'salvar esse conselho');
  assert.match(r, /salvei esse conselho/);
  assert.equal(getState(w).favorites.length, 1);
  assert.equal(getState(w).favorites[0].category, 'amor');
});

test('detecção de humor respeita negação', async (t) => {
  const w = await ready(t);
  let r = await ask(w, 'não estou bem');
  assert.doesNotMatch(r, /Que bom saber/);
  r = await ask(w, 'não estou triste');
  assert.doesNotMatch(r, /sinto muito que você esteja/);
  r = await ask(w, 'estou bem');
  assert.match(r, /Que bom saber/);
  r = await ask(w, 'estou triste');
  assert.match(r, /sinto muito que você esteja/);
});

test('conselho aleatório mostra tema compatível com o texto', async (t) => {
  const w = await ready(t);
  const src = appjs.match(/const ADVICE = (\{[\s\S]*?\n  \});/);
  const ADVICE = eval('(' + src[1] + ')');
  const labels = eval('(' + appjs.match(/const CATEGORY_LABELS = (\{[\s\S]*?\n  \});/)[1] + ')');
  const doc = w.document;
  for (let i = 0; i < 100; i++) {
    doc.querySelector('#randomAdviceBtn').click();
    const text = doc.querySelector('#adviceDisplay').textContent.replace(/^"|"$/g, '');
    const label = doc.querySelector('#adviceMeta').textContent.replace('Tema: ', '');
    const key = Object.keys(labels).find((k) => labels[k] === label);
    assert.ok(ADVICE[key], `tema desconhecido: ${label}`);
    assert.ok(ADVICE[key].includes(text), `texto fora do tema ${label}: ${text}`);
  }
});

test('envio concorrente não duplica mensagens nem indicadores', async (t) => {
  const w = await ready(t);
  const doc = w.document;
  const before = doc.querySelectorAll('#chatMessages .message.user').length;
  doc.querySelector('#chatInput').value = 'primeira';
  doc.querySelector('#sendBtn').click();
  doc.querySelector('#chatInput').value = 'segunda';
  doc.querySelector('#sendBtn').click();
  await sleep(1500);
  assert.equal(doc.querySelectorAll('#chatMessages .message.user').length - before, 1);
  assert.equal(doc.querySelectorAll('.typing-indicator').length, 0);
});

test('backup importado não injeta HTML em ids, prazos ou textos', async (t) => {
  const hostile = '</span><img src=x onerror=alert(1)><span>';
  const w = await ready(t, {
    settings: { userName: 'Ana', onboarded: true },
    messages: [], notes: [], moods: [], favorites: [], reminders: [],
    tasks: [{ id: 't1', text: 'tarefa', done: false, time: new Date().toISOString(), priority: 'media', due: hostile }],
    favorites: [{ id: hostile, text: 'fav', category: 'vida', time: new Date().toISOString() }],
    dailyAdvice: { date: '', text: '', category: '' }
  });
  const doc = w.document;
  doc.querySelector('.nav-item[data-view="tasks"]').click();
  await sleep(80);
  assert.equal(doc.querySelectorAll('#tasksList img').length, 0);
  doc.querySelector('.nav-item[data-view="advice"]').click();
  await sleep(80);
  assert.equal(doc.querySelectorAll('#favoritesList img').length, 0);
  const favBtn = doc.querySelector('#favoritesList .favorite-remove');
  assert.ok(favBtn);
  assert.equal(favBtn.getAttribute('onmouseover'), null);
});

test('lembrete mantém a data ao reabrir o app', async (t) => {
  const day = new Date().toISOString().slice(0, 10);
  const w = await ready(t, {
    settings: { userName: 'Ana', onboarded: true },
    messages: [], notes: [], tasks: [], moods: [], favorites: [],
    reminders: [{ id: 'r1', enabled: true, time: '08:00', text: 'beber água', date: day, lastFired: '' }],
    dailyAdvice: { date: '', text: '', category: '' }
  });
  assert.equal(getState(w).reminders[0].date, day);
});

test('resetar e importar dados aplicam tema, fonte e cor de destaque', async (t) => {
  const w = await ready(t, {
    settings: { userName: 'Ana', tone: 'amigavel', theme: 'dark', tts: false, zodiac: '', fontSize: 'large', accent: 'azul', onboarded: true },
    messages: [], notes: [], tasks: [], moods: [], favorites: [], reminders: [],
    dailyAdvice: { date: '', text: '', category: '' }
  });
  const doc = w.document;
  doc.querySelector('.nav-item[data-view="settings"]').click();
  await sleep(60);
  assert.ok(doc.body.classList.contains('font-large'));
  assert.ok(doc.body.classList.contains('accent-azul'));

  doc.querySelector('#resetDataBtn').click();
  await sleep(120);
  assert.equal(doc.body.classList.contains('font-large'), false);
  assert.equal(doc.body.classList.contains('accent-azul'), false);
});

test('service worker: avisa nova versão e aplica atualização ao tocar', async (t) => {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', () => {});
  const dom = new JSDOM(html, {
    url: 'http://localhost/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole
  });
  const { window } = dom;
  t.after(() => window.close());

  const listeners = {};
  let updateCalls = 0;
  const worker = {
    state: 'installing',
    messages: [],
    postMessage(msg) { this.messages.push(msg); },
    addEventListener(type, cb) { this._cb = cb; }
  };
  const reg = {
    waiting: null,
    installing: null,
    update() { updateCalls++; return Promise.resolve(); },
    addEventListener(type, cb) { listeners[type] = cb; }
  };

  Object.defineProperty(window.navigator, 'serviceWorker', {
    configurable: true,
    value: {
      controller: {},
      register() { return Promise.resolve(reg); },
      addEventListener() {}
    }
  });

  window.fetch = () => Promise.reject(new Error('offline'));
  window.Element.prototype.scrollTo = function() {};
  window.eval(appjs);
  window.dispatchEvent(new window.Event('load'));
  await sleep(150);

  assert.ok(updateCalls > 0, 'deve checar atualização do service worker ao abrir');

  reg.installing = worker;
  listeners.updatefound();
  worker.state = 'installed';
  worker._cb();
  await sleep(50);

  const toast = window.document.querySelector('#toast');
  assert.match(toast.textContent, /Nova versão disponível/);
  assert.ok(toast.classList.contains('actionable'));

  toast.click();
  await sleep(50);
  assert.equal(worker.messages[0].type, 'SKIP_WAITING');
  assert.equal(toast.classList.contains('actionable'), false);
});

test('interface: notas, tarefas, humor, horóscopo e configurações', async (t) => {
  const w = await ready(t);
  const doc = w.document;
  for (const view of ['advice', 'notes', 'tasks', 'mood', 'horoscope', 'settings', 'chat']) {
    doc.querySelector(`.nav-item[data-view="${view}"]`).click();
    await sleep(50);
    assert.equal(doc.querySelector('.view.active').id, `view-${view}`);
  }

  doc.querySelector('.nav-item[data-view="notes"]').click();
  doc.querySelector('#noteInput').value = 'comprar leite #casa';
  doc.querySelector('#addNoteBtn').click();
  await sleep(80);
  assert.equal(doc.querySelectorAll('#notesList .note-card').length, 1);
  doc.querySelector('#notesList [data-action="pin"]').click();
  await sleep(80);
  assert.ok(doc.querySelector('#notesList .note-card.pinned'));

  doc.querySelector('.nav-item[data-view="tasks"]').click();
  doc.querySelector('#taskInput').value = 'pagar conta';
  doc.querySelector('#taskPrioritySelect').value = 'alta';
  doc.querySelector('#addTaskBtn').click();
  await sleep(80);
  assert.equal(doc.querySelectorAll('#tasksList .task-item').length, 1);
  doc.querySelector('#tasksList .task-check').click();
  await sleep(80);
  assert.ok(doc.querySelector('#tasksList .task-item.done'));

  doc.querySelector('.nav-item[data-view="mood"]').click();
  doc.querySelector('.mood-card[data-mood="ansioso"]').click();
  await sleep(80);
  assert.equal(doc.querySelectorAll('#moodHistory .mood-history-item').length, 1);
  assert.ok(doc.querySelector('#moodChart').children.length > 0);

  doc.querySelector('.nav-item[data-view="horoscope"]').click();
  doc.querySelector('.zodiac-card[data-sign="cancer"]').click();
  await sleep(80);
  assert.match(doc.querySelector('#horoscopeMeta').textContent, /Câncer/);

  doc.querySelector('.nav-item[data-view="advice"]').click();
  doc.querySelector('.category-card[data-category="saude"]').click();
  await sleep(80);
  assert.equal(doc.querySelector('#adviceMeta').textContent, 'Tema: Saúde');
  doc.querySelector('#saveFavBtn').click();
  await sleep(80);
  assert.equal(doc.querySelectorAll('#favoritesList .favorite-item').length, 1);

  doc.querySelector('.nav-item[data-view="settings"]').click();
  doc.querySelector('#userNameInput').value = 'Júlia';
  doc.querySelector('#themeSelect').value = 'light';
  doc.querySelector('#saveSettingsBtn').click();
  await sleep(80);
  assert.equal(getState(w).settings.userName, 'Júlia');
  assert.ok(doc.body.classList.contains('light'));
});

test('backup automático local cria, restaura e exclui pontos de restauração', async (t) => {
  const w = await ready(t);
  const doc = w.document;
  doc.querySelector('.nav-item[data-view="notes"]').click();
  doc.querySelector('#noteInput').value = 'nota importante';
  doc.querySelector('#addNoteBtn').click();
  await sleep(80);

  doc.querySelector('.nav-item[data-view="settings"]').click();
  await sleep(60);
  doc.querySelector('#createSnapshotBtn').click();
  await sleep(80);

  let state = getState(w);
  assert.ok(Array.isArray(state.autoBackups));
  assert.ok(state.autoBackups.length >= 1, 'deve existir um ponto de restauração');
  assert.equal(doc.querySelectorAll('#autoBackupsList .backup-item').length, state.autoBackups.length);

  // apaga a nota e restaura o ponto criado
  doc.querySelector('.nav-item[data-view="notes"]').click();
  await sleep(60);
  doc.querySelector('#notesList [data-action="delete"]').click();
  await sleep(80);
  assert.equal(getState(w).notes.length, 0);

  doc.querySelector('.nav-item[data-view="settings"]').click();
  await sleep(60);
  doc.querySelector('#autoBackupsList [data-action="restore"]').click();
  await sleep(150);
  state = getState(w);
  assert.ok(state.notes.some((n) => n.text.includes('nota importante')), 'nota deve voltar após restaurar');

  // exclui o ponto de restauração
  const before = state.autoBackups.length;
  doc.querySelector('#autoBackupsList [data-action="delete"]').click();
  await sleep(80);
  assert.equal(getState(w).autoBackups.length, before - 1);
});

test('tags personalizadas: criar, renomear, excluir e filtrar notas e tarefas', async (t) => {
  const w = await ready(t);
  const doc = w.document;
  w.prompt = () => 'carreira';

  doc.querySelector('.nav-item[data-view="settings"]').click();
  await sleep(60);
  doc.querySelector('#newTagInput').value = 'trabalho';
  doc.querySelector('#addCustomTagBtn').click();
  await sleep(80);
  assert.ok(getState(w).customTags.includes('trabalho'));

  // renomear
  doc.querySelector('#customTagsList [data-action="rename"]').click();
  await sleep(80);
  assert.ok(getState(w).customTags.includes('carreira'));
  assert.ok(!getState(w).customTags.includes('trabalho'));

  // nota com tag
  doc.querySelector('.nav-item[data-view="notes"]').click();
  await sleep(60);
  doc.querySelector('#noteInput').value = 'reunião #carreira';
  doc.querySelector('#addNoteBtn').click();
  await sleep(80);
  assert.equal(doc.querySelectorAll('#notesList .note-card').length, 1);
  assert.ok(doc.querySelectorAll('#notesList .note-tag').length >= 1);

  // filtro por tag nas notas
  const noteTagFilter = doc.querySelector('#noteTagFilterSelect');
  assert.ok([...noteTagFilter.options].some((o) => o.value === 'carreira'));
  noteTagFilter.value = 'carreira';
  noteTagFilter.dispatchEvent(new w.Event('change'));
  await sleep(50);
  assert.equal(doc.querySelectorAll('#notesList .note-card').length, 1);
  noteTagFilter.value = '';
  noteTagFilter.dispatchEvent(new w.Event('change'));

  // tarefa com tag
  doc.querySelector('.nav-item[data-view="tasks"]').click();
  await sleep(60);
  doc.querySelector('#taskInput').value = 'relatório';
  doc.querySelector('#taskTagsInput').value = 'carreira';
  doc.querySelector('#addTaskBtn').click();
  await sleep(80);
  assert.ok(doc.querySelector('#tasksList .task-tag'));
  const taskTagFilter = doc.querySelector('#taskTagFilterSelect');
  taskTagFilter.value = 'carreira';
  taskTagFilter.dispatchEvent(new w.Event('change'));
  await sleep(50);
  assert.equal(doc.querySelectorAll('#tasksList .task-item').length, 1);

  // excluir tag remove das notas e tarefas
  doc.querySelector('.nav-item[data-view="settings"]').click();
  await sleep(60);
  doc.querySelector('#customTagsList [data-action="delete"]').click();
  await sleep(80);
  const state = getState(w);
  assert.ok(!state.customTags.includes('carreira'));
  assert.equal(state.notes.find((n) => n.text.includes('reunião')).tags.length, 0);
  assert.equal(state.tasks.find((t) => t.text.includes('relatório')).tags.length, 0);
});

test('chat cria tags, lista backups e cria lembrete com data em linguagem natural', async (t) => {
  const w = await ready(t);
  let r = await ask(w, 'criar tag saude');
  assert.match(r, /criada/i);
  assert.ok(getState(w).customTags.includes('saude'));

  r = await ask(w, 'minhas tags');
  assert.match(r, /saude/);

  r = await ask(w, 'meus backups');
  assert.match(r, /restaura/i);

  r = await ask(w, 'lembrar amanhã às 8h de beber água');
  assert.match(r, /Lembrete criado/);
  const rem = getState(w).reminders[0];
  assert.equal(rem.time, '08:00');
  assert.equal(rem.text, 'beber água');
  // "amanhã" é a data local do aparelho (não a UTC) — evita teste frágil por horário
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const localDay = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  assert.equal(rem.date, localDay);
});

test('chat indica música de alto astral aleatória', async (t) => {
  const w = await ready(t);
  const r = await ask(w, 'indique uma música de alto astral');
  assert.match(r, /🎵/);
  assert.match(r, /—\s/); // "Título — Artista"
  assert.match(r, /alto astral|mpb|soul|samba|pagode|bossa|tropical|brasil|sertanejo|forro|pop/i);
});

test('chat responde "música do dia" com a mesma música o dia todo', async (t) => {
  const w = await ready(t);
  const r1 = await ask(w, 'música do dia');
  assert.match(r1, /Música do dia/);
  const r2 = await ask(w, 'música do dia');
  assert.equal(r2.trim(), r1.trim(), 'a música do dia deve ser estável');
});

test('chat indica música a partir de pedidos genéricos', async (t) => {
  const w = await ready(t);
  for (const frase of ['indique uma música', 'recomenda uma música', 'toca uma música']) {
    const r = await ask(w, frase);
    assert.match(r, /🎵/, `deveria responder com música para: ${frase}`);
  }
});

test('chat entende vários jeitos de pedir música', async (t) => {
  const w = await ready(t);
  const frases = [
    'música',
    'musica',
    'música alegre',
    'canção alegre',
    'alto astral',
    'me indica uma música de alto astral por favor',
    'qual música você indica hoje',
    'toca um som animado'
  ];
  for (const frase of frases) {
    const r = await ask(w, frase);
    assert.match(r, /🎵/, `deveria responder com música para: "${frase}"`);
  }
});

test('os atalhos do chat incluem as opções de música', async (t) => {
  const w = await ready(t);
  const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const chips = [...w.document.querySelectorAll('#suggestions .chip')].map((c) => norm(c.dataset.msg || ''));
  assert.ok(chips.some((c) => /musica/.test(c)), 'deve existir um atalho de música');
  assert.ok(chips.some((c) => /musica do dia/.test(c)), 'deve existir o atalho "música do dia"');
});

test('a ajuda do chat lista o comando de música', async (t) => {
  const w = await ready(t);
  const r = await ask(w, 'ajuda');
  assert.match(r, /música/i);
  assert.match(r, /música do dia/i);
});
