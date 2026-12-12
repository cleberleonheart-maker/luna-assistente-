/* ==========================================
   LUNA - Assistente Virtual
   Funciona offline, dados salvos no localStorage
   ========================================== */

(() => {
  'use strict';

  const APP_VERSION = '1.6.1';
  const REPO_RELEASES_URL = 'https://github.com/cleberleonheart-maker/luna-assistente-/releases';
  const LATEST_RELEASE_API = 'https://api.github.com/repos/cleberleonheart-maker/luna-assistente-/releases/latest';

  // ---------- Utilities ----------
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const nowISO = () => new Date().toISOString();
  const escapeHtml = (str) => String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const formatDateTime = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const formatTime = (date = new Date()) => {
    return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  };

  const formatDateLong = (date = new Date()) => {
    return date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  };

  const dayKey = (date = new Date()) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  const normalize = (str) => String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const hasKeyword = (text, key) => {
    const idx = text.indexOf(key);
    if (idx === -1) return false;
    const before = idx === 0 ? ' ' : text[idx - 1];
    const after = idx + key.length >= text.length ? ' ' : text[idx + key.length];
    return !/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after);
  };

  // ---------- Storage ----------
  const STORAGE_KEY = 'luna_assistente_v1';

  const defaultState = () => ({
    settings: {
      userName: '',
      tone: 'amigavel', // amigavel | direta | motivacional
      theme: 'dark',
      tts: false,
      zodiac: '',
      fontSize: 'normal', // small | normal | large
      accent: 'roxo', // roxo | azul | verde | rosa
      notificationsEnabled: false,
      pushEnabled: false,
      pushDeviceId: '',
      pushEndpoint: '',
      onboarded: false,
      autoBackupEnabled: true,
      backupReminderEnabled: true,
      backupReminderIntervalDays: 7,
      lastExportAt: '',
      lastExportReminderAt: '',
      lastAutoBackupAt: '',
      // legacy (kept for migration)
      reminderEnabled: false,
      reminderTime: '09:00',
      reminderText: 'Hora de cuidar de você. Veja suas tarefas e respire um pouco.'
    },
    messages: [],
    notes: [],
    tasks: [],
    moods: [],
    favorites: [],
    dailyAdvice: { date: '', text: '', category: '' },
    reminders: [],
    reminderLastFired: '',
    customTags: [],
    autoBackups: []
  });

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const base = defaultState();
      const merged = { ...base, ...parsed, settings: { ...base.settings, ...(parsed.settings || {}) } };

      // Migrate notes
      merged.notes = Array.isArray(merged.notes) ? merged.notes.map(n => ({
        id: n.id || uid(),
        text: n.text || '',
        time: n.time || nowISO(),
        pinned: !!n.pinned,
        color: n.color || 'default',
        tags: Array.isArray(n.tags) ? n.tags : extractTags(n.text || '')
      })) : [];

      // Migrate tasks
      merged.tasks = Array.isArray(merged.tasks) ? merged.tasks.map(t => ({
        id: t.id || uid(),
        text: t.text || '',
        done: !!t.done,
        time: t.time || nowISO(),
        priority: t.priority || 'media',
        due: t.due || '',
        tags: Array.isArray(t.tags) ? t.tags : []
      })) : [];

      // Migrate reminders (from legacy single reminder)
      if (!Array.isArray(merged.reminders)) merged.reminders = [];
      if (!merged.reminders.length && merged.settings && merged.settings.reminderEnabled) {
        merged.reminders.push({
          id: uid(),
          enabled: true,
          time: merged.settings.reminderTime || '09:00',
          text: merged.settings.reminderText || 'Hora de cuidar de você.',
          lastFired: merged.reminderLastFired || ''
        });
      }
      merged.reminders = merged.reminders.map(r => ({
        id: r.id || uid(),
        enabled: r.enabled !== false,
        time: r.time || '09:00',
        text: r.text || 'Lembrete da Luna',
        date: r.date || '',
        createdAt: r.createdAt || '',
        lastFired: r.lastFired || ''
      }));

      // Migrate moods
      merged.moods = Array.isArray(merged.moods) ? merged.moods : [];
      merged.favorites = Array.isArray(merged.favorites) ? merged.favorites : [];
      merged.messages = Array.isArray(merged.messages) ? merged.messages : [];
      merged.customTags = Array.isArray(merged.customTags) ? normalizeTagsInput(merged.customTags.join(',')) : [];
      merged.autoBackups = Array.isArray(merged.autoBackups) ? merged.autoBackups.slice(0, 10) : [];

      // derive custom tags from existing data if empty
      if (!merged.customTags.length) {
        const derived = [];
        merged.notes.forEach(n => (n.tags||[]).forEach(t => derived.push(t)));
        merged.tasks.forEach(t => (t.tags||[]).forEach(t => derived.push(t)));
        merged.customTags = normalizeTagsInput(derived.join(','));
      }

      // onboarding: if user already has data/name, don't force
      if (merged.settings.onboarded === false) {
        const hasData = merged.settings.userName || merged.messages.length || merged.notes.length || merged.tasks.length || merged.moods.length;
        if (hasData) merged.settings.onboarded = true;
      }

      return merged;
    } catch (e) {
      return defaultState();
    }
  }

  function extractTags(text) {
    const tags = [];
    const re = /#([\p{L}\p{N}_-]{2,20})/gu;
    let m;
    while ((m = re.exec(String(text || '')))) tags.push(m[1].toLowerCase());
    return Array.from(new Set(tags)).slice(0, 8);
  }

  function normalizeTagsInput(raw) {
    return Array.from(new Set(String(raw || '')
      .split(',')
      .map(t => t.trim().replace(/^#/, '').toLowerCase())
      .filter(t => t.length >= 2 && t.length <= 20)
    )).slice(0, 8);
  }

  function priorityWeight(p) { return ({ alta: 3, media: 2, baixa: 1 }[p] || 2); }
  function priorityLabel(p) { return ({ alta: 'Alta', media: 'Média', baixa: 'Baixa' }[p] || 'Média'); }
  // Remove words like "amanhã"/"hoje" keeping accents intact.
  // Note: \b does not work after accented letters (ã is not a \w char), so we use unicode lookarounds.
  function stripDateWords(text) {
    return String(text || '')
      .replace(/(^|[^\p{L}])(amanh[ãa]|hoje)(?=$|[^\p{L}])/giu, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function formatDateShort(isoDate) {
    if (!isoDate) return '';
    const d = new Date(isoDate + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit' });
  }
  function isValidDateStr(value) {
    const v = String(value || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const d = new Date(v + 'T00:00:00');
    return !Number.isNaN(d.getTime()) && dayKey(d) === v;
  }
  function normalizeTimeStr(value) {
    const m = String(value || '').trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return '';
    const hh = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (hh > 23 || mm > 59) return '';
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  function isOverdue(due, done) {
    if (!due || done) return false;
    return due < dayKey(new Date());
  }
  function isDueSoon(due, done) {
    if (!due || done) return false;
    const today = dayKey(new Date());
    const d = new Date(); d.setDate(d.getDate()+2);
    const soon = dayKey(d);
    return due >= today && due <= soon;
  }
  function parseDateFromText(n) {
    const today = new Date();
    if (n.includes('hoje')) return dayKey(today);
    if (n.includes('amanha')) { const d = new Date(); d.setDate(d.getDate()+1); return dayKey(d); }
    const m = n.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
    if (m) {
      const dd = String(parseInt(m[1],10)).padStart(2,'0');
      const mm = String(parseInt(m[2],10)).padStart(2,'0');
      const yy = m[3] ? (m[3].length===2 ? '20'+m[3] : m[3]) : String(today.getFullYear());
      return `${yy}-${mm}-${dd}`;
    }
    return '';
  }
  function parseTimeFromText(n) {
    const m = n.match(/(?:as|às)?\s*(\d{1,2})(?::|h)(\d{2})|\b(\d{1,2})\s*h\b/);
    if (!m) return '';
    const hh = String(Math.min(23, parseInt(m[1] || m[3],10))).padStart(2,'0');
    const mm = String(Math.min(59, parseInt(m[2] || '0',10))).padStart(2,'0');
    return `${hh}:${mm}`;
  }

  const AUTO_BACKUP_LIMIT = 5;
  const AUTO_BACKUP_MIN_MS = 5 * 60 * 1000;
  const AUTO_BACKUP_MAX_MESSAGES = 120;

  function saveState(opts = {}) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      if (!opts.skipAutoBackup) maybeCreateAutoBackup();
      return true;
    } catch (e) {
      try {
        showToast('Não foi possível salvar: armazenamento do aparelho cheio.');
      } catch (_) { /* interface ainda não inicializada */ }
      return false;
    }
  }

  function getStateSnapshot() {
    const snapshot = JSON.parse(JSON.stringify(state));
    // keep backups small: don't duplicate the entire chat history
    if (Array.isArray(snapshot.messages) && snapshot.messages.length > AUTO_BACKUP_MAX_MESSAGES) {
      snapshot.messages = snapshot.messages.slice(0, AUTO_BACKUP_MAX_MESSAGES);
    }
    return snapshot;
  }

  function maybeCreateAutoBackup(force = false) {
    try {
      if (!state.settings.autoBackupEnabled && !force) return;
      const now = Date.now();
      const last = Date.parse(state.settings.lastAutoBackupAt || '') || 0;
      if (!force && (now - last) < AUTO_BACKUP_MIN_MS) return;

      // avoid storing backups inside backups
      const snapshotState = getStateSnapshot();
      snapshotState.autoBackups = [];
      const entry = {
        id: uid(),
        time: new Date().toISOString(),
        label: force ? 'Manual' : 'Automático',
        size: JSON.stringify(snapshotState).length,
        state: snapshotState
      };
      state.autoBackups = Array.isArray(state.autoBackups) ? state.autoBackups : [];
      state.autoBackups.unshift(entry);
      state.autoBackups = state.autoBackups.slice(0, AUTO_BACKUP_LIMIT);
      state.settings.lastAutoBackupAt = entry.time;

      // persist, dropping the oldest backup if storage is full
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (quota) {
        state.autoBackups.pop();
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (e) { /* ignore */ }
      }
      if (typeof renderAutoBackups === 'function') renderAutoBackups();
    } catch (e) { /* ignore */ }
  }

  function createManualSnapshot() {
    maybeCreateAutoBackup(true);
    // ensure persisted even if throttled logic changes
    state.settings.lastAutoBackupAt = new Date().toISOString();
    saveState({ skipAutoBackup: true });
    renderAutoBackups();
    showToast('Backup automático local criado.');
  }

  function restoreAutoBackup(id) {
    const entry = (state.autoBackups || []).find(b => b.id === id);
    if (!entry || !entry.state) { showToast('Backup não encontrado.'); return; }
    if (!confirm('Restaurar este ponto de backup? Os dados atuais serão substituídos.')) return;
    const keepBackups = (state.autoBackups || []).slice(0, AUTO_BACKUP_LIMIT);
    const base = defaultState();
    const parsed = entry.state;
    state = {
      ...base,
      ...parsed,
      settings: { ...base.settings, ...(parsed.settings || {}) },
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      moods: Array.isArray(parsed.moods) ? parsed.moods : [],
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
      reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
      customTags: Array.isArray(parsed.customTags) ? parsed.customTags : [],
      autoBackups: keepBackups
    };
    saveState({ skipAutoBackup: true });
    applyTheme(); applyFontSize(); applyAccent();
    loadSettingsForm(); setGreeting(); renderMessages(); renderNotes(); renderTasks();
    renderMoodHistory(); renderFavorites(); renderDailyAdvice(); renderHoroscope(state.settings.zodiac);
    renderCustomTags(); renderAutoBackups();
    showToast('Backup restaurado.');
  }

  function deleteAutoBackup(id) {
    const entry = (state.autoBackups || []).find(b => b.id === id);
    if (!entry) return;
    if (!confirm('Excluir este ponto de backup?')) return;
    state.autoBackups = state.autoBackups.filter(b => b.id !== id);
    saveState({ skipAutoBackup: true });
    renderAutoBackups();
    showToast('Backup removido.');
  }

  // Reminds the user to export a backup from time to time
  function checkBackupReminder() {
    try {
      if (!state.settings.backupReminderEnabled) return;
      const days = parseInt(state.settings.backupReminderIntervalDays, 10) || 7;
      const now = Date.now();
      const lastExport = Date.parse(state.settings.lastExportAt || '') || 0;
      const lastNag = Date.parse(state.settings.lastExportReminderAt || '') || 0;
      const dueAt = lastExport + days * 24 * 60 * 60 * 1000;
      if (now < dueAt) return;
      // don't nag more than once per day
      if (now - lastNag < 24 * 60 * 60 * 1000) return;

      state.settings.lastExportReminderAt = new Date().toISOString();
      saveState({ skipAutoBackup: true });
      const msg = 'Faz tempo desde o seu último backup exportado. Vale exportar uma cópia dos seus dados 💾';
      showToast(msg);
      if (state.settings.notificationsEnabled && 'Notification' in window && Notification.permission === 'granted') {
        try { new Notification('Luna', { body: msg, icon: 'icon-192.png' }); } catch (e) {}
      }
    } catch (e) { /* ignore */ }
  }

  function resetState() {
    state = defaultState();
    saveState();
  }

  // ---------- Data: Advice bank ----------
  const ADVICE = {
    motivacao: [
      "Comece pequeno, mas comece. O progresso de hoje, por menor que pareça, constrói a confiança de amanhã.",
      "Você não precisa fazer tudo de uma vez. Escolha uma coisa importante e dê o primeiro passo agora.",
      "Disciplina é cuidar do seu futuro mesmo nos dias em que a motivação falta.",
      "Quando bater a dúvida, lembre-se de quantas vezes você já superou momentos difíceis antes.",
      "Não espere se sentir pronto para agir. A ação é o que cria a prontidão.",
      "Errar faz parte do caminho. O importante é aprender rápido e continuar andando.",
      "Compare-se com quem você era ontem, não com o destaque dos outros.",
      "Um dia ruim não cancela o seu esforço. Descanse, ajuste a rota e siga."
    ],
    ansiedade: [
      "Respire devagar: inspire por 4 segundos, segure por 4 e solte por 6. Repita algumas vezes para acalmar o corpo.",
      "Quando a mente correr para o futuro, traga o foco para o que você pode fazer nos próximos 10 minutos.",
      "Nem todo pensamento é um fato. Pergunte a si mesmo: qual é a evidência real disso?",
      "Diminua o tamanho do problema: o que é urgente agora e o que pode esperar?",
      "Falar sobre o que sente com alguém de confiança pode aliviar mais do que guardar tudo.",
      "Se estiver sobrecarregado, faça uma pausa curta. Água, alongamento e um respiro já ajudam.",
      "Você não precisa controlar tudo. Concentre sua energia no que está ao seu alcance.",
      "Seja gentil com você. Ansiedade não é fraqueza; é um sinal de que você precisa de cuidado."
    ],
    relacionamentos: [
      "Comunicação clara evita muitos mal-entendidos. Diga o que você sente com calma e respeito.",
      "Ouvir de verdade é tão importante quanto falar. Tente entender antes de responder.",
      "Limites saudáveis não afastam quem gosta de você; eles tornam a relação mais leve.",
      "Você não precisa ganhar todas as discussões. Às vezes, preservar a paz vale mais.",
      "Peça desculpas quando errar. Um pedido sincero fortalece a confiança.",
      "Valorize quem demonstra cuidado com atitudes, não só com palavras.",
      "Nem toda relação precisa ser mantida. Se faz mal constantemente, é ok se afastar.",
      "Elogie e agradeça mais. Pequenos gestos de carinho mantêm boas conexões vivas."
    ],
    estudos: [
      "Estude em blocos curtos e focados (25 a 40 minutos) e faça pausas. Seu cérebro aprende melhor assim.",
      "Em vez de só reler, tente explicar o conteúdo com suas próprias palavras.",
      "Comece pelo assunto que mais cai ou pelo que você tem mais dificuldade, quando sua energia estiver alta.",
      "Organize um plano simples: o que estudar, por quanto tempo e qual meta cumprir hoje.",
      "Faça exercícios práticos. Errar nos treinos é o que prepara você para acertar na prova.",
      "Um lugar organizado e com menos distrações faz diferença real no rendimento.",
      "Dormir bem é parte do estudo. O descanso ajuda a fixar o que você aprendeu.",
      "Constância vale mais que maratona. Um pouco todo dia supera muito de vez em quando."
    ],
    trabalho: [
      "Defina a tarefa mais importante do dia e faça ela primeiro. Isso dá direção e alívio.",
      "Se algo leva menos de 2 minutos, resolva na hora para evitar acúmulo.",
      "Pedir ajuda não é sinal de incapacidade; é sinal de maturidade e colaboração.",
      "Aprenda a dizer 'não' ou negociar prazos quando estiver no limite. Sustentabilidade também é produtividade.",
      "Documente o que você faz. Isso evita retrabalho e mostra seu progresso.",
      "Erros acontecem. Foque em entender a causa e melhorar o processo, não em se culpar.",
      "Faça pausas curtas ao longo do dia. Mente descansada trabalha melhor.",
      "Invista em aprender um pouco sempre. Pequenas melhorias de habilidade abrem grandes portas."
    ],
    vida: [
      "Nem tudo precisa ser resolvido hoje. Algumas respostas chegam com o tempo e com calma.",
      "Cuide do básico: sono, água, comida e movimento. O simples sustenta o complexo.",
      "Agradeça por uma coisa boa do seu dia, mesmo que pequena. Isso muda o olhar.",
      "Você pode recomeçar quantas vezes precisar. Recomeçar também é coragem.",
      "Proteja seu tempo. Dizer sim para tudo pode significar dizer não para você.",
      "A vida não é uma corrida. Respeite seu ritmo e seu processo.",
      "Escolhas pequenas e consistentes moldam o seu futuro mais do que grandes decisões raras.",
      "Permita-se sentir. Emoções passam com mais facilidade quando são acolhidas, não ignoradas."
    ],
    autoestima: [
      "Fale com você mesmo com o mesmo respeito que usaria com alguém que você ama.",
      "Seu valor não depende de produtividade. Você merece cuidado até nos dias improdutivos.",
      "Celebre suas conquistas, inclusive as pequenas. Elas contam.",
      "Não se compare com o palco dos outros; você só vê os bastidores da sua vida.",
      "Você tem qualidades reais. Tente listar três coisas que você faz bem.",
      "Errar não te torna um erro. É só uma parte do aprendizado.",
      "Cuidar da aparência, do espaço e da saúde também é uma forma de carinho próprio.",
      "Você não precisa ser perfeito para ser digno de respeito e amor."
    ],
    organizacao: [
      "Anote tudo que está na sua cabeça. Tirar da mente e colocar no papel já traz clareza.",
      "Planeje o dia com no máximo 3 prioridades. Menos lista, mais execução.",
      "Deixe pronto na noite anterior o que você vai precisar no dia seguinte.",
      "Divida tarefas grandes em passos pequenos e concretos. Fica mais fácil começar.",
      "Use um horário fixo para revisar suas tarefas e ajustar o plano.",
      "Organização não é rigidez. Um bom sistema é aquele que você consegue manter.",
      "Guarde cada coisa em um lugar definido. Isso economiza tempo e energia.",
      "Se estiver perdido, comece pelo básico: o que é mais importante e o que é mais urgente?"
    ],
    amor: [
      "Amor saudável começa com respeito. Observe como a pessoa te trata no dia a dia, não só nas palavras.",
      "Não tenha medo de demonstrar carinho, mas também não se esqueça de cuidar de você.",
      "Se existe dúvida constante, converse com sinceridade. O diálogo claro evita sofrimentos desnecessários.",
      "Você não precisa aceitar menos do que merece para não ficar sozinho(a). Companhia boa soma, não diminui.",
      "O amor próprio é a base: quando você se valoriza, escolhe relações melhores.",
      "Ciúme em excesso desgasta. Confiança e combinados claros fortalecem a relação.",
      "Um término dói, mas também pode ser um recomeço. Dê tempo ao seu coração para curar.",
      "Gestos pequenos de cuidado mantêm o amor vivo: ouvir, apoiar e agradecer fazem diferença."
    ],
    familia: [
      "Família nem sempre concorda em tudo, mas respeito e escuta podem evitar feridas desnecessárias.",
      "Se algo te incomoda, tente falar com calma e no momento certo, focando no que você sente.",
      "Valorize os momentos simples juntos. Pequenas memórias constroem laços fortes.",
      "Colocar limites também é uma forma de cuidado, inclusive com quem amamos.",
      "Perdoar pode aliviar, mas não significa aceitar desrespeito. Proteja sua paz.",
      "Quando possível, demonstre carinho com atitudes: uma ligação, uma mensagem, um abraço."
    ],
    saude: [
      "Cuide do básico todos os dias: água, sono e alimentação equilibrada fazem muita diferença.",
      "Movimente o corpo um pouco por dia. Caminhar já é um ótimo começo.",
      "Ouça os sinais do seu corpo. Descanso também é parte da saúde.",
      "Pequenos hábitos consistentes valem mais do que mudanças radicais que não duram.",
      "Sua saúde mental importa tanto quanto a física. Permita-se pedir ajuda quando precisar.",
      "Se algo persistir ou preocupar, procure um profissional de saúde. Cuidar cedo é melhor."
    ],
    financas: [
      "Anote seus gastos. Saber para onde o dinheiro vai é o primeiro passo para ter controle.",
      "Antes de comprar por impulso, espere um pouco e pergunte: eu realmente preciso disso agora?",
      "Se puder, guarde um pouco todo mês, mesmo que seja pouco. Constância faz diferença.",
      "Evite dívidas que não cabem no seu orçamento. Paz financeira vale mais que status.",
      "Defina uma meta simples: economizar para algo específico ajuda a manter o foco.",
      "Separe o que é necessidade do que é desejo. Isso ajuda a fazer escolhas melhores."
    ]
  };

  const CATEGORY_LABELS = {
    motivacao: 'Motivação',
    ansiedade: 'Ansiedade',
    relacionamentos: 'Relacionamentos',
    estudos: 'Estudos',
    trabalho: 'Trabalho',
    vida: 'Vida',
    autoestima: 'Autoestima',
    organizacao: 'Organização',
    amor: 'Amor',
    familia: 'Família',
    saude: 'Saúde',
    financas: 'Finanças'
  };

  const GENERAL_TIPS = [
    "Beba um copo de água agora. Cuidar do básico ajuda mais do que parece.",
    "Faça uma pausa de 2 minutos para alongar o corpo e respirar fundo.",
    "Escreva as 3 prioridades do seu dia. Clareza reduz estresse.",
    "Se algo está te incomodando, tente dar um pequeno passo para resolver hoje.",
    "Desconecte-se por alguns minutos das telas e observe ao seu redor."
  ];

  function getRandomAdvice(category) {
    if (category && ADVICE[category]) {
      return { text: pick(ADVICE[category]), category };
    }
    const categories = Object.keys(ADVICE);
    const cat = pick(categories);
    return { text: pick(ADVICE[cat]), category: cat };
  }

  function getAdviceForCategory(category) {
    const pool = ADVICE[category] || [];
    if (!pool.length) return getRandomAdvice(null);
    return { text: pick(pool), category };
  }

  function getDailyAdvice() {
    const today = dayKey();
    if (state.dailyAdvice && state.dailyAdvice.date === today && state.dailyAdvice.text) {
      return state.dailyAdvice;
    }
    // Deterministic-ish but simple: pick random and store for the day
    const categories = Object.keys(ADVICE);
    const cat = categories[new Date().getDate() % categories.length];
    const text = ADVICE[cat][(new Date().getDate() * 3 + new Date().getMonth()) % ADVICE[cat].length];
    state.dailyAdvice = { date: today, text, category: cat };
    saveState();
    return state.dailyAdvice;
  }

  // ---------- Data: música do dia / alto astral ----------
  // Catálogo de músicas alegres e de alto astral (pop, MPB, soul, funk,
  // sertanejo, rock e música brasileira). Cada faixa tem uma vibe e uma
  // mensagem curta que a Luna usa para sugerir.
  const MUSIC = [
    { title: 'Boa Sorte', artist: 'Djôhalah', vibe: 'clássico do bom dia', msg: 'A trilha clássica que combina com café na varanda e um dia leve.' },
    { title: 'Ai Se Eu Te Pego', artist: 'Zeca Pagodinho', vibe: 'pagode animador', msg: 'Pagode de levantar a poeira — impossível não sair daqui mais leve.' },
    { title: 'Tá Vendo Aquela Lua', artist: 'Paulinho da Viola', vibe: 'MPB calorosa', msg: 'Aquela saudade boa que acalma e faz a gente lembrar de gente querida.' },
    { title: 'Olhos Coloridos', artist: 'Sandra de Sá', vibe: 'MPB dançante', msg: 'Solar, carnavalesco e cheio de energia para começar bem o dia.' },
    { title: 'Quatro e Vinte', artist: 'Alceu Valença', vibe: 'brasil de raiz', msg: 'Poesia e folk para quem quer um pouco de profundidade com leveza.' },
    { title: 'Tocando em Frente', artist: 'Banda Masks', vibe: 'rock leve', msg: 'Rock pra dar aquela sacudida de quem precisa de energia nova.' },
    { title: 'Olhar 43', artist: 'RPM', vibe: 'pop nostálgico', msg: 'Aquele pop que a gente cantava de carro na praia, sem se preocupar com nada.' },
    { title: 'Zombie', artist: 'The Cranberries', vibe: 'clássico animado', msg: 'O hino de todo mundo que ama um som alto sem problema nenhum.' },
    { title: 'Fase Feiticeira', artist: 'Arlindo Cruz', vibe: 'pagode de praia', msg: 'Arrepio garantido. Essa é a música que transforma um dia comum em evento.' },
    { title: 'O,X,x', artist: 'Cartola', vibe: 'MPB respeitosa', msg: 'Cartola no estado mais puro: a beleza do simples bem cantada.' },
    { title: 'Naturalize', artist: 'Tim Maia', vibe: 'soul de verão', msg: 'Tim Maia no estado mais solar: fé no bom momento que está chegando.' },
    { title: 'Que Maravilha', artist: 'Jorge Ben Jor', vibe: 'samba-reggae', msg: 'Samba-reggae para balançar o corpo e destravar o dia.' },
    { title: 'Vou Deixar', artist: 'Skank', vibe: 'samba soul', msg: 'O som que todo mundo canta junto no churrasco — dia garantido.' },
    { title: 'Cai no Mar', artist: 'Djavan', vibe: 'MPB sofisticada', msg: 'Cai no mar e deixa a correnteza levar o que não precisa mais.' },
    { title: 'Deixa a Vida Me Levar', artist: 'Zeca Pagodinho', vibe: 'pagode leve', msg: 'Samba leve para lembrar que nem tudo precisa ser controlado.' },
    { title: 'Dias Melhores', artist: 'Jota Quest', vibe: 'rap consciente', msg: 'Para lembrar que dias melhores são construídos nos dias comuns.' },
    { title: 'Só Pro Meu Prazer', artist: 'Leandro & Leonel', vibe: 'modão', msg: 'Aquele sofrência modernize que cabe em qualquer fim de tarde.' },
    { title: 'Olhos Vermelhos', artist: 'Ferro & Fogo', vibe: 'forró pé de serra', msg: 'Forró para mexer o corpo e guardar as worries.' },
    { title: 'Ragatanga', artist: 'Ritchie', vibe: 'pagode e funk', msg: 'O clássico que ninguém resiste em cantarolar.' },
    { title: 'Roda de Funk', artist: 'MC Livinho', vibe: 'funk debochado', msg: 'Para levantar do sofá com humor e uma boa dose de deboche.' },
    { title: 'Aquarela do Brasil', artist: 'Azymuth', vibe: 'MPB psicodélica', msg: 'Som brasilício, solar e livre — como o país que a gente carrega dentro.' },
    { title: 'Tropicalia', artist: 'Gal Costa', vibe: 'MPB tropicalista', msg: 'A tropicalia é a cara do Brasil: cor, movimento e nenhuma ingratidão.' },
    { title: 'Garota de Ipanema', artist: 'Tom Jobim', vibe: 'bossa nova', msg: 'Bossa nova para um café e uma tarde sem pressa nenhuma.' },
    { title: 'Águas de Março', artist: 'Tom Jobim', vibe: 'bossa nova', msg: 'A canção mais bonita do Brasil, segundo a própria gravadora — e não é exagero.' },
    { title: 'Felicidade', artist: 'PadreFREE e a Gente', vibe: 'samba bossa', msg: 'Samba leve para lembrar que felicidade também se escolhe, todo dia.' },
    { title: 'Ponto de Interrogação', artist: 'Maria Gadú', vibe: 'MPB introspectiva', msg: 'Para os dias de pergunta: música boa faz companhia.' },
    { title: 'Doce Presença', artist: 'Ivan Lins', vibe: 'MPB intimista', msg: 'Doce, quente, de quem quer fazer companhia sem pressa.' },
    { title: 'Samba de Orly', artist: 'Toquinho e Vinicius', vibe: 'MPB icônica', msg: 'Samba que é praticamente uma assinatura do Brasil.' },
    { title: 'Tropicália Again', artist: 'Caetano Veloso', vibe: 'MPB tropicalista', msg: 'Caetano com a Tropicália de volta: invenção, brilho e liberdade.' },
    { title: 'Anunciação', artist: 'Alceu Valença', vibe: 'forró nordestino', msg: 'Alceu carrega a magia do forró nordestino — sempre uma surpresa boa.' },
    { title: 'Partido Alto', artist: 'Luiz Gonzaga', vibe: 'forró e xote', msg: 'Xote nordestino para dançar sem pedir licença.' },
    { title: 'Ai, Que Dor D\'Cabeça', artist: 'Chitãozinho e Xororó', vibe: 'seresta', msg: 'Seresta boa de quem sabe que a vida também cabe numa música simples.' },
    { title: 'É Pro Hep', artist: 'Janaína e a Belezia', vibe: 'MPB alternativa', msg: 'A melhor coisa que o Bahia cantou — e uma das mais bonitas da música brasileira.' },
    { title: 'Canta Brasil', artist: 'Zé Ramalho', vibe: 'MPB nordestina', msg: 'Nordeste no ar e no suor.' },
    { title: 'Tudo Bem', artist: 'Zeca Pagodinho', vibe: 'pagode', msg: 'Acalma o coração e combina com qualquer segunda-feira.' },
    { title: 'Deixa a Vida Me Levar (ao vivo)', artist: 'Tim Maia', vibe: 'soul e pagode', msg: 'Tim Maia transforma qualquer momento em festa.' },
    { title: 'Coração do Agreste', artist: 'Fagner', vibe: 'forró poético', msg: 'Forró com poetice para quem quer sentir o Brasil do interior.' },
    { title: 'Stand by Me', artist: 'Ben E. King', vibe: 'soul clássico', msg: 'O clássico que abraça em qualquer situação.' },
    { title: 'Aquarela do Brasil (ao vivo)', artist: 'Elis Regina', vibe: 'MPB viva', msg: 'Elis cantando o Brasil com uma beleza que não se repetiu.' },
    { title: 'Que Sorte (Our Version)', artist: 'Sérgio Mendes', vibe: 'bossa global', msg: 'Sérgio Mendes levando o Brasil para o mundo com leveza.' },
    { title: 'Vem Dançar', artist: 'MC Joao', vibe: 'pagode', msg: 'Não tem erro: a melhor música é a que faz você levantar.' }
  ].filter(m => m.title && m.artist && m.vibe && m.msg);

  function getRandomMusic() {
    return pick(MUSIC);
  }

  function getMusicOfTheDay(date = new Date()) {
    // uma música estável por dia (a mesma para o dia inteiro)
    const key = dayKey(date);
    let idx = 0;
    for (let i = 0; i < key.length; i++) idx = (idx * 31 + key.charCodeAt(i)) % MUSIC.length;
    return MUSIC[idx];
  }

  function buildMusicResponse(kind, text) {
    const n = normalize(text);
    let music = getRandomMusic();

    // "música do dia" -> música estável do dia
    if (kind === 'dia' || n.includes('musica do dia') || n.includes('som do dia')) {
      music = getMusicOfTheDay();
      return `🎵 **Música do dia**\n\n**${music.title}** — ${music.artist}\n\n_"${music.msg}"_\n\n*${music.vibe}*`;
    }

    // pede por vibe específica
    const vibeMap = [
      { keys: ['alto astral', 'al astral', 'astral'], filter: (m) => /mpb|soul|samba|pagode|bossa|tropical|brasil|sertanejo|forro|pop/i.test(m.vibe + m.artist + m.title) },
      { keys: ['animada', 'animado', 'alegre', 'divertida', 'festiva', 'festa'], filter: (m) => /anim|divert|fest|pagode|funk|samba|forro|livel|pop/i.test(m.vibe + m.title) },
      { keys: ['triste', 'melancolica', 'calma', 'tranquila', 'suave'], filter: (m) => /calm|intros|soul|nostal|seren/i.test(m.vibe + m.title) }
    ];

    for (const v of vibeMap) {
      if (v.keys.some(k => hasKeyword(n, k))) {
        const pool = MUSIC.filter(v.filter);
        if (pool.length) music = pick(pool);
        break;
      }
    }

    return toneWrap({
      amigavel: `🎵 Que tal esta música?\n\n**${music.title}** — ${music.artist}\n\n_"${music.msg}"_\n\n*${music.vibe}*`,
      direta: `🎵 **${music.title}** — ${music.artist}\n\n${music.msg}\n\n*${music.vibe}*`,
      motivacional: `🎵 Sente essa:\n\n**${music.title}** — ${music.artist}\n\n_"${music.msg}"_\n\n*${music.vibe}*`
    });
  }

  // Detecta qualquer pedido de música, em qualquer formato:
  // "música", "indique uma música", "toca algo alegre", "música do dia"...
  function detectMusicRequest(text) {
    const n = normalize(text);
    if (!n) return null;

    // música do dia / som do dia
    if (n.includes('musica do dia') || n.includes('som do dia') ||
        n.includes('musica de hoje') || n.includes('som de hoje')) {
      return 'dia';
    }

    // palavras que indicam o assunto "música"
    const musicWords = ['musica', 'musicas', 'cancao', 'cancoes', 'faixa', 'faixas',
      'track', 'som', 'sons', 'disco', 'album', 'playlist', 'banda', 'cantora', 'cantor'];
    const hasMusicWord = musicWords.some(k => hasKeyword(n, k));

    // "alto astral" com música implícita (ex.: "alto astral", "música de alto astral")
    if (hasKeyword(n, 'alto astral') || hasKeyword(n, 'al astral')) return 'astral';

    if (!hasMusicWord) return null;

    // pedidos/ordens que pedem uma indicação
    const askWords = ['indique', 'indica', 'indicar', 'indicação', 'recomende', 'recomenda',
      'recomendar', 'sugere', 'sugira', 'sugerir', 'sugestao', 'toca', 'tocar', 'toque',
      'coloca', 'colocar', 'bota', 'botar', 'manda', 'mandar', 'me indica', 'me indica',
      'me indica', 'me toca', 'me bota', 'qual', 'qual musica', 'passa', 'queria', 'quero ouvir',
      'escute', 'ouvir', 'tema'];
    const hasAskWord = askWords.some(k => hasKeyword(n, k));

    // "música" sozinho, ou complements de vibe -> indicação
    if (hasAskWord) return 'aleatoria';

    // a palavra música sozinha (ex.: "música", "quero música")
    if (/\b(musica|musicas|cancao|faixa|playlist|disco)\b/.test(n)) return 'aleatoria';

    return null;
  }

  // ---------- Chat engine ----------
  function getUserName() {
    return (state.settings.userName || '').trim();
  }

  function namePrefix() {
    const n = getUserName();
    return n ? `${n}, ` : '';
  }

  function toneWrap({ amigavel, direta, motivacional }) {
    const t = state.settings.tone || 'amigavel';
    return { amigavel, direta, motivacional }[t] || amigavel;
  }

  function detectCategory(text) {
    const n = normalize(text);
    const map = [
      { cat: 'amor', keys: ['amor', 'amores', 'paixao', 'crush', 'ficante', 'ex namorado', 'ex namorada', 'romance', 'coracao partido', 'apaixonado', 'apaixonada'] },
      { cat: 'ansiedade', keys: ['ansiedade', 'ansiedades', 'ansioso', 'ansiosa', 'nervoso', 'nervosa', 'preocupado', 'preocupada', 'medo', 'panico', 'estresse', 'estressado', 'estressada', 'angustia'] },
      { cat: 'motivacao', keys: ['motivacao', 'motivacoes', 'motivar', 'desmotivado', 'desmotivada', 'desanimado', 'desanimada', 'preguica', 'forca', 'desistir'] },
      { cat: 'relacionamentos', keys: ['relacionamento', 'relacionamentos', 'namoro', 'namorado', 'namorada', 'amigo', 'amiga', 'briga', 'termino', 'conversa dificil', 'ciume', 'casamento'] },
      { cat: 'familia', keys: ['familia', 'familias', 'pai', 'mae', 'irmao', 'irma', 'filho', 'filha', 'pais', 'parentes'] },
      { cat: 'estudos', keys: ['estudo', 'estudos', 'estudar', 'prova', 'provas', 'escola', 'faculdade', 'enem', 'vestibular', 'materia', 'nota', 'concurso', 'aprender'] },
      { cat: 'trabalho', keys: ['trabalho', 'trabalhos', 'trabalhar', 'emprego', 'chefe', 'colega', 'carreira', 'entrevista', 'produtividade', 'projeto'] },
      { cat: 'financas', keys: ['dinheiro', 'financeiro', 'financas', 'divida', 'gasto', 'gastos', 'economizar', 'poupar', 'salario', 'contas'] },
      { cat: 'saude', keys: ['saude', 'doente', 'dor', 'sono', 'dormir', 'exercicio', 'alimentacao', 'cansaco fisico'] },
      { cat: 'autoestima', keys: ['autoestima', 'inseguro', 'insegura', 'feio', 'feia', 'nao gosto de mim', 'confianca', 'me comparar', 'comparacao'] },
      { cat: 'organizacao', keys: ['organizacao', 'organizacoes', 'organizar', 'rotina', 'planejar', 'planejamento', 'tempo', 'procrastinacao', 'procrastinar', 'bagunca', 'foco'] },
      { cat: 'vida', keys: ['vida', 'futuro', 'decisao', 'escolha', 'proposito', 'sentido', 'cansado', 'cansada', 'triste', 'sozinho', 'sozinha'] }
    ];
    for (const item of map) {
      if (item.keys.some(k => hasKeyword(n, k))) return item.cat;
    }
    // frases genéricas só viram tema se nenhum tema específico foi identificado
    if (hasKeyword(n, 'nao consigo') || hasKeyword(n, 'nao sei como')) return 'motivacao';
    return null;
  }

  function wantsAdvice(text) {
    const n = normalize(text);
    const keys = ['conselho', 'conselhos', 'me aconselha', 'aconselha', 'o que eu faco', 'o que fazer', 'me ajuda', 'ajuda', 'ajudas', 'dica', 'dicas', 'orienta', 'orientacao', 'orientacoes', 'sugestao', 'sugestoes', 'me orienta', 'como lidar'];
    return keys.some(k => hasKeyword(n, k));
  }

  function isGreeting(text) {
    const n = normalize(text);
    return /^(oi|ola|oie|opa|bom dia|boa tarde|boa noite|eai|e ai|hey|hello)\b/.test(n);
  }

  function isWhoAreYou(text) {
    const n = normalize(text);
    return n.includes('quem e voce') || n.includes('quem voce e') || n.includes('seu nome') || n.includes('o que voce faz');
  }

  function isThanks(text) {
    const n = normalize(text);
    return /\b(obrigado|obrigada|valeu|agradeco|thanks)\b/.test(n);
  }

  function isTimeQuestion(text) {
    const n = normalize(text);
    return n.includes('que horas') || n.includes('hora agora') || n.includes('horas sao');
  }

  function isDateQuestion(text) {
    const n = normalize(text);
    return n.includes('que dia') || n.includes('data de hoje') || n.includes('dia e hoje') || n.includes('hoje e que dia');
  }

  function isHowAreYou(text) {
    const n = normalize(text);
    return n.includes('como voce esta') || n.includes('tudo bem') || n.includes('como vai');
  }

  function detectMoodState(text) {
    const n = normalize(text);
    const negated = /\bnao (estou|me sinto|to|estava)\b/.test(n);
    const map = [
      { mood: 'feliz', keys: ['estou feliz', 'me sinto feliz', 'to feliz'] },
      { mood: 'bem', keys: ['estou bem', 'me sinto bem', 'to bem'] },
      { mood: 'triste', keys: ['estou triste', 'me sinto triste', 'to triste'] },
      { mood: 'ansioso', keys: ['estou ansioso', 'estou ansiosa', 'me sinto ansioso', 'me sinto ansiosa'] },
      { mood: 'cansado', keys: ['estou cansado', 'estou cansada', 'me sinto cansado', 'me sinto cansada'] },
      { mood: 'mal', keys: ['estou mal', 'me sinto mal', 'to mal'] }
    ];
    for (const item of map) {
      if (item.keys.some(k => hasKeyword(n, k))) return { mood: item.mood, negated };
    }
    if (hasKeyword(n, 'me sentindo')) return { mood: 'mal', negated };
    return null;
  }

  function extractAfter(text, patterns) {
    const raw = String(text).trim();
    const lower = raw.toLowerCase();
    for (const p of patterns) {
      const i = lower.indexOf(p);
      if (i !== -1) {
        const rest = raw.slice(i + p.length).trim().replace(/^[\s:,-]+/, '');
        if (rest) return rest;
      }
    }
    return '';
  }

  let lastAdviceCategory = '';

  function buildAdviceResponse(category, userText) {
    const picked = category ? getAdviceForCategory(category) : getRandomAdvice(null);
    lastAdviceCategory = picked.category;
    const catLabel = CATEGORY_LABELS[picked.category] || 'Vida';
    const intro = toneWrap({
      amigavel: `${namePrefix()}claro. Eu ouvi você. Aqui vai um conselho sobre ${catLabel.toLowerCase()}:`,
      direta: `${namePrefix()}aqui vai um conselho objetivo sobre ${catLabel.toLowerCase()}:`,
      motivacional: `${namePrefix()}você não está sozinho(a) nisso. Aqui vai um conselho para te fortalecer em ${catLabel.toLowerCase()}:`
    });
    const follow = toneWrap({
      amigavel: `Se quiser, me conte um pouco mais sobre sua situação que eu te ajudo a pensar em um próximo passo.`,
      direta: `Se quiser, me dê mais detalhes que eu te digo um próximo passo prático.`,
      motivacional: `Quer dar mais um passo? Me conte mais detalhes e eu te ajudo a seguir em frente.`
    });
    // sometimes add a practical tip
    const extra = (category || wantsAdvice(userText)) ? `\n\nDica prática: ${pick(GENERAL_TIPS)}` : '';
    return `${intro}\n\n"${picked.text}"${extra}\n\n${follow}`;
  }

  function generateResponse(userText) {
    const text = userText.trim();
    const n = normalize(text);

    if (!n) {
      return 'Pode escrever sua mensagem que eu te respondo por aqui. 🙂';
    }

    if (isGreeting(text)) {
      return toneWrap({
        amigavel: `Oi${getUserName() ? ', ' + getUserName() : ''}! Que bom te ver por aqui. Como posso te ajudar hoje?`,
        direta: `Olá${getUserName() ? ', ' + getUserName() : ''}. Como posso ajudar?`,
        motivacional: `Oi${getUserName() ? ', ' + getUserName() : ''}! Hoje é um bom dia para dar um passo importante. Como posso te ajudar?`
      });
    }

    if (isWhoAreYou(text)) {
      return `Eu sou a Luna, sua assistente virtual. Posso conversar com você, dar conselhos, ajudar a organizar tarefas e anotações, e te acompanhar no dia a dia. Tudo o que você guarda aqui fica salvo neste aparelho.`;
    }

    if (isHowAreYou(text)) {
      return toneWrap({
        amigavel: `Estou bem e pronta para te ajudar! E você, como está se sentindo hoje?`,
        direta: `Estou funcionando bem. E você, como está?`,
        motivacional: `Estou ótima e pronta para te apoiar! Como você está se sentindo hoje?`
      });
    }

    if (isTimeQuestion(text)) return `Agora são ${formatTime(new Date())}.`;
    if (isDateQuestion(text)) return `Hoje é ${formatDateLong(new Date())}.`;

    if (isThanks(text)) {
      return toneWrap({
        amigavel: `De nada! Fico feliz em ajudar. Se precisar, estou por aqui. 💜`,
        direta: `De nada. Se precisar de mais algo, estou aqui.`,
        motivacional: `De nada! Conte comigo sempre que precisar dar o próximo passo. 💜`
      });
    }

    // Clear chat by command
    if (n === 'limpar conversa' || n === 'limpar chat' || n === 'apagar conversa') {
      return '__CLEAR_CHAT__';
    }

    // Mood report / feeling
    const moodState = detectMoodState(text);
    if (moodState) {
      if (moodState.negated) {
        return toneWrap({
          amigavel: `Entendo${getUserName() ? ', ' + getUserName() : ''}. Nem tudo precisa estar bem o tempo todo, e tudo bem não se sentir assim agora.`,
          direta: `Entendi. Nem tudo está bem hoje, e tudo bem reconhecer isso. Vamos focar no que pode ajudar agora.`,
          motivacional: `Entendi. Dias assim acontecem — o importante é que você está aqui, dando um passo para cuidar de você.`
        });
      }
      if (moodState.mood === 'feliz' || moodState.mood === 'bem') {
        return toneWrap({
          amigavel: `Que bom saber disso${getUserName() ? ', ' + getUserName() : ''}! Aproveite esse momento e, se quiser, me conte o que está deixando seu dia bom.`,
          direta: `Bom saber que você está bem. Quer aproveitar para planejar algo importante hoje?`,
          motivacional: `Maravilha! Use essa energia boa para avançar em algo que importa para você.`
        });
      }
      const moodCategory = detectCategory(text) || 'vida';
      const support = toneWrap({
        amigavel: `${namePrefix()}sinto muito que você esteja se sentindo assim. Seus sentimentos são válidos.`,
        direta: `${namePrefix()}entendi como você está se sentindo. Vamos focar no que pode ajudar agora.`,
        motivacional: `${namePrefix()}obrigada por confiar em mim. Mesmo em dias difíceis, você tem força para cuidar de si.`
      });
      const advice = `\n\n"${getAdviceForCategory(moodCategory).text}"`;
      return `${support}${advice}\n\nSe quiser, você também pode registrar seu humor na aba "Meu humor".`;
    }

    // Set name
    const nameMatch = text.match(/(?:meu nome [eéê]|me chamo|pode me chamar de|me chame de)\s+(.+)/i);
    if (nameMatch) {
      const newName = nameMatch[1].trim().replace(/[.!?]+$/, '').split(/,|\s+e\s+|\s+and\s+/i)[0].trim().slice(0, 40);
      if (newName) {
        state.settings.userName = newName;
        state.settings.onboarded = true;
        saveState();
        setGreeting();
        return `Prazer, ${newName}! Vou te chamar assim a partir de agora.`;
      }
    }

    // Change tone
    if (n.includes('tom direto') || n.includes('modo direto')) { state.settings.tone='direta'; saveState(); return 'Pronto! Mudei meu tom para direto e objetivo.'; }
    if (n.includes('tom amigavel') || n.includes('modo amigavel')) { state.settings.tone='amigavel'; saveState(); return 'Pronto! Mudei meu tom para amigável e acolhedor.'; }
    if (n.includes('tom motivacional') || n.includes('modo motivacional')) { state.settings.tone='motivacional'; saveState(); return 'Pronto! Mudei meu tom para motivacional.'; }

    // Breathing
    if (n.includes('respirar') || n.includes('respiracao') || n.includes('exercicio de respiracao')) {
      return `Vamos fazer um exercício rápido de respiração:\n\n- Inspire pelo nariz por **4 segundos**\n- Segure o ar por **4 segundos**\n- Solte pela boca por **6 segundos**\n\nRepita por 5 ciclos. Se quiser, eu também posso te dar um conselho sobre ansiedade.`;
    }

    // List notes/tasks
    if (n.includes('mostrar minhas tarefas') || n.includes('listar tarefas') || n === 'minhas tarefas') {
      if (!state.tasks.length) return 'Você ainda não tem tarefas. Quer criar uma? Ex.: "tarefa estudar 30 minutos"';
      const pending = state.tasks.filter(t => !t.done);
      const lines = pending.slice(0,8).map(t => `- ${t.text}${t.due ? ` (até ${formatDateShort(t.due)})` : ''}${t.priority ? ` [${priorityLabel(t.priority)}]` : ''}`);
      return `Você tem **${pending.length}** tarefa(s) pendente(s):\n\n${lines.join('\n')}${pending.length>8 ? '\n- ...' : ''}`;
    }
    if (n.includes('mostrar minhas anotacoes') || n.includes('listar anotacoes') || n === 'minhas anotacoes' || n === 'minhas notas') {
      if (!state.notes.length) return 'Você ainda não tem anotações. Quer criar uma? Ex.: "anotar comprar leite"';
      const lines = state.notes.slice(0,5).map(nt => `- ${nt.text.slice(0,80)}${nt.text.length>80?'...':''}`);
      return `Suas anotações mais recentes:\n\n${lines.join('\n')}`;
    }

    // Tags / categorias personalizadas
    if (n.includes('minhas tags') || n.includes('listar tags') || n.includes('minhas categorias')) {
      const tags = state.customTags || [];
      if (!tags.length) return 'Você ainda não tem tags personalizadas. Crie uma em **Configurações → Tags personalizadas**, ou digite: "criar tag trabalho".';
      return `Suas tags:\n\n${tags.map(t => `- #${t}`).join('\n')}\n\nPara filtrar, use os seletores de tag nas abas "Anotações" e "Tarefas".`;
    }
    if (n.startsWith('criar tag ') || n.startsWith('nova tag ') || n.startsWith('adicionar tag ')) {
      const q = extractAfter(text, ['criar tag', 'nova tag', 'adicionar tag']);
      const tags = normalizeTagsInput(q);
      if (!tags.length) return 'Digite o nome da tag. Ex.: "criar tag trabalho"';
      ensureCustomTagsExist(tags);
      saveState();
      return `Tag${tags.length > 1 ? 's' : ''} criada${tags.length > 1 ? 's' : ''}: ${tags.map(t => '#'+t).join(', ')}. Ela já aparece como sugestão nas notas e tarefas.`;
    }
    if (n.startsWith('excluir tag ') || n.startsWith('apagar tag ') || n.startsWith('remover tag ')) {
      const q = extractAfter(text, ['excluir tag', 'apagar tag', 'remover tag']);
      const tag = normalizeTagsInput(q)[0];
      if (!tag) return 'Informe a tag que deseja excluir. Ex.: "excluir tag trabalho"';
      if (!(state.customTags || []).includes(tag)) return `Não encontrei a tag "#${tag}".`;
      deleteCustomTag(tag);
      return `Tag "#${tag}" excluída e removida das notas e tarefas.`;
    }

    // Backup
    if (n.includes('exportar backup') || n === 'backup' || n.includes('fazer backup')) {
      exportData();
      return 'Backup exportado para os downloads do seu dispositivo. Guarde esse arquivo em um lugar seguro 💾';
    }
    if (n.includes('meus backups') || n.includes('pontos de restauracao')) {
      const list = state.autoBackups || [];
      if (!list.length) return 'Ainda não há backups automáticos locais. Eles são criados automaticamente conforme você usa o app.';
      const lines = list.map(b => `- ${b.label} • ${formatDateTime(b.time)} • ${Math.max(1, Math.round((b.size||0)/1024))} KB`);
      return `Seus pontos de restauração:\n\n${lines.join('\n')}\n\nRestaure ou exclua em **Configurações → Seus dados e backups**.`;
    }

    // Create reminder (supports "amanhã às 8h")
    if (n.startsWith('lembrar') || n.startsWith('lembrete')) {
      const time = parseTimeFromText(n);
      if (time) {
        let msg = text;
        const m = text.match(/^(?:lembrar(?:-me)?(?: de)?|lembrete(?: de)?)\s+(.+)$/i);
        if (m) msg = m[1];
        msg = stripDateWords(msg.replace(/(?:as|às)?\s*\d{1,2}(?::|h)\d{0,2}\b/ig,''));
        msg = msg.replace(/^(de\s+)/i,'').trim();
        if (!msg) msg = 'Seu lembrete da Luna';
        const date = parseDateFromText(n) || dayKey(new Date());
        const rem = { id: uid(), enabled: true, time, text: msg.slice(0,140), date, createdAt: nowISO(), lastFired: '' };
        state.reminders.push(rem);
        saveState();
        renderRemindersSettings();
        const when = date === dayKey(new Date()) ? 'hoje' : (date === dayKey(new Date(Date.now()+86400000)) ? 'amanhã' : formatDateShort(date));
        return `Lembrete criado para ${when} às ${time}: "${rem.text}". (O aviso aparece quando o app estiver aberto; posso também notificar no navegador se você permitir.)`;
      }
      // fallback to note
      const content = extractAfter(text, ['lembrar de','lembrar','lembrete de','lembrete']);
      if (content) {
        const note = { id: uid(), text: content, time: nowISO(), pinned:false, color:'default', tags: extractTags(content) };
        ensureCustomTagsExist(note.tags);
        state.notes.unshift(note); saveState(); renderNotes();
        return `Anotei isso para você: "${content}". Se quiser um lembrete com horário, diga: "lembrar amanhã às 8h de ...".`;
      }
    }

    if (n.includes('desativar lembrete') || n.includes('desligar lembrete')) {
      state.reminders.forEach(r => r.enabled = false);
      state.settings.reminderEnabled = false;
      saveState(); renderRemindersSettings();
      return 'Pronto, desativei os lembretes.';
    }

    // Task commands
    if (n.startsWith('apagar tarefa ') || n.startsWith('remover tarefa ') || n.startsWith('excluir tarefa ')) {
      const q = extractAfter(text, ['apagar tarefa','remover tarefa','excluir tarefa']);
      const idx = state.tasks.findIndex(t => normalize(t.text).includes(normalize(q)));
      if (idx === -1) return `Não encontrei uma tarefa com "${q}".`;
      const removed = state.tasks.splice(idx,1)[0];
      saveState(); renderTasks();
      return `Tarefa removida: "${removed.text}".`;
    }
    if (n.startsWith('concluir tarefa ') || n.startsWith('conclui tarefa ') || n.startsWith('marcar tarefa ')) {
      const q = extractAfter(text, ['concluir tarefa','conclui tarefa','marcar tarefa']);
      const t = state.tasks.find(t => normalize(t.text).includes(normalize(q)));
      if (!t) return `Não encontrei uma tarefa com "${q}".`;
      t.done = true; saveState(); renderTasks();
      return `Tarefa concluída: "${t.text}". ✅`;
    }
    if (n.includes('limpar tarefas concluidas') || n.includes('limpar concluidas')) {
      const before = state.tasks.length;
      state.tasks = state.tasks.filter(t => !t.done);
      saveState(); renderTasks();
      const removed = before - state.tasks.length;
      return removed ? `Removi ${removed} tarefa(s) concluída(s).` : 'Não há tarefas concluídas para limpar.';
    }

    // Create task
    if (n.startsWith('tarefa ') || n.startsWith('adicionar tarefa ') || n.startsWith('nova tarefa ')) {
      const content = extractAfter(text, ['adicionar tarefa', 'nova tarefa', 'tarefa']);
      if (content) {
        const priority = n.includes('alta prioridade') ? 'alta' : (n.includes('baixa prioridade') ? 'baixa' : 'media');
        const due = parseDateFromText(n);
        const tags = extractTags(content);
        const cleanText = stripDateWords(content.replace(/\b(alta|baixa|media)\s+prioridade\b/ig,''));
        ensureCustomTagsExist(tags);
        const task = { id: uid(), text: cleanText, done: false, time: nowISO(), priority, due, tags };
        state.tasks.unshift(task);
        saveState(); renderTasks();
        return `Tarefa adicionada: "${task.text}"${due ? ` (prazo ${formatDateShort(due)})` : ''} [${priorityLabel(priority)}]${tags.length ? ` #${tags.join(' #')}` : ''}.`;
      }
    }

    // Create note
    if (n.startsWith('anotar ') || n.startsWith('anote ') || n.startsWith('nota ')) {
      const content = extractAfter(text, ['anotar', 'anote', 'nota']);
      if (content) {
        const note = { id: uid(), text: content, time: nowISO(), pinned:false, color:'default', tags: extractTags(content) };
        ensureCustomTagsExist(note.tags);
        state.notes.unshift(note);
        saveState(); renderNotes();
        return `Anotado! Salvei na aba "Anotações": "${content}"`;
      }
    }

    // Música do dia / indicação de música
    const musicKind = detectMusicRequest(text);
    if (musicKind) return buildMusicResponse(musicKind, text);

    // Horoscope
    if (n.includes('horoscopo') || n.includes('signo')) {
      if (n === 'meu horoscopo' || n === 'meu horoscopo de hoje' || n === 'horoscopo do dia') {
        if (!state.settings.zodiac) return 'Qual é o seu signo? Diga por exemplo: "horóscopo de leão".';
      }
      const signMap = [
        ['aries', ['aries', 'ariano', 'ariana']], ['touro', ['touro', 'taurino', 'taurina']],
        ['gemeos', ['gemeos', 'geminiano', 'geminiana']], ['cancer', ['cancer', 'canceriano', 'canceriana']],
        ['leao', ['leao', 'leonino', 'leonina']], ['virgem', ['virgem', 'virginiano', 'virginiana']],
        ['libra', ['libra', 'libriano', 'libriana']], ['escorpiao', ['escorpiao', 'escorpiano', 'escorpiana']],
        ['sagitario', ['sagitario', 'sagitariano', 'sagitariana']], ['capricornio', ['capricornio', 'capricorniano', 'capricorniana']],
        ['aquario', ['aquario', 'aquariano', 'aquariana']], ['peixes', ['peixes', 'pisciano', 'pisciana']]
      ];
      let found = null;
      for (const [key, keys] of signMap) { if (keys.some(k => hasKeyword(n, k))) { found = key; break; } }
      const signKey = found || state.settings.zodiac;
      if (!signKey) return `Posso te mostrar o horóscopo do dia. Qual é o seu signo? (Ex.: "horóscopo de áries")`;
      const h = getDailyHoroscope(signKey, new Date());
      if (h) {
        state.settings.zodiac = signKey;
        saveState();
        const extras = getHoroscopeExtras(signKey, new Date());
        return `${h.emoji} **Horóscopo de ${h.name} (${h.date})**\n\n"${h.text}"\n\nCor: **${extras.color}** • Número: **${extras.number}** • Clima: **${extras.mood}**\n\n_Para entretenimento e reflexão leve._`;
      }
    }

    // Quick help
    if (n === 'ajuda' || n === 'comandos' || n.includes('o que voce pode fazer')) {
      return `Aqui vai o que eu posso fazer:\n\n- **Conselhos**: "me dê um conselho de amor" (ou outro tema)\n- **Horóscopo**: "horóscopo de áries" / "meu horóscopo"\n- **Música**: "indique uma música de alto astral" / "música do dia"\n- **Anotar**: "anotar comprar leite #casa"\n- **Tarefa**: "tarefa pagar conta amanhã alta prioridade"\n- **Listar**: "mostrar minhas tarefas" / "mostrar minhas anotações"\n- **Concluir/remover tarefa**: "concluir tarefa pagar" / "apagar tarefa pagar"\n- **Lembrete**: "lembrar amanhã às 8h de beber água"\n- **Tags**: "minhas tags" / "criar tag trabalho" / "excluir tag trabalho"\n- **Backup**: "exportar backup" / "meus backups"\n- **Conversa**: "limpar conversa"\n- **Salvar conselho**: "salvar esse conselho"\n- **Seu nome/tom**: "meu nome é Ana" / "tom direto"\n- **Respiração**: "fazer exercício de respiração"`;
    }

    // Save advice
    if (n.includes('salvar') && n.includes('conselho')) {
      const last = [...state.messages].reverse().find(m =>
        m.role === 'assistant' &&
        m.text.includes('"') &&
        !m.text.includes('🎵') &&
        !m.text.includes('**Música do dia**')
      );
      if (last) {
        const match = last.text.match(/"([^"]{10,})"/);
        if (match) {
          const textFav = match[1];
          if (!state.favorites.some(f => f.text === textFav)) {
            state.favorites.unshift({ id: uid(), text: textFav, category: lastAdviceCategory || detectCategory(last.text) || 'vida', time: nowISO() });
            saveState(); renderFavorites();
          }
          return `Pronto, salvei esse conselho nos seus favoritos. Você pode ver na aba "Conselhos".`;
        }
      }
      return `Não encontrei um conselho recente para salvar. Peça um conselho primeiro e depois diga "salvar conselho".`;
    }

    // Advice fallback
    const category = detectCategory(text);
    if (wantsAdvice(text) || category) {
      return buildAdviceResponse(category, text);
    }

    // Generic fallback with suggestions
    return toneWrap({
      amigavel: `${namePrefix()}entendi. Posso te ajudar com isso. Quer que eu faça alguma destas opções?\n\n- Te dar um **conselho** sobre isso\n- Criar uma **tarefa** ou **anotação**\n- Criar um **lembrete** (ex.: "lembrar amanhã às 8h...")\n- Mostrar suas **tarefas**`,
      direta: `${namePrefix()}posso ajudar. Escolha uma opção:\n\n- Conselho sobre o tema\n- Criar tarefa/anotação\n- Criar lembrete com horário\n- Listar tarefas`,
      motivacional: `${namePrefix()}estou aqui com você. Vamos dar um passo prático:\n\n- Peça um **conselho**\n- Crie uma **tarefa**\n- Defina um **lembrete**\n- Ou diga "mostrar minhas tarefas"`
    });
  }

  // ---------- DOM refs ----------
  const sidebar = $('#sidebar');
  const overlay = $('#overlay');
  const menuBtn = $('#menuBtn');
  const closeSidebarBtn = $('#closeSidebar');
  const navItems = $$('.nav-item[data-view]');
  const views = $$('.view');
  const viewTitle = $('#viewTitle');
  const greetingText = $('#greetingText');
  const topbarAvatar = $('#topbarAvatar');

  const chatMessages = $('#chatMessages');
  const chatInput = $('#chatInput');
  const sendBtn = $('#sendBtn');
  const clearChatBtn = $('#clearChatBtn');
  const micBtn = $('#micBtn');
  const suggestionChips = $$('.chip[data-msg]');

  const dailyAdviceText = $('#dailyAdviceText');
  const adviceDisplay = $('#adviceDisplay');
  const adviceMeta = $('#adviceMeta');
  const randomAdviceBtn = $('#randomAdviceBtn');
  const copyAdviceBtn = $('#copyAdviceBtn');
  const shareAdviceBtn = $('#shareAdviceBtn');
  const adviceCategoryBtns = $$('.category-card[data-category]');
  const favoritesList = $('#favoritesList');

  const noteInput = $('#noteInput');
  const addNoteBtn = $('#addNoteBtn');
  const notesList = $('#notesList');
  const noteSearchInput = $('#noteSearchInput');
  const noteFilterSelect = $('#noteFilterSelect');
  const noteTagFilterInput = $('#noteTagFilterInput');
  const noteTagFilterSelect = $('#noteTagFilterSelect');
  const noteColorSelect = $('#noteColorSelect');
  const noteTagsInput = $('#noteTagsInput');

  const taskInput = $('#taskInput');
  const addTaskBtn = $('#addTaskBtn');
  const tasksList = $('#tasksList');
  const tasksSummary = $('#tasksSummary');
  const taskSearchInput = $('#taskSearchInput');
  const clearDoneTasksBtn = $('#clearDoneTasksBtn');
  const taskPrioritySelect = $('#taskPrioritySelect');
  const taskDueInput = $('#taskDueInput');
  const taskTagsInput = $('#taskTagsInput');
  const taskStatusFilter = $('#taskStatusFilter');
  const taskPriorityFilter = $('#taskPriorityFilter');
  const taskSortSelect = $('#taskSortSelect');
  const taskTagFilterSelect = $('#taskTagFilterSelect');

  const moodCards = $$('.mood-card[data-mood]');
  const moodResponseText = $('#moodResponseText');
  const moodHistory = $('#moodHistory');
  const moodChart = $('#moodChart');
  const moodChartSummary = $('#moodChartSummary');

  const horoscopeDisplay = $('#horoscopeDisplay');
  const horoscopeMeta = $('#horoscopeMeta');
  const horoscopeExtras = $('#horoscopeExtras');
  const horoscopeTodayBtn = $('#horoscopeTodayBtn');
  const copyHoroscopeBtn = $('#copyHoroscopeBtn');
  const zodiacCards = $$('.zodiac-card[data-sign]');
  const compatSignA = $('#compatSignA');
  const compatSignB = $('#compatSignB');
  const compatBtn = $('#compatBtn');
  const compatResult = $('#compatResult');

  const userNameInput = $('#userNameInput');
  const toneSelect = $('#toneSelect');
  const themeSelect = $('#themeSelect');
  const saveSettingsBtn = $('#saveSettingsBtn');
  const resetDataBtn = $('#resetDataBtn');
  const exportDataBtn = $('#exportDataBtn');
  const importDataBtn = $('#importDataBtn');
  const importFileInput = $('#importFileInput');
  const checkUpdateBtn = $('#checkUpdateBtn');
  const updateStatus = $('#updateStatus');
  const appVersionLabel = $('#appVersionLabel');
  const accentSelect = $('#accentSelect');
  const notifToggle = $('#notifToggle');
  const remindersList = $('#remindersList');
  const addReminderBtn = $('#addReminderBtn');
  const installAppBtn = $('#installAppBtn');
  const installAppBtnSettings = $('#installAppBtnSettings');
  const openOnboardingBtn = $('#openOnboardingBtn');
  const onboardingModal = $('#onboardingModal');
  const onboardingName = $('#onboardingName');
  const onboardingSign = $('#onboardingSign');
  const onboardingSaveBtn = $('#onboardingSaveBtn');
  const onboardingSkipBtn = $('#onboardingSkipBtn');
  const newTagInput = $('#newTagInput');
  const addCustomTagBtn = $('#addCustomTagBtn');
  const customTagsList = $('#customTagsList');
  const createSnapshotBtn = $('#createSnapshotBtn');
  const autoBackupsList = $('#autoBackupsList');
  const lastExportInfo = $('#lastExportInfo');
  const backupReminderToggle = $('#backupReminderToggle');
  const backupReminderIntervalSelect = $('#backupReminderIntervalSelect');

  const toastEl = $('#toast');

  // ---------- UI helpers ----------
  let toastTimer = null;
  let toastAction = null;
  function showToast(msg, action) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (action && typeof action.onClick === 'function') {
      toastAction = action;
      toastEl.classList.add('actionable');
    } else {
      toastAction = null;
      toastEl.classList.remove('actionable');
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
      toastEl.classList.remove('actionable');
      toastAction = null;
    }, action ? 10000 : 2400);
  }

  function bindToastAction() {
    if (!toastEl) return;
    toastEl.addEventListener('click', () => {
      if (!toastAction) return;
      const action = toastAction;
      toastAction = null;
      toastEl.classList.remove('show');
      toastEl.classList.remove('actionable');
      try { action.onClick(); } catch (e) {}
    });
  }

  function scrollChatToBottom(smooth = true) {
    requestAnimationFrame(() => {
      try {
        if (typeof chatMessages.scrollTo === 'function') {
          chatMessages.scrollTo({ top: chatMessages.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
        } else {
          chatMessages.scrollTop = chatMessages.scrollHeight;
        }
      } catch (e) { /* ignore */ }
    });
  }

  function setGreeting() {
    const h = new Date().getHours();
    let g = 'Olá';
    if (h >= 5 && h < 12) g = 'Bom dia';
    else if (h >= 12 && h < 18) g = 'Boa tarde';
    else g = 'Boa noite';
    const name = getUserName();
    greetingText.textContent = name ? `${g}, ${name}!` : `${g}! Como posso ajudar?`;
    // Keep Luna avatar image in topbar
    if (topbarAvatar && !topbarAvatar.querySelector('img')) {
      topbarAvatar.innerHTML = '<img src="avatar-luna.svg" alt="Luna" class="avatar-img" />';
    }
  }

  function applyTheme() {
    const theme = state.settings.theme || 'dark';
    document.body.classList.toggle('light', theme === 'light');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f6f4fb' : '#6c4fd6');
  }

  function applyFontSize() {
    const size = state.settings.fontSize || 'normal';
    document.body.classList.remove('font-small', 'font-normal', 'font-large');
    document.body.classList.add(`font-${size}`);
  }

  function applyAccent() {
    document.body.classList.remove('accent-azul', 'accent-verde', 'accent-rosa');
    const a = state.settings.accent || 'roxo';
    if (a !== 'roxo') document.body.classList.add(`accent-${a}`);
  }

  function openSidebar() {
    sidebar.classList.add('open');
    overlay.classList.add('show');
  }
  function closeSidebar() {
    sidebar.classList.remove('open');
    overlay.classList.remove('show');
  }

  // ---------- Navigation ----------
  const viewTitles = {
    chat: 'Conversa',
    advice: 'Conselhos',
    notes: 'Anotações',
    tasks: 'Tarefas',
    mood: 'Meu humor',
    horoscope: 'Horóscopo',
    settings: 'Configurações'
  };

  function showView(viewName) {
    navItems.forEach(btn => btn.classList.toggle('active', btn.dataset.view === viewName));
    views.forEach(v => v.classList.toggle('active', v.id === `view-${viewName}`));
    viewTitle.textContent = viewTitles[viewName] || 'Luna';
    closeSidebar();
    // refresh view content
    if (viewName === 'notes') renderNotes();
    if (viewName === 'tasks') renderTasks();
    if (viewName === 'mood') { renderMoodHistory(); renderMoodChart(); }
    if (viewName === 'advice') renderFavorites();
    if (viewName === 'horoscope') renderHoroscope(state.settings.zodiac);
    if (viewName === 'settings') loadSettingsForm();
  }

  // ---------- Chat rendering ----------
  function renderMessages() {
    chatMessages.innerHTML = '';
    if (!state.messages.length) {
      addBotMessage(getWelcomeMessage(), false);
      return;
    }
    for (const msg of state.messages) {
      appendMessageEl(msg.role, msg.text, msg.time, false);
    }
    scrollChatToBottom(false);
  }

  function getWelcomeMessage() {
    const name = getUserName();
    const hi = name ? `Olá, ${name}!` : 'Olá!';
    return `${hi} Eu sou a **Luna**, sua assistente virtual. 🌙\n\nEstou aqui para conversar com você, te dar **conselhos** quando precisar, ajudar a organizar **tarefas** e **anotações**, e acompanhar como você está se sentindo.\n\nPode me perguntar o que quiser. Por exemplo: *"Me dê um conselho sobre ansiedade"* ou *"Como posso me organizar melhor?"*`;
  }

  function formatMessageText(text) {
    // escape then apply simple markdown: **bold**, *italic*, newlines, lists
    let s = escapeHtml(text);
    // bold
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    // italic
    s = s.replace(/\*(.+?)\*/g, '<em>$1</em>');
    // lists
    const lines = s.split('\n');
    let out = '';
    let inList = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const m = line.match(/^- (.*)$/);
      if (m) {
        if (!inList) { out += '<ul>'; inList = true; }
        out += `<li>${m[1]}</li>`;
      } else {
        if (inList) { out += '</ul>'; inList = false; }
        if (line.trim() === '') {
          // paragraph break
          if (out && !out.endsWith('</p>') && !out.endsWith('</ul>')) out += '<br>';
        } else {
          out += `<p>${line}</p>`;
        }
      }
    }
    if (inList) out += '</ul>';
    // clean up extra breaks
    out = out.replace(/(<br>\s*){2,}/g, '<br>');
    return out;
  }

  function appendMessageEl(role, text, time, animate = true) {
    const wrap = document.createElement('div');
    wrap.className = `message ${role === 'user' ? 'user' : 'bot'}`;
    const avatar = document.createElement('div');
    avatar.className = 'msg-avatar';
    if (role === 'user') {
      avatar.textContent = getUserName() ? getUserName().charAt(0).toUpperCase() : 'V';
    } else {
      avatar.innerHTML = '<img src="avatar-luna.svg" alt="Luna" class="avatar-img" />';
    }

    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    bubble.innerHTML = formatMessageText(text);

    const timeEl = document.createElement('span');
    timeEl.className = 'msg-time';
    timeEl.textContent = formatTime(new Date(time || Date.now()));
    bubble.appendChild(timeEl);

    wrap.appendChild(avatar);
    wrap.appendChild(bubble);
    chatMessages.appendChild(wrap);
    if (animate) scrollChatToBottom(true);
    return wrap;
  }

  function appendTypingIndicator() {
    const wrap = document.createElement('div');
    wrap.className = 'message bot typing-indicator';
    const avatar = document.createElement('div');
    avatar.className = 'msg-avatar';
    avatar.innerHTML = '<img src="avatar-luna.svg" alt="Luna" class="avatar-img" />';
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    bubble.innerHTML = '<div class="typing-dots"><span></span><span></span><span></span></div>';
    wrap.appendChild(avatar);
    wrap.appendChild(bubble);
    chatMessages.appendChild(wrap);
    scrollChatToBottom(true);
    return wrap;
  }

  function removeTypingIndicator() {
    $$('.typing-indicator').forEach(el => el.remove());
  }

  function addUserMessage(text, persist = true) {
    const msg = { role: 'user', text, time: nowISO() };
    if (persist) {
      state.messages.push(msg);
      trimMessages();
      saveState();
    }
    appendMessageEl('user', text, msg.time, true);
  }

  function trimMessages() {
    const MAX_MESSAGES = 500;
    if (state.messages.length > MAX_MESSAGES) {
      state.messages = state.messages.slice(-MAX_MESSAGES);
    }
  }

  function speakText(text) {
    if (!state.settings.tts) return;
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const clean = String(text).replace(/["*#]/g, '').replace(/\n+/g, '. ').slice(0, 600);
      const u = new SpeechSynthesisUtterance(clean);
      u.lang = 'pt-BR';
      u.rate = 1;
      u.pitch = 1;
      window.speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  }

  function addBotMessage(text, persist = true) {
    const msg = { role: 'assistant', text, time: nowISO() };
    if (persist) {
      state.messages.push(msg);
      trimMessages();
      saveState();
    }
    appendMessageEl('assistant', text, msg.time, true);
    speakText(text);
  }

  let pendingResponse = false;
  function handleSend() {
    const text = chatInput.value.trim();
    if (!text) return;
    if (pendingResponse) {
      showToast('Aguarde a resposta da Luna.');
      return;
    }
    pendingResponse = true;
    chatInput.value = '';
    autoResizeTextarea();
    addUserMessage(text, true);
    sendBtn.disabled = true;

    // Simulate thinking
    appendTypingIndicator();
    const delay = 450 + Math.min(text.length * 8, 900);
    setTimeout(() => {
      removeTypingIndicator();
      let reply;
      try {
        reply = generateResponse(text);
      } catch (e) {
        reply = 'Desculpe, tive um erro ao responder. Pode tentar de novo?';
      }
      if (reply === '__CLEAR_CHAT__') {
        state.messages = [];
        saveState();
        renderMessages();
        addBotMessage('Pronto! Limpei a conversa. Como posso te ajudar agora?', true);
      } else {
        addBotMessage(reply, true);
      }
      sendBtn.disabled = false;
      pendingResponse = false;
      chatInput.focus();
    }, delay);
  }

  function autoResizeTextarea() {
    chatInput.style.height = 'auto';
    chatInput.style.height = Math.min(chatInput.scrollHeight, 160) + 'px';
  }

  function clearChat(confirmAsk = true) {
    const shouldConfirm = confirmAsk !== false;
    if (!state.messages.length) {
      showToast('A conversa já está vazia.');
      return;
    }
    if (shouldConfirm && !confirm('Limpar toda a conversa? Isso não apaga suas anotações e tarefas.')) return;
    state.messages = [];
    saveState();
    renderMessages();
    showToast('Conversa limpa.');
  }

  // ---------- Horoscope ----------
  const ZODIAC = {
    aries: { name: 'Áries', emoji: '♈' },
    touro: { name: 'Touro', emoji: '♉' },
    gemeos: { name: 'Gêmeos', emoji: '♊' },
    cancer: { name: 'Câncer', emoji: '♋' },
    leao: { name: 'Leão', emoji: '♌' },
    virgem: { name: 'Virgem', emoji: '♍' },
    libra: { name: 'Libra', emoji: '♎' },
    escorpiao: { name: 'Escorpião', emoji: '♏' },
    sagitario: { name: 'Sagitário', emoji: '♐' },
    capricornio: { name: 'Capricórnio', emoji: '♑' },
    aquario: { name: 'Aquário', emoji: '♒' },
    peixes: { name: 'Peixes', emoji: '♓' }
  };

  const HOROSCOPE_MESSAGES = {
    aries: [
      "Hoje sua energia está forte. Use essa coragem para começar algo que você vem adiando, mas sem agir por impulso.",
      "Um desafio pode surgir, e você terá disposição para resolver. Conte até dez antes de responder no calor do momento.",
      "Bom dia para tomar iniciativa. Só lembre de ouvir os outros para evitar atritos desnecessários."
    ],
    touro: [
      "A estabilidade que você busca vem com paciência. Um passo firme hoje vale mais que pressa.",
      "Dia favorável para cuidar do que te traz conforto e segurança. Evite teimosia em conversas importantes.",
      "Seu foco e constância trazem resultados. Valorize também os pequenos prazeres do dia."
    ],
    gemeos: [
      "Sua comunicação está em destaque. Uma boa conversa pode abrir portas e esclarecer mal-entendidos.",
      "A curiosidade te ajuda a aprender algo novo hoje. Só cuidado para não começar mil coisas e terminar nenhuma.",
      "Dia leve para trocar ideias e fazer contatos. Escolha bem onde colocar sua atenção."
    ],
    cancer: [
      "A sensibilidade está alta e pode ser um guia. Cuide do seu coração, mas não se feche para quem quer bem.",
      "Bom momento para fortalecer laços com pessoas próximas. Um gesto de carinho fará diferença.",
      "Ouça suas emoções com gentileza. Colocar limites também é uma forma de se proteger."
    ],
    leao: [
      "Seu brilho natural aparece hoje. Confie em si, mas lembre que dividir espaço também é sinal de força.",
      "Dia bom para se destacar e mostrar seu talento. Elogie alguém — isso volta em boa energia.",
      "A autoconfiança te favorece. Use-a para liderar com generosidade, não com orgulho."
    ],
    virgem: [
      "A organização será sua aliada. Arrumar pendências pequenas vai trazer alívio mental.",
      "Seu olhar atento percebe detalhes importantes hoje. Só não cobre perfeição de você nem dos outros.",
      "Dia produtivo para planejar e cuidar da rotina. Reserve um tempo para descansar a mente."
    ],
    libra: [
      "Buscar equilíbrio será essencial hoje. Decisões ficam mais fáceis quando você escuta o que realmente quer.",
      "Boas conversas podem trazer harmonia. Evite dizer sim só para agradar.",
      "Seu senso de justiça ajuda a resolver situações delicadas. Cuide também das suas próprias necessidades."
    ],
    escorpiao: [
      "Sua intuição está afiada. Confie no que você percebe, mas evite tirar conclusões sem conversar.",
      "Dia de transformação interna. Soltar o que pesa abre espaço para o novo.",
      "Intensidade pode ser força quando bem direcionada. Escolha batalhas que realmente valem a pena."
    ],
    sagitario: [
      "Vontade de explorar e aprender marca o dia. Um novo ponto de vista pode renovar seu ânimo.",
      "O otimismo te ajuda, mas mantenha os pés no chão nas promessas que fizer.",
      "Bom dia para expandir horizontes. Uma conversa sincera pode trazer inspiração."
    ],
    capricornio: [
      "Disciplina e foco trazem progresso hoje. Valorize cada avanço, mesmo os pequenos.",
      "Responsabilidades pedem atenção, mas não carregue tudo sozinho. Pedir ajuda é sabedoria.",
      "Dia bom para planejar o futuro com realismo. Lembre de cuidar também do seu descanso."
    ],
    aquario: [
      "Ideias diferentes podem surgir e trazer soluções criativas. Compartilhe, mas seja claro.",
      "Seu jeito original é um ponto forte hoje. Conecte-se com pessoas que te inspiram.",
      "Dia favorável para inovar na rotina. Só não se desligue do que precisa de atenção prática."
    ],
    peixes: [
      "A imaginação e a sensibilidade estão em alta. Use isso para criar, mas mantenha um pé na realidade.",
      "Um momento de silêncio pode te trazer a resposta que você procura. Confie na sua intuição.",
      "Dia bom para cuidar da espiritualidade e das emoções. Proteja sua energia de ambientes pesados."
    ]
  };

  function getDailyHoroscope(sign, date = new Date()) {
    const info = ZODIAC[sign];
    if (!info) return null;
    const msgs = HOROSCOPE_MESSAGES[sign] || [];
    // deterministic message per sign per day
    const seed = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
    const idx = (seed + sign.length * 7) % msgs.length;
    return {
      sign,
      name: info.name,
      emoji: info.emoji,
      text: msgs[idx],
      date: formatDateLong(date)
    };
  }

  function getHoroscopeExtras(sign, date = new Date()) {
    const colors = ['Violeta','Azul','Verde','Rosa','Amarelo','Dourado','Branco','Laranja','Vermelho','Prata','Turquesa','Lilás'];
    const moods = ['Calmo','Focado','Inspirado','Confiante','Sensível','Corajoso','Leve','Determinado'];
    const seed = date.getFullYear()*10000 + (date.getMonth()+1)*100 + date.getDate() + sign.length*13;
    const color = colors[seed % colors.length];
    const number = (seed % 9) + 1;
    const mood = moods[(seed + 3) % moods.length];
    return { color, number, mood };
  }

  function renderHoroscope(sign) {
    const chosen = sign || state.settings.zodiac || '';
    if (chosen && chosen !== state.settings.zodiac) {
      state.settings.zodiac = chosen;
      saveState();
    }

    const zodiacCardsEls = $$('.zodiac-card[data-sign]');
    zodiacCardsEls.forEach(c => c.classList.toggle('active', c.dataset.sign === chosen));

    if (!chosen) {
      $('#horoscopeDisplay').textContent = 'Selecione seu signo para ver o horóscopo de hoje.';
      $('#horoscopeMeta').textContent = 'Signo: — • Data: —';
      const ex = $('#horoscopeExtras');
      if (ex) ex.innerHTML = '<span class="pill">Cor: —</span><span class="pill">Número: —</span><span class="pill">Clima: —</span>';
      return;
    }

    const h = getDailyHoroscope(chosen, new Date());
    if (!h) return;
    $('#horoscopeDisplay').textContent = `"${h.text}"`;
    $('#horoscopeMeta').textContent = `${h.emoji} ${h.name} • ${h.date}`;
    const extras = getHoroscopeExtras(chosen, new Date());
    const ex = $('#horoscopeExtras');
    if (ex) ex.innerHTML = `<span class="pill">Cor: ${escapeHtml(extras.color)}</span><span class="pill">Número: ${extras.number}</span><span class="pill">Clima: ${escapeHtml(extras.mood)}</span>`;
    if (compatSignA && !compatSignA.value) compatSignA.value = chosen;
  }

  function copyHoroscope() {
    const chosen = state.settings.zodiac;
    const h = chosen ? getDailyHoroscope(chosen, new Date()) : null;
    if (!h) { showToast('Selecione um signo primeiro.'); return; }
    const extras = getHoroscopeExtras(chosen, new Date());
    const text = `${h.emoji} ${h.name} (${h.date}) - "${h.text}" Cor: ${extras.color}. Número: ${extras.number}. Clima: ${extras.mood}. — Luna`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('Horóscopo copiado!')).catch(() => fallbackCopy(text));
    } else {
      fallbackCopy(text);
    }
  }

  function calcCompatibility(a, b) {
    const elems = { aries:'fogo', leao:'fogo', sagitario:'fogo', touro:'terra', virgem:'terra', capricornio:'terra', gemeos:'ar', libra:'ar', aquario:'ar', cancer:'agua', escorpiao:'agua', peixes:'agua' };
    const ea = elems[a], eb = elems[b];
    const names = (k) => (ZODIAC[k] ? ZODIAC[k].name : k);
    if (!ea || !eb) return { score: 0, text: 'Selecione dois signos válidos.' };
    if (a === b) return { score: 88, text: `${names(a)} com ${names(b)}: vocês se entendem bem, mas cuidado para repetir os mesmos erros. Com diálogo, a combinação flui.` };
    const pair = [ea, eb].sort().join('-');
    const base = { 'ar-fogo': 78, 'agua-agua': 82, 'agua-terra': 85, 'ar-ar': 76, 'fogo-fogo': 80, 'terra-terra': 84, 'agua-fogo': 60, 'ar-terra': 62, 'fogo-terra': 65, 'agua-ar': 68 };
    let score = base[pair] || 70;
    const seed = (a.length*31 + b.length*17 + new Date().getDate()) % 7;
    score = Math.min(98, score + seed);
    let tip = '';
    if (score >= 82) tip = 'Combinação forte hoje: aproveitem para conversar e criar planos juntos.';
    else if (score >= 70) tip = 'Boa conexão, mas exige paciência e escuta de ambos os lados.';
    else tip = 'Diferenças podem aparecer, mas com respeito e combinados claros dá para dar certo.';
    return { score, text: `${names(a)} + ${names(b)}: ${score}% de sintonia hoje. ${tip}` };
  }

  function showCompatibility() {
    const a = compatSignA ? compatSignA.value : '';
    const b = compatSignB ? compatSignB.value : '';
    if (!a || !b) { showToast('Escolha os dois signos.'); return; }
    const r = calcCompatibility(a,b);
    if (compatResult) compatResult.textContent = r.text;
  }

  // ---------- Advice view ----------
  let currentAdvice = { text: '', category: '' };

  function showAdvice(category) {
    const picked = category ? getAdviceForCategory(category) : getRandomAdvice(null);
    currentAdvice = picked;
    lastAdviceCategory = picked.category;
    adviceDisplay.textContent = `"${picked.text}"`;
    adviceMeta.textContent = `Tema: ${CATEGORY_LABELS[picked.category] || 'Geral'}`;
    adviceCategoryBtns.forEach(btn => btn.classList.toggle('active', btn.dataset.category === picked.category));
  }

  function copyCurrentAdvice() {
    const text = currentAdvice.text ? `"${currentAdvice.text}" — Luna` : '';
    if (!text) { showToast('Nenhum conselho para copiar.'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('Conselho copiado!')).catch(() => fallbackCopy(text));
    } else {
      fallbackCopy(text);
    }
  }

  async function shareCurrentAdvice() {
    const text = currentAdvice.text ? `"${currentAdvice.text}" — Luna` : '';
    if (!text) { showToast('Nenhum conselho para compartilhar.'); return; }
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Conselho da Luna', text });
        showToast('Conselho compartilhado!');
        return;
      } catch (e) {
        // usuário cancelou: não copia nada
        if (e && e.name === 'AbortError') return;
      }
    }
    copyCurrentAdvice();
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast('Conselho copiado!'); }
    catch (e) { showToast('Não foi possível copiar.'); }
    document.body.removeChild(ta);
  }

  function saveFavorite() {
    if (!currentAdvice.text) { showToast('Escolha um conselho primeiro.'); return; }
    const exists = state.favorites.some(f => f.text === currentAdvice.text);
    if (exists) { showToast('Esse conselho já está nos favoritos.'); return; }
    state.favorites.unshift({
      id: uid(),
      text: currentAdvice.text,
      category: currentAdvice.category,
      time: nowISO()
    });
    saveState();
    renderFavorites();
    showToast('Conselho salvo nos favoritos.');
  }

  function removeFavorite(id) {
    state.favorites = state.favorites.filter(f => f.id !== id);
    saveState();
    renderFavorites();
  }

  function renderFavorites() {
    favoritesList.innerHTML = '';
    if (!state.favorites.length) {
      favoritesList.innerHTML = '<p class="empty-state" id="favoritesEmpty">Nenhum conselho salvo ainda. Ao gostar de um conselho, peça no chat "salve esse conselho" ou use o botão abaixo.</p>';
      // add save button hint area
      const wrap = document.createElement('div');
      wrap.style.marginTop = '10px';
      wrap.innerHTML = '<button class="btn ghost" id="saveFavBtn">Salvar conselho atual</button>';
      favoritesList.appendChild(wrap);
      $('#saveFavBtn').addEventListener('click', saveFavorite);
      return;
    }

    // action row
    const actionRow = document.createElement('div');
    actionRow.style.marginBottom = '10px';
    actionRow.innerHTML = '<button class="btn ghost small" id="saveFavBtn">Salvar conselho atual</button>';
    favoritesList.appendChild(actionRow);
    actionRow.querySelector('#saveFavBtn').addEventListener('click', saveFavorite);

    state.favorites.forEach(fav => {
      const item = document.createElement('div');
      item.className = 'favorite-item';
      const cat = CATEGORY_LABELS[fav.category] || 'Geral';
      item.innerHTML = `
        <div>
          <p class="favorite-text">"${escapeHtml(fav.text)}"</p>
          <span class="favorite-meta">${escapeHtml(cat)} • ${escapeHtml(formatDateTime(fav.time))}</span>
        </div>
        <button class="favorite-remove" data-id="${escapeHtml(fav.id)}" aria-label="Remover favorito" title="Remover">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
      `;
      item.querySelector('.favorite-remove').addEventListener('click', () => removeFavorite(fav.id));
      favoritesList.appendChild(item);
    });
  }

  // ---------- Notes ----------
  function renderNotes() {
    notesList.innerHTML = '';
    const q = normalize(noteSearchInput ? noteSearchInput.value : '');
    const filter = noteFilterSelect ? noteFilterSelect.value : 'all';
    const tagFilter = normalize(noteTagFilterInput ? noteTagFilterInput.value : '').replace(/^#/, '');
    const tagSelect = noteTagFilterSelect ? noteTagFilterSelect.value : '';
    let list = state.notes.slice();
    if (filter === 'pinned') list = list.filter(n => n.pinned);
    if (tagSelect) list = list.filter(n => (n.tags||[]).includes(tagSelect));
    if (tagFilter) list = list.filter(n => (n.tags||[]).some(t => normalize(t).includes(tagFilter)) || normalize(n.text).includes(tagFilter));
    if (q) list = list.filter(n => normalize(n.text).includes(q) || (n.tags||[]).some(t => normalize(t).includes(q)));
    list.sort((a,b) => (b.pinned?1:0)-(a.pinned?1:0) || new Date(b.time)-new Date(a.time));

    if (!list.length) {
      notesList.innerHTML = `<p class="empty-state">${state.notes.length ? 'Nenhuma anotação encontrada com esses filtros.' : 'Nenhuma anotação ainda. Escreva algo acima para guardar.'}</p>`;
      return;
    }
    list.forEach(note => {
      note.tags = Array.isArray(note.tags) ? note.tags : extractTags(note.text);
      const card = document.createElement('div');
      card.className = `note-card note-color-${note.color || 'default'} ${note.pinned ? 'pinned' : ''}`;
      const tagsHtml = (note.tags && note.tags.length) ? `<div class="note-tags">${note.tags.map(t => `<button class="note-tag" data-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`).join('')}</div>` : '';
      card.innerHTML = `
        <div class="note-top">
          <p class="note-text">${escapeHtml(note.text)}</p>
          ${note.pinned ? '<span class="note-pin" title="Fixada">📌</span>' : ''}
        </div>
        <div class="note-footer">
          <span class="note-date">${formatDateTime(note.time)}</span>
          <div class="note-actions">
            <button class="small-icon-btn" data-action="pin" title="${note.pinned ? 'Desafixar' : 'Fixar'}" aria-label="Fixar">${note.pinned ? '📌' : '📍'}</button>
            <button class="small-icon-btn" data-action="edit" title="Editar" aria-label="Editar anotação">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>
            </button>
            <button class="small-icon-btn" data-action="copy" title="Copiar" aria-label="Copiar anotação">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            </button>
            <button class="small-icon-btn danger" data-action="delete" title="Excluir" aria-label="Excluir anotação">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 13h8l1-13"/></svg>
            </button>
          </div>
        </div>
        ${tagsHtml}
      `;
      card.querySelector('[data-action="pin"]').addEventListener('click', () => {
        note.pinned = !note.pinned; saveState(); renderNotes();
      });
      card.querySelector('[data-action="edit"]').addEventListener('click', () => {
        const next = prompt('Editar anotação:', note.text);
        if (next === null) return;
        const trimmed = next.trim();
        if (!trimmed) { showToast('A anotação não pode ficar vazia.'); return; }
        note.text = trimmed;
        note.tags = Array.from(new Set([...(note.tags||[]), ...extractTags(trimmed)])).slice(0,8);
        note.time = nowISO();
        saveState(); renderNotes(); showToast('Anotação atualizada.');
      });
      card.querySelector('[data-action="copy"]').addEventListener('click', () => {
        const text = note.text;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => showToast('Anotação copiada!')).catch(() => fallbackCopy(text));
        } else { fallbackCopy(text); }
      });
      card.querySelector('[data-action="delete"]').addEventListener('click', () => {
        if (!confirm('Excluir esta anotação?')) return;
        state.notes = state.notes.filter(n => n.id !== note.id);
        saveState(); renderNotes(); showToast('Anotação excluída.');
      });
      card.querySelectorAll('.note-tag').forEach(btn => {
        btn.addEventListener('click', () => {
          if (noteTagFilterInput) { noteTagFilterInput.value = btn.dataset.tag || ''; }
          renderNotes();
        });
      });
      notesList.appendChild(card);
    });
  }

  function addNote() {
    const text = noteInput.value.trim();
    if (!text) { showToast('Escreva uma anotação primeiro.'); return; }
    const tags = normalizeTagsInput(noteTagsInput ? noteTagsInput.value : '');
    const color = noteColorSelect ? noteColorSelect.value : 'default';
    const mergedTags = Array.from(new Set([...tags, ...extractTags(text)])).slice(0,8);
    ensureCustomTagsExist(mergedTags);
    const note = { id: uid(), text, time: nowISO(), pinned:false, color: color || 'default', tags: mergedTags };
    state.notes.unshift(note);
    saveState();
    noteInput.value = '';
    if (noteTagsInput) noteTagsInput.value = '';
    if (noteColorSelect) noteColorSelect.value = 'default';
    renderNotes();
    showToast('Anotação salva!');
  }

  // ---------- Tasks ----------
  function renderTasks() {
    tasksList.innerHTML = '';
    const total = state.tasks.length;
    const doneCount = state.tasks.filter(t => t.done).length;
    tasksSummary.textContent = total ? `${doneCount} de ${total} tarefa(s) concluída(s)` : '';

    const q = normalize(taskSearchInput ? taskSearchInput.value : '');
    const status = taskStatusFilter ? taskStatusFilter.value : 'all';
    const prioFilter = taskPriorityFilter ? taskPriorityFilter.value : 'all';
    const sort = taskSortSelect ? taskSortSelect.value : 'created';
    const tagFilter = taskTagFilterSelect ? taskTagFilterSelect.value : '';

    let list = state.tasks.filter(t => {
      if (q && !normalize(t.text).includes(q) && !(t.tags || []).some(tag => normalize(tag).includes(q))) return false;
      if (status === 'pending' && t.done) return false;
      if (status === 'done' && !t.done) return false;
      if (prioFilter !== 'all' && (t.priority || 'media') !== prioFilter) return false;
      if (tagFilter && !(t.tags || []).includes(tagFilter)) return false;
      return true;
    });

    list.sort((a,b) => {
      if (sort === 'priority') return (priorityWeight(b.priority)-priorityWeight(a.priority)) || (a.done===b.done?0:(a.done?1:-1)) || new Date(b.time)-new Date(a.time);
      if (sort === 'due') {
        const ad = a.due || '9999-99-99'; const bd = b.due || '9999-99-99';
        return (a.done===b.done?0:(a.done?1:-1)) || ad.localeCompare(bd) || new Date(b.time)-new Date(a.time);
      }
      return (a.done===b.done?0:(a.done?1:-1)) || new Date(b.time)-new Date(a.time);
    });

    if (!list.length) {
      tasksList.innerHTML = `<p class="empty-state">${state.tasks.length ? 'Nenhuma tarefa encontrada com esses filtros.' : 'Nenhuma tarefa ainda. Adicione algo que você quer fazer.'}</p>`;
      return;
    }

    list.forEach(task => {
      const item = document.createElement('div');
      item.className = `task-item ${task.done ? 'done' : ''}`;
      const prio = task.priority || 'media';
      const dueBadge = task.due ? `<span class="badge ${isOverdue(task.due, task.done) ? 'overdue' : (isDueSoon(task.due, task.done) ? 'due-soon' : '')}">📅 ${escapeHtml(formatDateShort(task.due))}${isOverdue(task.due, task.done) ? ' (atrasada)' : ''}</span>` : '';
      const tags = Array.isArray(task.tags) ? task.tags : [];
      const tagsHtml = tags.length ? `<div class="task-tags">${tags.map(t => `<button class="note-tag task-tag" data-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`).join('')}</div>` : '';
      item.innerHTML = `
        <input class="task-check" type="checkbox" ${task.done ? 'checked' : ''} aria-label="Marcar tarefa">
        <div class="task-main">
          <span class="task-text">${escapeHtml(task.text)}</span>
          <div class="task-meta">
            <span class="badge priority-${escapeHtml(prio)}">${priorityLabel(prio)}</span>
            ${dueBadge}
          </div>
          ${tagsHtml}
        </div>
        <div class="task-actions">
          <button class="small-icon-btn" data-action="edit" title="Editar" aria-label="Editar tarefa">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>
          </button>
          <button class="task-delete" aria-label="Excluir tarefa" title="Excluir">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
      `;
      item.querySelector('.task-check').addEventListener('change', (e) => {
        task.done = e.target.checked;
        saveState(); renderTasks();
      });
      item.querySelector('[data-action="edit"]').addEventListener('click', () => {
        const next = prompt('Editar tarefa:', task.text);
        if (next === null) return;
        const trimmed = next.trim();
        if (!trimmed) { showToast('A tarefa não pode ficar vazia.'); return; }
        task.text = trimmed;
        // quick due/priority edit
        const p = prompt('Prioridade (alta, media, baixa):', task.priority || 'media');
        if (p !== null) {
          const pn = normalize(p);
          if (['alta','media','baixa'].includes(pn)) task.priority = pn;
        }
        const d = prompt('Prazo (AAAA-MM-DD) ou vazio para remover:', task.due || '');
        if (d !== null) {
          const nd = d.trim();
          if (!nd) task.due = '';
          else if (isValidDateStr(nd)) task.due = nd;
          else showToast('Prazo inválido. Use o formato AAAA-MM-DD.');
        }
        const tg = prompt('Tags (separadas por vírgula):', (task.tags||[]).join(', '));
        if (tg !== null) { task.tags = normalizeTagsInput(tg); ensureCustomTagsExist(task.tags); }
        saveState(); renderTasks(); showToast('Tarefa atualizada.');
      });
      item.querySelector('.task-delete').addEventListener('click', () => {
        state.tasks = state.tasks.filter(t => t.id !== task.id);
        saveState(); renderTasks();
      });
      item.querySelectorAll('.task-tag').forEach(btn => {
        btn.addEventListener('click', () => { if (taskSearchInput) taskSearchInput.value = btn.dataset.tag || ''; renderTasks(); });
      });
      tasksList.appendChild(item);
    });
  }

  function clearDoneTasks() {
    const doneCount = state.tasks.filter(t => t.done).length;
    if (!doneCount) { showToast('Não há tarefas concluídas para limpar.'); return; }
    if (!confirm(`Remover ${doneCount} tarefa(s) concluída(s)?`)) return;
    state.tasks = state.tasks.filter(t => !t.done);
    saveState(); renderTasks(); showToast('Tarefas concluídas removidas.');
  }

  function addTask() {
    const text = taskInput.value.trim();
    if (!text) { showToast('Escreva uma tarefa primeiro.'); return; }
    const priority = taskPrioritySelect ? taskPrioritySelect.value : 'media';
    const due = taskDueInput ? taskDueInput.value : '';
    const tags = normalizeTagsInput(taskTagsInput ? taskTagsInput.value : '');
    ensureCustomTagsExist(tags);
    state.tasks.unshift({ id: uid(), text, done: false, time: nowISO(), priority: priority || 'media', due: due || '', tags });
    saveState();
    taskInput.value = '';
    if (taskDueInput) taskDueInput.value = '';
    if (taskPrioritySelect) taskPrioritySelect.value = 'media';
    if (taskTagsInput) taskTagsInput.value = '';
    renderTasks();
    showToast('Tarefa adicionada.');
  }

  // ---------- Mood ----------
  const MOOD_MESSAGES = {
    otimo: {
      amigavel: "Que maravilha! Fico muito feliz por você estar se sentindo ótimo(a). Aproveite essa energia para fazer algo que te deixe orgulhoso(a) hoje.",
      direta: "Ótimo. Aproveite essa energia para avançar na sua prioridade do dia.",
      motivacional: "Que energia boa! Use esse momento para dar um passo a mais em direção ao que você quer."
    },
    bem: {
      amigavel: "Muito bom saber que você está bem. Que tal aproveitar esse equilíbrio para cuidar de algo importante para você?",
      direta: "Bom. Mantenha o ritmo e foque no que importa hoje.",
      motivacional: "Estar bem já é uma ótima base. Continue construindo seu dia com intenção."
    },
    ok: {
      amigavel: "Dias 'mais ou menos' acontecem. Seja gentil com você e tente fazer só o essencial hoje, sem pressão.",
      direta: "Tudo bem ter um dia médio. Escolha uma prioridade e siga com calma.",
      motivacional: "Nem todo dia precisa ser incrível. O importante é não desistir de você."
    },
    triste: {
      amigavel: "Sinto muito que você esteja triste. Tudo bem sentir isso. Se puder, faça algo pequeno que te traga conforto e converse com alguém de confiança.",
      direta: "Entendo que você está triste. Tente identificar uma pequena ação que possa aliviar isso agora.",
      motivacional: "Mesmo na tristeza, você não está sozinho(a). Um passo pequeno de cuidado já é um ato de coragem."
    },
    ansioso: {
      amigavel: "Entendo como a ansiedade pode pesar. Tente respirar devagar por um minuto e focar só no próximo passo, um de cada vez.",
      direta: "Ansiedade alta pede pausa. Respire fundo, liste o que é urgente e faça só o próximo passo.",
      motivacional: "Você já passou por momentos difíceis antes. Respire, desacelere e confie na sua capacidade de lidar com isso."
    },
    cansado: {
      amigavel: "Você parece precisar de descanso. Se possível, faça uma pausa, beba água e respeite seus limites hoje.",
      direta: "Cansaço é sinal para reduzir o ritmo. Descanse e priorize o essencial.",
      motivacional: "Descansar também é progresso. Cuide da sua energia para voltar mais forte."
    }
  };

  function handleMoodSelect(mood, label, emoji) {
    moodCards.forEach(c => c.classList.toggle('selected', c.dataset.mood === mood));
    const tone = state.settings.tone || 'amigavel';
    const msg = (MOOD_MESSAGES[mood] && MOOD_MESSAGES[mood][tone]) || "Obrigado por compartilhar como você se sente.";
    moodResponseText.textContent = msg;

    state.moods.unshift({ id: uid(), mood, label, emoji, time: nowISO() });
    state.moods = state.moods.slice(0, 60);
    saveState();
    renderMoodHistory();
    renderMoodChart();
    showToast('Humor registrado.');
  }

  function renderMoodHistory() {
    moodHistory.innerHTML = '';
    if (!state.moods.length) {
      moodHistory.innerHTML = '<p class="empty-state">Nenhum registro ainda.</p>';
      renderMoodChart();
      return;
    }
    state.moods.slice(0, 10).forEach(entry => {
      const item = document.createElement('div');
      item.className = 'mood-history-item';
      item.innerHTML = `
        <span class="mood-history-emoji">${escapeHtml(entry.emoji || '')}</span>
        <span class="mood-history-label">${escapeHtml(entry.label || entry.mood)}</span>
        <span class="mood-history-date">${formatDateTime(entry.time)}</span>
      `;
      moodHistory.appendChild(item);
    });
    renderMoodChart();
  }

  function moodScore(mood) {
    return ({ otimo:5, bem:4, ok:3, cansado:2, ansioso:2, triste:1 }[mood] || 3);
  }
  function moodLabelByScore(score) {
    if (score >= 4.2) return 'ótimo';
    if (score >= 3.4) return 'bom';
    if (score >= 2.6) return 'misto';
    if (score >= 1.8) return 'difícil';
    return 'bem difícil';
  }

  function renderMoodChart() {
    if (!moodChart) return;
    moodChart.innerHTML = '';
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = dayKey(d);
      const entries = state.moods.filter(m => dayKey(new Date(m.time)) === key);
      const latest = entries[0] || null;
      const avg = entries.length ? (entries.reduce((s,e)=>s+moodScore(e.mood),0)/entries.length) : 0;
      days.push({ key, date:d, latest, avg });
    }
    const max = 5;
    days.forEach(day => {
      const wrap = document.createElement('div');
      wrap.className = 'mood-bar-wrap';
      const bar = document.createElement('div');
      const h = day.avg ? Math.max(10, Math.round((day.avg / max) * 100)) : 10;
      bar.className = 'mood-bar' + (day.avg ? '' : ' mood-bar-empty');
      bar.style.height = h + 'px';
      bar.title = day.avg ? `Média: ${day.avg.toFixed(1)}/5` : 'Sem registro';
      const emoji = document.createElement('div');
      emoji.className = 'mood-bar-emoji';
      emoji.textContent = day.latest ? (day.latest.emoji || '•') : '·';
      const label = document.createElement('div');
      label.className = 'mood-bar-label';
      label.textContent = day.date.toLocaleDateString('pt-BR', { weekday:'short' }).replace('.', '');
      wrap.appendChild(bar);
      wrap.appendChild(emoji);
      wrap.appendChild(label);
      moodChart.appendChild(wrap);
    });
    if (moodChartSummary) {
      const valid = days.filter(d => d.avg > 0);
      if (!valid.length) { moodChartSummary.textContent = 'Registre seu humor para ver um resumo dos últimos 7 dias.'; return; }
      const avg = valid.reduce((s,d)=>s+d.avg,0)/valid.length;
      const trend = valid.length >= 2 ? (valid[valid.length-1].avg - valid[0].avg) : 0;
      let tip = 'Continue se observando com carinho.';
      if (avg < 2.6) tip = 'Sua semana parece pesada. Tente passos pequenos de cuidado e descanso.';
      else if (avg < 3.6) tip = 'Semana mista. Pequenas rotinas podem trazer mais equilíbrio.';
      else tip = 'Boa consistência emocional. Aproveite para manter hábitos que te fazem bem.';
      const trendText = trend > 0.4 ? ' (tendência de melhora)' : (trend < -0.4 ? ' (tendência de queda)' : '');
      moodChartSummary.textContent = `Resumo de 7 dias: humor ${moodLabelByScore(avg)}${trendText}. ${tip}`;
    }
  }

  // ---------- Settings / Reminders / Onboarding / PWA ----------
  function renderRemindersSettings() {
    if (!remindersList) return;
    remindersList.innerHTML = '';
    if (!state.reminders.length) {
      remindersList.innerHTML = '<p class="empty-state reminder-empty">Nenhum lembrete ainda. Clique em “+ Lembrete”.</p>';
      return;
    }
    state.reminders
      .slice()
      .sort((a,b)=> (a.time||'').localeCompare(b.time||''))
      .forEach(rem => {
        const item = document.createElement('div');
        item.className = 'reminder-item';
        item.innerHTML = `
          <label class="toggle reminder-toggle" title="Ativar/desativar">
            <input type="checkbox" ${rem.enabled ? 'checked' : ''} data-action="toggle">
            <span class="toggle-ui" aria-hidden="true"></span>
          </label>
          <div class="reminder-main">
            <div class="reminder-time">${escapeHtml(rem.time || '09:00')}${rem.date ? ` • ${escapeHtml(formatDateShort(rem.date))}` : ' • diário'}</div>
            <div class="reminder-text">${escapeHtml(rem.text || '')}</div>
          </div>
          <div class="reminder-actions">
            <button class="small-icon-btn" data-action="edit" title="Editar">✏️</button>
            <button class="small-icon-btn danger" data-action="delete" title="Excluir">🗑️</button>
          </div>
        `;
        item.querySelector('[data-action="toggle"]').addEventListener('change', (e) => {
          rem.enabled = e.target.checked;
          saveState();
          syncRemindersToServer();
          showToast(rem.enabled ? 'Lembrete ativado.' : 'Lembrete desativado.');
        });
        item.querySelector('[data-action="edit"]').addEventListener('click', () => {
          const text = prompt('Mensagem do lembrete:', rem.text || '');
          if (text === null) return;
          const time = prompt('Horário (HH:MM):', rem.time || '09:00');
          if (time === null) return;
          const date = prompt('Data (AAAA-MM-DD) ou vazio para diário:', rem.date || '');
          if (date === null) return;
          rem.text = (text.trim() || 'Lembrete da Luna').slice(0,140);
          const nt = normalizeTimeStr(time);
          if (nt) rem.time = nt;
          else showToast('Horário inválido. Use o formato HH:MM.');
          const nd = date.trim();
          if (!nd) rem.date = '';
          else if (isValidDateStr(nd)) rem.date = nd;
          else showToast('Data inválida. Use o formato AAAA-MM-DD.');
          rem.lastFired = '';
          saveState(); renderRemindersSettings(); syncRemindersToServer(); showToast('Lembrete atualizado.');
        });
        item.querySelector('[data-action="delete"]').addEventListener('click', () => {
          if (!confirm('Excluir este lembrete?')) return;
          state.reminders = state.reminders.filter(r => r.id !== rem.id);
          saveState(); renderRemindersSettings(); syncRemindersToServer(); showToast('Lembrete excluído.');
        });
        remindersList.appendChild(item);
      });
  }

  function addReminderManual() {
    const time = prompt('Horário do lembrete (HH:MM):', '09:00');
    if (time === null) return;
    const text = prompt('Mensagem do lembrete:', 'Hora de cuidar de você.');
    if (text === null) return;
    const date = prompt('Data (AAAA-MM-DD) ou deixe vazio para diário:', '');
    const nt = normalizeTimeStr(time);
    if (!nt) { showToast('Horário inválido. Use o formato HH:MM.'); return; }
    const nd = (date || '').trim();
    if (nd && !isValidDateStr(nd)) { showToast('Data inválida. Use o formato AAAA-MM-DD.'); return; }
    const rem = {
      id: uid(),
      enabled: true,
      time: nt,
      text: (text.trim() || 'Lembrete da Luna').slice(0,140),
      date: nd,
      createdAt: nowISO(),
      lastFired: ''
    };
    state.reminders.push(rem);
    saveState();
    renderRemindersSettings();
    showToast('Lembrete adicionado.');
  }

  async function ensureNotificationPermission(showResult = true) {
    if (!('Notification' in window)) {
      if (showResult) showToast('Este navegador não suporta notificações.');
      return false;
    }
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') {
      if (showResult) showToast('Permissão de notificação negada no navegador.');
      return false;
    }
    try {
      const p = await Notification.requestPermission();
      if (p === 'granted') { if (showResult) showToast('Notificações ativadas.'); return true; }
      if (showResult) showToast('Notificações não foram ativadas.');
      return false;
    } catch (e) { return false; }
  }

  function notifyReminder(text) {
    showToast(text);
    if (!state.settings.notificationsEnabled) return;
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    try {
      new Notification('Luna', { body: text, icon: 'icon-192.png' });
    } catch (e) { /* ignore */ }
    markFiredRemotely(text);
  }

  // ---------- Notificações push (Web Push / VAPID) ----------
  // O servidor de push guarda as subscriptions e dispara os lembretes mesmo
  // com o app fechado. A configuração (URL + chave pública VAPID) fica em
  // push-config.json, publicado junto com a PWA.
  const PUSH_CONFIG_URL = './push-config.json';
  let pushConfigCache = null;

  const pushStatusEl = $('#pushStatus');
  const pushEnableBtn = $('#pushEnableBtn');
  const pushDisableBtn = $('#pushDisableBtn');
  const pushTestBtn = $('#pushTestBtn');

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const output = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
    return output;
  }

  function pushSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  function getPushDeviceId() {
    if (!state.settings.pushDeviceId) {
      state.settings.pushDeviceId = uid() + '-' + Math.random().toString(36).slice(2, 8);
      saveState();
    }
    return state.settings.pushDeviceId;
  }

  async function loadPushConfig(force = false) {
    if (pushConfigCache && !force) return pushConfigCache;
    try {
      const res = await fetch(PUSH_CONFIG_URL + '?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const cfg = await res.json();
      if (!cfg || !cfg.serverUrl || !cfg.vapidPublicKey) throw new Error('config incompleta');
      pushConfigCache = cfg;
      return cfg;
    } catch (e) {
      return null;
    }
  }

  function setPushStatus(text, kind) {
    if (!pushStatusEl) return;
    pushStatusEl.textContent = text;
    pushStatusEl.className = 'field-hint' + (kind ? ' push-status-' + kind : '');
  }

  function renderPushState() {
    if (!pushEnableBtn) return;
    const supported = pushSupported();
    const on = !!state.settings.pushEnabled;
    pushEnableBtn.style.display = (!on && supported) ? '' : 'none';
    pushDisableBtn.style.display = on ? '' : 'none';
    pushTestBtn.style.display = on ? '' : 'none';

    if (!supported) {
      setPushStatus('Este navegador/app não suporta push. No Chrome do celular, instale a Luna na tela inicial para ativar.', 'warn');
      return;
    }
    if (on) setPushStatus('Push ativado — você recebe avisos mesmo com o app fechado.', 'ok');
    else setPushStatus('Ative para receber lembretes mesmo com o app fechado.', 'idle');
  }

  async function getPushSubscription() {
    if (!pushSupported()) return null;
    const reg = await navigator.serviceWorker.ready;
    if (!reg.pushManager) return null;
    const existing = await reg.pushManager.getSubscription();
    if (existing) return existing;
    const cfg = await loadPushConfig();
    if (!cfg) throw new Error('Não foi possível carregar a configuração do push.');
    return reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(cfg.vapidPublicKey)
    });
  }

  async function postToPushServer(path, body, cfg) {
    const config = cfg || (await loadPushConfig());
    if (!config) throw new Error('Servidor de push não configurado.');
    const url = String(config.serverUrl).replace(/\/+$/, '') + path;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error('Servidor de push respondeu ' + res.status);
      return await res.json().catch(() => ({}));
    } catch (err) {
      // o endereço do servidor pode ter mudado (o tunnel reinicia):
      // recarrega a configuração e tenta uma vez com o novo endereço
      const fresh = await loadPushConfig(true);
      if (fresh && fresh.serverUrl !== config.serverUrl) {
        const res = await fetch(String(fresh.serverUrl).replace(/\/+$/, '') + path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        if (!res.ok) throw new Error('Servidor de push respondeu ' + res.status);
        return await res.json().catch(() => ({}));
      }
      throw err;
    }
  }

  function reminderItemsForServer() {
    return (state.reminders || []).map((rem) => ({
      id: rem.id,
      time: rem.time || '09:00',
      date: rem.date || '',
      text: rem.text || 'Lembrete da Luna',
      enabled: !!rem.enabled,
      lastFired: rem.lastFired || ''
    }));
  }

  async function syncRemindersToServer() {
    if (!state.settings.pushEnabled) return false;
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      await postToPushServer('/api/reminders', {
        deviceId: getPushDeviceId(),
        timezone,
        items: reminderItemsForServer()
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  async function markFiredRemotely(text) {
    if (!state.settings.pushEnabled) return;
    const rem = (state.reminders || []).find((r) => (r.text || '') === text);
    if (!rem) return;
    try {
      await postToPushServer('/api/mark-fired', {
        deviceId: getPushDeviceId(),
        id: rem.id,
        date: rem.date || '',
        time: rem.time || ''
      });
    } catch (e) { /* ignore */ }
  }

  async function enablePush() {
    if (!pushSupported()) {
      showToast('Push não suportado neste navegador.');
      return;
    }
    const permission = await ensureNotificationPermission(true);
    if (!permission) return;
    setPushStatus('Ativando push...', 'idle');
    try {
      const subscription = await getPushSubscription();
      const json = subscription.toJSON();
      state.settings.pushEndpoint = json.endpoint || '';
      await postToPushServer('/api/subscribe', {
        deviceId: getPushDeviceId(),
        endpoint: json.endpoint,
        keys: json.keys
      });
      state.settings.pushEnabled = true;
      saveState();
      await syncRemindersToServer();
      renderPushState();
      showToast('Notificações push ativadas!');
    } catch (e) {
      setPushStatus('Não foi possível ativar o push: ' + (e && e.message ? e.message : 'erro'), 'error');
      showToast('Falha ao ativar o push.');
    }
  }

  async function disablePush() {
    try {
      if (pushSupported()) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) await sub.unsubscribe();
      }
      if (state.settings.pushDeviceId) {
        await postToPushServer('/api/unsubscribe', { deviceId: state.settings.pushDeviceId });
      }
    } catch (e) { /* ignore */ }
    state.settings.pushEnabled = false;
    state.settings.pushEndpoint = '';
    saveState();
    renderPushState();
    showToast('Push desativado.');
  }

  async function sendPushTest() {
    setPushStatus('Enviando notificação de teste...', 'idle');
    try {
      const res = await postToPushServer('/api/self-test', {
        deviceId: getPushDeviceId(),
        body: 'Teste da Luna. As notificações push estão funcionando! 🌙'
      });
      if (res && res.ok) {
        setPushStatus('Notificação de teste enviada! Confira a barra de notificações.', 'ok');
      } else {
        setPushStatus('O servidor respondeu, mas o envio falhou. Tente novamente.', 'error');
      }
    } catch (e) {
      setPushStatus('Não consegui falar com o servidor de push.', 'error');
      showToast('Servidor de push indisponível.');
    }
  }

  async function initPush() {
    renderPushState();
    if (!state.settings.pushEnabled || !pushSupported()) return;
    try {
      const subscription = await getPushSubscription();
      if (!subscription) { state.settings.pushEnabled = false; saveState(); renderPushState(); return; }
      const json = subscription.toJSON();
      state.settings.pushEndpoint = json.endpoint || '';
      await postToPushServer('/api/subscribe', {
        deviceId: getPushDeviceId(),
        endpoint: json.endpoint,
        keys: json.keys
      });
      await syncRemindersToServer();
      saveState();
      renderPushState();
    } catch (e) {
      // servidor fora do ar: mantém o estado, tenta de novo depois
      setPushStatus('Servidor de push temporariamente indisponível. Os lembretes locais continuam funcionando.', 'warn');
    }
  }

  // Onboarding
  function maybeShowOnboarding(force=false) {
    if (!onboardingModal) return;
    if (!force && state.settings.onboarded) return;
    if (onboardingName) onboardingName.value = state.settings.userName || '';
    if (onboardingSign) onboardingSign.value = state.settings.zodiac || '';
    onboardingModal.style.display = 'flex';
  }
  function closeOnboarding(markDone=true) {
    if (!onboardingModal) return;
    onboardingModal.style.display = 'none';
    if (markDone) { state.settings.onboarded = true; saveState(); }
  }
  function saveOnboarding() {
    const name = onboardingName ? onboardingName.value.trim().slice(0,40) : '';
    const sign = onboardingSign ? onboardingSign.value : '';
    if (name) state.settings.userName = name;
    if (sign) state.settings.zodiac = sign;
    state.settings.onboarded = true;
    saveState();
    setGreeting();
    renderHoroscope(state.settings.zodiac);
    closeOnboarding(true);
    showToast(name ? `Prazer, ${name}!` : 'Personalização salva.');
  }

  // PWA install
  let deferredInstallPrompt = null;
  function setupInstallPrompt() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (installAppBtn) installAppBtn.style.display = 'inline-flex';
      if (installAppBtnSettings) installAppBtnSettings.style.display = 'inline-flex';
    });
    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (installAppBtn) installAppBtn.style.display = 'none';
      if (installAppBtnSettings) installAppBtnSettings.style.display = 'none';
      showToast('Luna instalada!');
    });
  }
  async function triggerInstall() {
    if (!deferredInstallPrompt) {
      showToast('Para instalar, use o menu do navegador (Adicionar à tela inicial).');
      return;
    }
    deferredInstallPrompt.prompt();
    try { await deferredInstallPrompt.userChoice; } catch (e) {}
    deferredInstallPrompt = null;
    if (installAppBtn) installAppBtn.style.display = 'none';
    if (installAppBtnSettings) installAppBtnSettings.style.display = 'none';
  }



  function loadSettingsForm() {
    userNameInput.value = state.settings.userName || '';
    toneSelect.value = state.settings.tone || 'amigavel';
    themeSelect.value = state.settings.theme || 'dark';
    const fontSizeSelect = document.getElementById('fontSizeSelect');
    if (fontSizeSelect) fontSizeSelect.value = state.settings.fontSize || 'normal';
    const accentSelect = document.getElementById('accentSelect');
    if (accentSelect) accentSelect.value = state.settings.accent || 'roxo';
    const ttsToggle = document.getElementById('ttsToggle');
    if (ttsToggle) ttsToggle.checked = !!state.settings.tts;
    const notifToggle = document.getElementById('notifToggle');
    if (notifToggle) notifToggle.checked = !!state.settings.notificationsEnabled;
    const autoBackupToggle = document.getElementById('autoBackupToggle');
    if (autoBackupToggle) autoBackupToggle.checked = state.settings.autoBackupEnabled !== false;
    if (backupReminderToggle) backupReminderToggle.checked = state.settings.backupReminderEnabled !== false;
    if (backupReminderIntervalSelect) backupReminderIntervalSelect.value = String(state.settings.backupReminderIntervalDays || 7);
    renderRemindersSettings();
    renderCustomTags();
    renderAutoBackups();
  }

  function saveSettings() {
    state.settings.userName = userNameInput.value.trim().slice(0, 40);
    state.settings.tone = toneSelect.value;
    state.settings.theme = themeSelect.value;
    const fontSizeSelect = document.getElementById('fontSizeSelect');
    if (fontSizeSelect) state.settings.fontSize = fontSizeSelect.value;
    const accentSelect = document.getElementById('accentSelect');
    if (accentSelect) state.settings.accent = accentSelect.value;
    const ttsToggle = document.getElementById('ttsToggle');
    if (ttsToggle) state.settings.tts = ttsToggle.checked;
    const notifToggle = document.getElementById('notifToggle');
    if (notifToggle) state.settings.notificationsEnabled = notifToggle.checked;
    const autoBackupToggle = document.getElementById('autoBackupToggle');
    if (autoBackupToggle) state.settings.autoBackupEnabled = autoBackupToggle.checked;
    if (backupReminderToggle) state.settings.backupReminderEnabled = backupReminderToggle.checked;
    if (backupReminderIntervalSelect) state.settings.backupReminderIntervalDays = parseInt(backupReminderIntervalSelect.value, 10) || 7;
    saveState();
    applyTheme();
    applyFontSize();
    applyAccent();
    setGreeting();
    renderCustomTags();
    renderAutoBackups();
    showToast('Configurações salvas.');
    if (state.settings.notificationsEnabled) ensureNotificationPermission(false);
  }


  function ensureCustomTagsExist(tags) {
    const list = Array.isArray(tags) ? tags : [];
    if (!state.customTags) state.customTags = [];
    let changed = false;
    list.forEach(t => {
      const n = normalize(t).replace(/^#/, '');
      if (!n) return;
      if (!state.customTags.includes(n)) { state.customTags.push(n); changed = true; }
    });
    if (changed) {
      state.customTags = normalizeTagsInput(state.customTags.join(','));
      renderTagsDatalist();
      renderCustomTags();
    }
  }

  function renderTagsDatalist() {
    const dl = document.getElementById('customTagsDatalist');
    if (dl) {
      dl.innerHTML = (state.customTags || []).map(t => `<option value="${escapeHtml(t)}"></option>`).join('');
    }
    // populate the tag filter dropdowns (notes + tasks)
    const tags = state.customTags || [];
    const fill = (select, label) => {
      if (!select) return;
      const current = select.value;
      select.innerHTML = `<option value="">${label}</option>` +
        tags.map(t => `<option value="${escapeHtml(t)}">#${escapeHtml(t)}</option>`).join('');
      if (tags.includes(current)) select.value = current;
    };
    fill(noteTagFilterSelect, 'Todas as tags');
    fill(taskTagFilterSelect, 'Todas as tags');
  }

  function renderCustomTags() {
    if (!customTagsList) { renderTagsDatalist(); return; }
    const tags = state.customTags || [];
    if (!tags.length) {
      customTagsList.innerHTML = '<p class="empty-state" style="margin-top:10px;">Nenhuma tag personalizada ainda.</p>';
      renderTagsDatalist();
      return;
    }
    customTagsList.innerHTML = tags.map(t => `
      <span class="tag-pill">
        <span>#${escapeHtml(t)}</span>
        <button class="tag-pill-btn" data-action="rename" data-tag="${escapeHtml(t)}" title="Renomear">✏️</button>
        <button class="tag-pill-btn danger" data-action="delete" data-tag="${escapeHtml(t)}" title="Excluir">×</button>
      </span>
    `).join('');
    customTagsList.querySelectorAll('[data-action="rename"]').forEach(btn => {
      btn.addEventListener('click', () => renameCustomTag(btn.dataset.tag));
    });
    customTagsList.querySelectorAll('[data-action="delete"]').forEach(btn => {
      btn.addEventListener('click', () => deleteCustomTag(btn.dataset.tag));
    });
    renderTagsDatalist();
  }

  function addCustomTagFromInput() {
    if (!newTagInput) return;
    const tags = normalizeTagsInput(newTagInput.value);
    if (!tags.length) { showToast('Digite uma tag válida.'); return; }
    const before = (state.customTags || []).length;
    ensureCustomTagsExist(tags);
    if ((state.customTags || []).length === before) showToast('Essa tag já existe.');
    else { saveState({ skipAutoBackup: true }); showToast('Tag adicionada.'); }
    newTagInput.value = '';
    renderCustomTags();
  }

  function renameCustomTag(oldTag) {
    const next = prompt('Renomear tag:', oldTag);
    if (next === null) return;
    const normalized = normalizeTagsInput(next)[0];
    if (!normalized) { showToast('Nome de tag inválido.'); return; }
    if (normalized === oldTag) return;
    if ((state.customTags || []).includes(normalized)) { showToast('Já existe uma tag com esse nome.'); return; }
    state.customTags = (state.customTags || []).map(t => t === oldTag ? normalized : t);
    state.notes.forEach(n => { n.tags = Array.from(new Set((n.tags||[]).map(t => t === oldTag ? normalized : t))); });
    state.tasks.forEach(t => { t.tags = Array.from(new Set((t.tags||[]).map(t => t === oldTag ? normalized : t))); });
    saveState(); renderCustomTags(); renderNotes(); renderTasks(); showToast('Tag renomeada.');
  }

  function deleteCustomTag(tag) {
    if (!confirm(`Excluir a tag "#${tag}"? Ela será removida das notas e tarefas.`)) return;
    state.customTags = (state.customTags || []).filter(t => t !== tag);
    state.notes.forEach(n => { n.tags = (n.tags||[]).filter(t => t !== tag); });
    state.tasks.forEach(t => { t.tags = (t.tags||[]).filter(t => t !== tag); });
    saveState(); renderCustomTags(); renderNotes(); renderTasks(); showToast('Tag excluída.');
  }

  function renderAutoBackups() {
    if (lastExportInfo) {
      const last = state.settings.lastExportAt;
      const next = state.settings.backupReminderEnabled
        ? (state.settings.backupReminderIntervalDays || 7)
        : 0;
      lastExportInfo.textContent = last
        ? `Último backup exportado: ${formatDateTime(last)}${next ? ` • próximo lembrete em ${next} dia(s)` : ''}`
        : 'Nenhum backup exportado ainda. Exports manuais são recomendados de tempos em tempos.';
    }
    if (!autoBackupsList) return;
    const list = state.autoBackups || [];
    if (!list.length) {
      autoBackupsList.innerHTML = '<p class="empty-state">Nenhum backup automático local ainda.</p>';
      return;
    }
    autoBackupsList.innerHTML = list.map(b => `
      <div class="backup-item">
        <div class="backup-main">
          <div class="backup-title">${escapeHtml(b.label || 'Backup')} • ${escapeHtml(formatDateTime(b.time))}</div>
          <div class="backup-meta">${Math.max(1, Math.round((b.size||0)/1024))} KB</div>
        </div>
        <div class="backup-actions">
          <button class="btn ghost small" data-action="restore" data-id="${escapeHtml(b.id)}">Restaurar</button>
          <button class="btn ghost small danger" data-action="delete" data-id="${escapeHtml(b.id)}">Excluir</button>
        </div>
      </div>
    `).join('');
    autoBackupsList.querySelectorAll('[data-action="restore"]').forEach(btn => btn.addEventListener('click', () => restoreAutoBackup(btn.dataset.id)));
    autoBackupsList.querySelectorAll('[data-action="delete"]').forEach(btn => btn.addEventListener('click', () => deleteAutoBackup(btn.dataset.id)));
  }
  function handleReset() {
    if (!confirm('Tem certeza que deseja apagar TODOS os dados da Luna (conversas, anotações, tarefas, humor e configurações)? Essa ação não pode ser desfeita.')) return;
    resetState();
    applyTheme();
    applyFontSize();
    applyAccent();
    loadSettingsForm();
    setGreeting();
    renderMessages();
    renderNotes();
    renderTasks();
    renderMoodHistory();
    renderFavorites();
    renderDailyAdvice();
    renderHoroscope(state.settings.zodiac);
    renderRemindersSettings();
    renderCustomTags();
    renderAutoBackups();
    maybeShowOnboarding(true);
    showToast('Todos os dados foram apagados.');
  }

  function exportData() {
    try {
      const data = JSON.stringify(state, null, 2);
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `luna-backup-${dayKey()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      state.settings.lastExportAt = new Date().toISOString();
      saveState({ skipAutoBackup: true });
      renderAutoBackups();
      showToast('Backup exportado.');
    } catch (e) {
      showToast('Não foi possível exportar o backup.');
    }
  }

  function importData(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!parsed || typeof parsed !== 'object') throw new Error('invalid');
        // merge safely with defaults
        const base = defaultState();
        const cleanItems = (arr) => (Array.isArray(arr) ? arr : [])
          .filter(item => item && typeof item === 'object')
          .map(item => ({ ...item, id: String(item.id || uid()) }));
        state = {
          ...base,
          ...parsed,
          settings: { ...base.settings, ...(parsed.settings || {}) },
          messages: cleanItems(parsed.messages),
          notes: cleanItems(parsed.notes),
          tasks: cleanItems(parsed.tasks).map(t => ({ ...t, tags: Array.isArray(t.tags) ? t.tags : [], priority: t.priority || 'media', due: t.due || '', done: !!t.done })),
          moods: cleanItems(parsed.moods),
          favorites: cleanItems(parsed.favorites),
          reminders: Array.isArray(parsed.reminders) ? parsed.reminders : base.reminders,
          customTags: Array.isArray(parsed.customTags) ? normalizeTagsInput(parsed.customTags.join(',')) : base.customTags,
          autoBackups: Array.isArray(parsed.autoBackups) ? parsed.autoBackups.slice(0, 10) : base.autoBackups,
          dailyAdvice: (parsed.dailyAdvice && typeof parsed.dailyAdvice === 'object') ? parsed.dailyAdvice : base.dailyAdvice
        };
        saveState();
        applyTheme();
        applyFontSize();
        applyAccent();
        loadSettingsForm();
        setGreeting();
        renderMessages();
        renderNotes();
        renderTasks();
        renderMoodHistory();
        renderFavorites();
        renderDailyAdvice();
        renderHoroscope(state.settings.zodiac);
        renderCustomTags();
        renderAutoBackups();
        showToast('Backup importado com sucesso.');
      } catch (e) {
        showToast('Arquivo de backup inválido.');
      }
    };
    reader.readAsText(file);
  }

  // ---------- Daily advice ----------
  function renderDailyAdvice() {
    const d = getDailyAdvice();
    dailyAdviceText.textContent = `"${d.text}"`;
  }

  // ---------- Update checker ----------
  function normalizeVersion(v) {
    return String(v || '').trim().replace(/^v/i, '');
  }

  function compareVersions(a, b) {
    const pa = normalizeVersion(a).split('.').map(n => parseInt(n, 10) || 0);
    const pb = normalizeVersion(b).split('.').map(n => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const na = pa[i] || 0;
      const nb = pb[i] || 0;
      if (na > nb) return 1;
      if (na < nb) return -1;
    }
    return 0;
  }

  function setUpdateStatus(text, type) {
    if (!updateStatus) return;
    updateStatus.textContent = text;
    updateStatus.className = `update-status ${type || ''}`.trim();
  }

  async function checkForUpdates(manual = true) {
    if (appVersionLabel) appVersionLabel.textContent = APP_VERSION;
    if (checkUpdateBtn) checkUpdateBtn.disabled = true;
    setUpdateStatus('Verificando atualizações...', 'muted');

    // Try remote latest release from GitHub; fall back to local version.json when offline/unavailable
    try {
      const res = await fetch(LATEST_RELEASE_API, {
        headers: { 'Accept': 'application/vnd.github+json' },
        cache: 'no-store'
      });
      if (!res.ok) throw new Error('http ' + res.status);
      const data = await res.json();
      const latest = normalizeVersion(data.tag_name || data.name || '');
      const url = data.html_url || REPO_RELEASES_URL;
      if (!latest) throw new Error('no version');

      if (compareVersions(latest, APP_VERSION) > 0) {
        setUpdateStatus(`Nova versão disponível: v${latest}. `, 'warn');
        if (updateStatus) {
          const a = document.createElement('a');
          a.href = url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = 'Baixar atualização';
          a.className = 'update-link';
          updateStatus.appendChild(a);
        }
        // no celular/PWA: tenta atualizar o app direto, sem download
        checkServiceWorkerUpdate(true);
        if (manual) showToast(`Atualização disponível: v${latest}`);
      } else {
        setUpdateStatus(`Você está na versão mais recente (v${APP_VERSION}).`, 'ok');
        if (manual) showToast('Você já está na versão mais recente.');
      }
      return;
    } catch (e) {
      // fallback: local version.json (useful for offline/PWA)
      try {
        const res2 = await fetch('./version.json', { cache: 'no-store' });
        if (res2.ok) {
          const local = await res2.json();
          const latestLocal = normalizeVersion(local.version || '');
          if (latestLocal && compareVersions(latestLocal, APP_VERSION) > 0) {
            setUpdateStatus(`Nova versão disponível: v${latestLocal}.`, 'warn');
          } else {
            setUpdateStatus(`Versão atual: v${APP_VERSION}. (Sem conexão para verificar online)`, 'muted');
          }
          if (manual) showToast('Verificação concluída (modo offline).');
          return;
        }
      } catch (_) { /* ignore */ }
      setUpdateStatus(`Não foi possível verificar agora. Versão atual: v${APP_VERSION}.`, 'muted');
      if (manual) showToast('Não foi possível verificar atualizações.');
    } finally {
      if (checkUpdateBtn) checkUpdateBtn.disabled = false;
    }
  }

  // ---------- Event wiring ----------
  // ---------- Voice ----------
  let recognition = null;
  let recognizing = false;

  function setupVoice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      if (micBtn) micBtn.style.display = 'none';
      return;
    }
    recognition = new SR();
    recognition.lang = 'pt-BR';
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onstart = () => {
      recognizing = true;
      if (micBtn) micBtn.classList.add('listening');
      showToast('Ouvindo... pode falar.');
    };
    recognition.onend = () => {
      recognizing = false;
      if (micBtn) micBtn.classList.remove('listening');
    };
    recognition.onerror = (e) => {
      recognizing = false;
      if (micBtn) micBtn.classList.remove('listening');
      if (e.error !== 'no-speech' && e.error !== 'aborted') showToast('Não consegui ouvir. Tente novamente.');
    };
    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      chatInput.value = transcript;
      autoResizeTextarea();
      // if final result, send automatically
      const last = event.results[event.results.length - 1];
      if (last && last.isFinal) {
        setTimeout(() => { if (chatInput.value.trim()) handleSend(); }, 250);
      }
    };
  }

  function toggleMic() {
    if (!recognition) { showToast('Reconhecimento de voz não suportado neste dispositivo.'); return; }
    if (recognizing) { try { recognition.stop(); } catch (e) {} return; }
    try { recognition.start(); } catch (e) { showToast('Não foi possível iniciar o microfone.'); }
  }

  function bindEvents() {
    // Toast com ação (ex.: atualizar o app)
    bindToastAction();

    // Sidebar
    menuBtn.addEventListener('click', openSidebar);
    closeSidebarBtn.addEventListener('click', closeSidebar);
    overlay.addEventListener('click', closeSidebar);

    navItems.forEach(btn => {
      btn.addEventListener('click', () => showView(btn.dataset.view));
    });

    // Chat
    sendBtn.addEventListener('click', handleSend);
    chatInput.addEventListener('input', autoResizeTextarea);
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    });
    clearChatBtn.addEventListener('click', () => clearChat(true));
    if (micBtn) micBtn.addEventListener('click', toggleMic);

    suggestionChips.forEach(chip => {
      chip.addEventListener('click', () => {
        const msg = chip.dataset.msg || chip.textContent;
        chatInput.value = msg;
        autoResizeTextarea();
        if (msg.endsWith(' ')) {
          chatInput.focus();
        } else {
          handleSend();
        }
      });
    });

    // Advice
    randomAdviceBtn.addEventListener('click', () => showAdvice(null));
    copyAdviceBtn.addEventListener('click', copyCurrentAdvice);
    if (shareAdviceBtn) shareAdviceBtn.addEventListener('click', shareCurrentAdvice);
    adviceCategoryBtns.forEach(btn => {
      btn.addEventListener('click', () => showAdvice(btn.dataset.category));
    });

    // Notes
    addNoteBtn.addEventListener('click', addNote);
    noteInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        addNote();
      }
    });
    if (noteSearchInput) noteSearchInput.addEventListener('input', renderNotes);
    if (noteFilterSelect) noteFilterSelect.addEventListener('change', renderNotes);
    if (noteTagFilterInput) noteTagFilterInput.addEventListener('input', renderNotes);
    if (noteTagFilterSelect) noteTagFilterSelect.addEventListener('change', renderNotes);

    // Tasks
    addTaskBtn.addEventListener('click', addTask);
    taskInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addTask();
      }
    });
    if (taskSearchInput) taskSearchInput.addEventListener('input', renderTasks);
    if (taskStatusFilter) taskStatusFilter.addEventListener('change', renderTasks);
    if (taskPriorityFilter) taskPriorityFilter.addEventListener('change', renderTasks);
    if (taskSortSelect) taskSortSelect.addEventListener('change', renderTasks);
    if (taskTagFilterSelect) taskTagFilterSelect.addEventListener('change', renderTasks);
    if (clearDoneTasksBtn) clearDoneTasksBtn.addEventListener('click', clearDoneTasks);

    // Mood
    moodCards.forEach(card => {
      card.addEventListener('click', () => {
        handleMoodSelect(card.dataset.mood, card.dataset.label, card.dataset.emoji);
      });
    });

    // Horoscope
    zodiacCards.forEach(card => {
      card.addEventListener('click', () => renderHoroscope(card.dataset.sign));
    });
    if (horoscopeTodayBtn) horoscopeTodayBtn.addEventListener('click', () => {
      if (!state.settings.zodiac) { showToast('Selecione um signo primeiro.'); return; }
      renderHoroscope(state.settings.zodiac);
      showToast('Horóscopo do dia atualizado.');
    });
    if (copyHoroscopeBtn) copyHoroscopeBtn.addEventListener('click', copyHoroscope);
    if (compatBtn) compatBtn.addEventListener('click', showCompatibility);

    // Settings
    saveSettingsBtn.addEventListener('click', saveSettings);
    resetDataBtn.addEventListener('click', handleReset);
    if (exportDataBtn) exportDataBtn.addEventListener('click', exportData);
    if (importDataBtn && importFileInput) {
      importDataBtn.addEventListener('click', () => importFileInput.click());
      importFileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        importData(file);
        importFileInput.value = '';
      });
    }
    if (checkUpdateBtn) checkUpdateBtn.addEventListener('click', () => checkForUpdates(true));
    if (addReminderBtn) addReminderBtn.addEventListener('click', addReminderManual);
    if (notifToggle) notifToggle.addEventListener('change', () => { if (notifToggle.checked) ensureNotificationPermission(true); });
    if (pushEnableBtn) pushEnableBtn.addEventListener('click', enablePush);
    if (pushDisableBtn) pushDisableBtn.addEventListener('click', disablePush);
    if (pushTestBtn) pushTestBtn.addEventListener('click', sendPushTest);
    if (openOnboardingBtn) openOnboardingBtn.addEventListener('click', () => maybeShowOnboarding(true));
    if (onboardingSaveBtn) onboardingSaveBtn.addEventListener('click', saveOnboarding);
    if (onboardingSkipBtn) onboardingSkipBtn.addEventListener('click', () => { closeOnboarding(true); showToast('Você pode personalizar depois nas Configurações.'); });
    if (installAppBtn) installAppBtn.addEventListener('click', triggerInstall);
    if (installAppBtnSettings) installAppBtnSettings.addEventListener('click', triggerInstall);
    if (addCustomTagBtn) addCustomTagBtn.addEventListener('click', addCustomTagFromInput);
    if (newTagInput) newTagInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomTagFromInput(); } });
    if (createSnapshotBtn) createSnapshotBtn.addEventListener('click', createManualSnapshot);

    // Close sidebar on ESC
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeSidebar();
    });
  }

  // ---------- Service worker (PWA/offline) ----------
  let swRegistration = null;
  let waitingWorker = null;
  let reloadingForUpdate = false;

  function applyAppUpdate() {
    if (reloadingForUpdate) return;
    if (!waitingWorker) {
      checkServiceWorkerUpdate(true);
      return;
    }
    reloadingForUpdate = true;
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    // se o navegador não troca o controller, recarrega assim mesmo
    setTimeout(() => window.location.reload(), 800);
  }

  function checkServiceWorkerUpdate(force = false) {
    if (!swRegistration) return;
    swRegistration.update().catch(() => {});
  }

  function watchServiceWorker(reg) {
    swRegistration = reg;
    if (reg.waiting && navigator.serviceWorker.controller) {
      waitingWorker = reg.waiting;
      showToast('Nova versão disponível — toque aqui para atualizar.', { label: 'Atualizar', onClick: applyAppUpdate });
    }
    reg.addEventListener('updatefound', () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          waitingWorker = installing;
          showToast('Nova versão disponível — toque aqui para atualizar.', { label: 'Atualizar', onClick: applyAppUpdate });
        }
      });
    });
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').then((reg) => {
          watchServiceWorker(reg);
          checkServiceWorkerUpdate();
        }).catch(() => {
          // SW registration may fail on file://; app still works
        });
      });
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloadingForUpdate) window.location.reload();
      });
      // checa por versão nova quando o app volta para o primeiro plano
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkServiceWorkerUpdate();
      });
    }
  }

  // ---------- Init / Reminders ----------
  function checkReminder() {
    try {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2,'0');
      const mm = String(now.getMinutes()).padStart(2,'0');
      const current = `${hh}:${mm}`;
      const today = dayKey(now);
      let changed = false;

      // New multi reminders
      for (const rem of (state.reminders || [])) {
        if (!rem.enabled) continue;
        if (rem.date && rem.date !== today) continue;
        const fireKey = rem.date ? `${rem.date} ${rem.time}` : `${today} ${rem.time}`;
        if (rem.lastFired === fireKey) continue;

        const isExact = rem.time === current;
        let catchUp = false;
        if (!isExact && rem.time < current) {
          // recupera o aviso perdido enquanto o app estava fechado (só se o lembrete
          // já existia antes do horário agendado)
          const created = rem.createdAt ? new Date(rem.createdAt) : null;
          const scheduled = new Date(`${rem.date || today}T${rem.time}:00`);
          let createdBefore;
          if (!created || Number.isNaN(created.getTime())) createdBefore = !!rem.date;
          else createdBefore = created <= scheduled;
          catchUp = !Number.isNaN(scheduled.getTime()) && createdBefore;
        }
        if (!isExact && !catchUp) continue;

        rem.lastFired = fireKey;
        changed = true;
        notifyReminder(rem.text || 'Lembrete da Luna');
        if (rem.date && rem.date === today) rem.enabled = false; // one-off
      }

      // Legacy fallback
      if (state.settings.reminderEnabled && state.settings.reminderTime === current && state.reminderLastFired !== today) {
        state.reminderLastFired = today;
        changed = true;
        notifyReminder(state.settings.reminderText || 'Hora de cuidar de você.');
      }

      if (changed) saveState();
    } catch (e) { /* ignore */ }
  }

  function startReminderLoop() {
    checkReminder();
    setInterval(checkReminder, 30000);
  }

  function init() {
    applyTheme();
    applyFontSize();
    applyAccent();
    setGreeting();
    loadSettingsForm();
    renderDailyAdvice();
    renderMessages();
    renderNotes();
    renderTasks();
    renderMoodHistory();
    renderFavorites();
    renderCustomTags();
    renderAutoBackups();
    showAdvice(null);
    bindEvents();
    setupVoice();
    setupInstallPrompt();
    registerServiceWorker();
    if (appVersionLabel) appVersionLabel.textContent = APP_VERSION;
    renderHoroscope(state.settings.zodiac);
    setTimeout(() => { checkForUpdates(false); }, 1200);
    setTimeout(() => { checkBackupReminder(); }, 2500);
    setTimeout(() => { initPush(); }, 1800);
    startReminderLoop();
    maybeShowOnboarding(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
