/* ==========================================
   LUNA - Assistente Virtual
   Funciona offline, dados salvos no localStorage
   ========================================== */

(() => {
  'use strict';

  const APP_VERSION = '1.3.8';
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
    reminderLastFired: ''
  });

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return { ...defaultState(), ...parsed, settings: { ...defaultState().settings, ...(parsed.settings || {}) } };
    } catch (e) {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // ignore quota errors
    }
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
    const pool = category && ADVICE[category] ? ADVICE[category] : Object.values(ADVICE).flat();
    return { text: pick(pool), category: category || pick(Object.keys(ADVICE)) };
  }

  function getAdviceForCategory(category) {
    const pool = ADVICE[category] || [];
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
      { cat: 'amor', keys: ['amor', 'paixao', 'crush', 'ficante', 'ex namorado', 'ex namorada', 'romance', 'coracao partido', 'apaixonado', 'apaixonada'] },
      { cat: 'ansiedade', keys: ['ansiedade', 'ansioso', 'ansiosa', 'nervoso', 'nervosa', 'preocupado', 'preocupada', 'medo', 'panico', 'estresse', 'estressado', 'estressada', 'angustia'] },
      { cat: 'motivacao', keys: ['motivacao', 'motivar', 'desmotivado', 'desmotivada', 'desanimado', 'desanimada', 'preguica', 'forca', 'nao consigo', 'desistir'] },
      { cat: 'relacionamentos', keys: ['relacionamento', 'namoro', 'namorado', 'namorada', 'amigo', 'amiga', 'briga', 'termino', 'conversa dificil', 'ciume', 'casamento'] },
      { cat: 'familia', keys: ['familia', 'pai', 'mae', 'irmao', 'irma', 'filho', 'filha', 'pais', 'parentes'] },
      { cat: 'estudos', keys: ['estudo', 'estudar', 'prova', 'escola', 'faculdade', 'enem', 'vestibular', 'materia', 'nota', 'concurso', 'aprender'] },
      { cat: 'trabalho', keys: ['trabalho', 'emprego', 'chefe', 'colega', 'carreira', 'entrevista', 'produtividade', 'projeto'] },
      { cat: 'financas', keys: ['dinheiro', 'financeiro', 'financas', 'divida', 'gasto', 'gastos', 'economizar', 'poupar', 'salario', 'contas'] },
      { cat: 'saude', keys: ['saude', 'doente', 'dor', 'sono', 'dormir', 'exercicio', 'alimentacao', 'cansaco fisico'] },
      { cat: 'autoestima', keys: ['autoestima', 'inseguro', 'insegura', 'feio', 'feia', 'nao gosto de mim', 'confianca', 'me comparar', 'comparacao'] },
      { cat: 'organizacao', keys: ['organizacao', 'organizar', 'rotina', 'planejar', 'planejamento', 'tempo', 'procrastinacao', 'procrastinar', 'bagunca', 'foco'] },
      { cat: 'vida', keys: ['vida', 'futuro', 'decisao', 'escolha', 'proposito', 'sentido', 'cansado', 'cansada', 'triste', 'sozinho', 'sozinha'] }
    ];
    for (const item of map) {
      if (item.keys.some(k => n.includes(k))) return item.cat;
    }
    return null;
  }

  function wantsAdvice(text) {
    const n = normalize(text);
    const keys = ['conselho', 'me aconselha', 'aconselha', 'o que eu faco', 'o que fazer', 'me ajuda', 'ajuda', 'dica', 'orienta', 'sugestao', 'me orienta', 'como lidar'];
    return keys.some(k => n.includes(k));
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

  function isMoodReport(text) {
    const n = normalize(text);
    return n.includes('estou triste') || n.includes('estou ansioso') || n.includes('estou ansiosa') || n.includes('estou cansado') || n.includes('estou cansada') || n.includes('estou mal') || n.includes('estou feliz') || n.includes('estou bem') || n.includes('me sentindo');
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

  function buildAdviceResponse(category, userText) {
    const picked = category ? getAdviceForCategory(category) : getRandomAdvice(null);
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
      const greeting = toneWrap({
        amigavel: `Oi${getUserName() ? ', ' + getUserName() : ''}! Que bom te ver por aqui. Como posso te ajudar hoje?`,
        direta: `Olá${getUserName() ? ', ' + getUserName() : ''}. Como posso ajudar?`,
        motivacional: `Oi${getUserName() ? ', ' + getUserName() : ''}! Hoje é um bom dia para dar um passo importante. Como posso te ajudar?`
      });
      return greeting;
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

    if (isTimeQuestion(text)) {
      return `Agora são ${formatTime(new Date())}.`;
    }

    if (isDateQuestion(text)) {
      return `Hoje é ${formatDateLong(new Date())}.`;
    }

    if (isThanks(text)) {
      return toneWrap({
        amigavel: `De nada! Fico feliz em ajudar. Se precisar, estou por aqui. 💜`,
        direta: `De nada. Se precisar de mais algo, estou aqui.`,
        motivacional: `De nada! Conte comigo sempre que precisar dar o próximo passo. 💜`
      });
    }

    // Mood report / feeling
    if (isMoodReport(text)) {
      const cat = detectCategory(text) || (n.includes('feliz') || n.includes('bem') ? null : 'vida');
      if (n.includes('feliz') || n.includes('estou bem')) {
        return toneWrap({
          amigavel: `Que bom saber disso${getUserName() ? ', ' + getUserName() : ''}! Aproveite esse momento e, se quiser, me conte o que está deixando seu dia bom.`,
          direta: `Bom saber que você está bem. Quer aproveitar para planejar algo importante hoje?`,
          motivacional: `Maravilha! Use essa energia boa para avançar em algo que importa para você.`
        });
      }
      const support = toneWrap({
        amigavel: `${namePrefix()}sinto muito que você esteja se sentindo assim. Seus sentimentos são válidos.`,
        direta: `${namePrefix()}entendi como você está se sentindo. Vamos focar no que pode ajudar agora.`,
        motivacional: `${namePrefix()}obrigada por confiar em mim. Mesmo em dias difíceis, você tem força para cuidar de si.`
      });
      const advice = cat ? `\n\n"${getAdviceForCategory(cat).text}"` : `\n\n"${pick(GENERAL_TIPS)}"`;
      return `${support}${advice}\n\nSe quiser, você também pode registrar seu humor na aba "Meu humor".`;
    }

    // Set name by chat
    const nameMatch = text.match(/(?:meu nome e|me chamo|pode me chamar de|me chame de)\s+(.+)/i);
    if (nameMatch) {
      const newName = nameMatch[1].trim().replace(/[.!?]+$/,'').slice(0,40);
      if (newName) {
        state.settings.userName = newName;
        saveState();
        setGreeting();
        return `Prazer, ${newName}! Vou te chamar assim a partir de agora.`;
      }
    }

    // Change tone by chat
    if (n.includes('tom direto') || n.includes('modo direto')) { state.settings.tone='direta'; saveState(); return 'Pronto! Mudei meu tom para direto e objetivo.'; }
    if (n.includes('tom amigavel') || n.includes('modo amigavel')) { state.settings.tone='amigavel'; saveState(); return 'Pronto! Mudei meu tom para amigável e acolhedor.'; }
    if (n.includes('tom motivacional') || n.includes('modo motivacional')) { state.settings.tone='motivacional'; saveState(); return 'Pronto! Mudei meu tom para motivacional.'; }

    // Breathing exercise
    if (n.includes('respirar') || n.includes('respiracao') || n.includes('exercicio de respiracao')) {
      return `Vamos fazer um exercício rápido de respiração:\n\n- Inspire pelo nariz por **4 segundos**\n- Segure o ar por **4 segundos**\n- Solte pela boca por **6 segundos**\n\nRepita por 5 ciclos. Se quiser, eu também posso te dar um conselho sobre ansiedade.`;
    }

    // Reminder via chat
    const remMatch = n.match(/lembrar (?:de )?(.+?)\s+(?:as|às)\s+(\d{1,2})(?::|h)?(\d{2})?/);
    if (remMatch) {
      const textR = remMatch[1].trim();
      const hh = String(Math.min(23, parseInt(remMatch[2],10))).padStart(2,'0');
      const mm = String(Math.min(59, parseInt(remMatch[3] || '0',10))).padStart(2,'0');
      state.settings.reminderEnabled = true;
      state.settings.reminderTime = `${hh}:${mm}`;
      state.settings.reminderText = textR.slice(0,140);
      saveState();
      return `Lembrete ativado para ${hh}:${mm}: "${state.settings.reminderText}". (O aviso aparece quando o app estiver aberto.)`;
    }

    // Horoscope
    if (n.includes('horoscopo') || n.includes('signo')) {
      const signMap = [
        ['aries', ['aries', 'ariano', 'ariana']],
        ['touro', ['touro', 'taurino', 'taurina']],
        ['gemeos', ['gemeos', 'geminiano', 'geminiana']],
        ['cancer', ['cancer', 'canceriano', 'canceriana']],
        ['leao', ['leao', 'leonino', 'leonina']],
        ['virgem', ['virgem', 'virginiano', 'virginiana']],
        ['libra', ['libra', 'libriano', 'libriana']],
        ['escorpiao', ['escorpiao', 'escorpiano', 'escorpiana']],
        ['sagitario', ['sagitario', 'sagitariano', 'sagitariana']],
        ['capricornio', ['capricornio', 'capricorniano', 'capricorniana']],
        ['aquario', ['aquario', 'aquariano', 'aquariana']],
        ['peixes', ['peixes', 'pisciano', 'pisciana']]
      ];
      let found = null;
      for (const [key, keys] of signMap) {
        if (keys.some(k => n.includes(k))) { found = key; break; }
      }
      const signKey = found || state.settings.zodiac;
      if (!signKey) {
        return `Posso te mostrar o horóscopo do dia. Qual é o seu signo? (Ex.: "horóscopo de áries")`;
      }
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
      return `Aqui vai o que eu posso fazer:\n\n- **Conselhos**: "me dê um conselho de amor" (ou outro tema)\n- **Horóscopo**: "horóscopo de áries" / "meu horóscopo"\n- **Anotar**: "anotar comprar leite"\n- **Tarefa**: "tarefa estudar 30 minutos"\n- **Concluir/remover tarefa**: "concluir tarefa estudar" / "apagar tarefa estudar"\n- **Lembrete**: "lembrar de beber água às 14:00"\n- **Salvar conselho**: "salvar esse conselho"\n- **Seu nome**: "meu nome é Ana"\n- **Tom**: "tom direto / amigável / motivacional"\n- **Respiração**: "fazer exercício de respiração"\n- **Hora/data**: "que horas são?" / "que dia é hoje?"\n\nVocê também pode usar as abas para Conselhos, Horóscopo, Anotações, Tarefas, Humor e Configurações.`;
    }

    // Save advice to favorites by chat
    if (n.includes('salvar') && n.includes('conselho')) {
      const last = [...state.messages].reverse().find(m => m.role === 'assistant' && m.text.includes('"'));
      if (last) {
        const match = last.text.match(/"([^"]{10,})"/);
        if (match) {
          const textFav = match[1];
          if (!state.favorites.some(f => f.text === textFav)) {
            state.favorites.unshift({ id: uid(), text: textFav, category: detectCategory(last.text) || 'vida', time: nowISO() });
            saveState();
          }
          return `Pronto, salvei esse conselho nos seus favoritos. Você pode ver na aba "Conselhos".`;
        }
      }
      return `Não encontrei um conselho recente para salvar. Peça um conselho primeiro e depois diga "salvar conselho".`;
    }

    // Create note by chat: "anotar ..." / "anote ..."
    if (n.startsWith('anotar ') || n.startsWith('anote ') || n.startsWith('lembrete ') || n.startsWith('nota ')) {
      const content = extractAfter(text, ['anotar', 'anote', 'lembrete', 'nota']);
      if (content) {
        state.notes.unshift({ id: uid(), text: content, time: nowISO() });
        saveState();
        renderNotes();
        return `Anotado! Salvei na aba "Anotações": "${content}"`;
      }
    }
    if (n.includes('anotar') || n.includes('anotacao') || n.includes('lembrete')) {
      return `Posso anotar para você. Escreva assim: *"anotar comprar leite"* — ou use a aba "Anotações".`;
    }

    // Create task by chat: "tarefa ..." / "adicionar tarefa ..."
    if (n.startsWith('tarefa ') || n.startsWith('adicionar tarefa ') || n.startsWith('nova tarefa ')) {
      const content = extractAfter(text, ['adicionar tarefa', 'nova tarefa', 'tarefa']);
      if (content) {
        state.tasks.unshift({ id: uid(), text: content, done: false, time: nowISO() });
        saveState();
        renderTasks();
        return `Tarefa adicionada: "${content}". Você pode marcar como concluída na aba "Tarefas".`;
      }
    }
    if (n.includes('tarefa') || n.includes('to do') || n.includes('afazer') || n.includes('a fazer')) {
      return `Posso criar uma tarefa. Escreva assim: *"tarefa estudar 30 minutos"* — ou use a aba "Tarefas".`;
    }

    // Default helpful response
    return toneWrap({
      amigavel: `${namePrefix()}entendi. Posso te ajudar de algumas formas:\n\n- Me peça um **conselho** (ex.: "conselho de amor" ou "conselho sobre ansiedade")\n- Veja seu **horóscopo** (ex.: "horóscopo de peixes")\n- Crie **anotações** e **tarefas** pelo chat\n- Defina um **lembrete** (ex.: "lembrar de beber água às 14:00")\n- Pergunte a **hora** ou a **data**\n\nO que você gostaria de fazer agora?`,
      direta: `${namePrefix()}posso ajudar com:\n\n- Conselhos por tema (amor, estudos, trabalho etc.)\n- Horóscopo do dia\n- Anotações e tarefas pelo chat\n- Lembretes, hora e data\n\nDiga o que você precisa.`,
      motivacional: `${namePrefix()}estou aqui com você. Podemos dar um passo agora:\n\n- Um **conselho** para o que você está vivendo\n- Seu **horóscopo do dia**\n- Organizar **tarefas/anotações**\n- Criar um **lembrete** de cuidado\n\nO que você escolhe?`
    });
  }


    // Advice request (fallback when user asks for advice generally)
    const category = detectCategory(text);
    if (wantsAdvice(text) || category) {
      return buildAdviceResponse(category, text);
    }

    // Save advice to favorites by chat
    if (n.includes('salvar') && n.includes('conselho')) {
      const last = [...state.messages].reverse().find(m => m.role === 'assistant' && m.text.includes('"'));
      if (last) {
        const match = last.text.match(/"([^"]{10,})"/);
        if (match) {
          const textFav = match[1];
          if (!state.favorites.some(f => f.text === textFav)) {
            state.favorites.unshift({ id: uid(), text: textFav, category: detectCategory(last.text) || 'vida', time: nowISO() });
            saveState();
          }
          return `Pronto, salvei esse conselho nos seus favoritos. Você pode ver na aba "Conselhos".`;
        }
      }
      return `Não encontrei um conselho recente para salvar. Peça um conselho primeiro e depois diga "salvar conselho".`;
    }

    // Create note by chat: "anotar ..." / "anote ..."
    if (n.startsWith('anotar ') || n.startsWith('anote ') || n.startsWith('lembrete ') || n.startsWith('nota ')) {
      const content = extractAfter(text, ['anotar', 'anote', 'lembrete', 'nota']);
      if (content) {
        state.notes.unshift({ id: uid(), text: content, time: nowISO() });
        saveState();
        renderNotes();
        return `Anotado! Salvei na aba "Anotações": "${content}"`;
      }
    }
    if (n.includes('anotar') || n.includes('anotacao') || n.includes('lembrete')) {
      return `Posso anotar para você. Escreva assim: *"anotar comprar leite"* — ou use a aba "Anotações".`;
    }

    // Create task by chat: "tarefa ..." / "adicionar tarefa ..."
    if (n.startsWith('tarefa ') || n.startsWith('adicionar tarefa ') || n.startsWith('nova tarefa ')) {
      const content = extractAfter(text, ['adicionar tarefa', 'nova tarefa', 'tarefa']);
      if (content) {
        state.tasks.unshift({ id: uid(), text: content, done: false, time: nowISO() });
        saveState();
        renderTasks();
        return `Tarefa adicionada: "${content}". Você pode marcar como concluída na aba "Tarefas".`;
      }
    }
    if (n.includes('tarefa') || n.includes('to do') || n.includes('afazer') || n.includes('a fazer')) {
      return `Posso criar uma tarefa. Escreva assim: *"tarefa estudar 30 minutos"* — ou use a aba "Tarefas".`;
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

  const taskInput = $('#taskInput');
  const addTaskBtn = $('#addTaskBtn');
  const tasksList = $('#tasksList');
  const tasksSummary = $('#tasksSummary');
  const taskSearchInput = $('#taskSearchInput');
  const clearDoneTasksBtn = $('#clearDoneTasksBtn');

  const moodCards = $$('.mood-card[data-mood]');
  const moodResponseText = $('#moodResponseText');
  const moodHistory = $('#moodHistory');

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

  const toastEl = $('#toast');

  // ---------- UI helpers ----------
  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }

  function scrollChatToBottom(smooth = true) {
    requestAnimationFrame(() => {
      chatMessages.scrollTo({ top: chatMessages.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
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
    if (viewName === 'mood') renderMoodHistory();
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
    wrap.className = 'message bot';
    wrap.id = 'typingIndicator';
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
    const el = $('#typingIndicator');
    if (el) el.remove();
  }

  function addUserMessage(text, persist = true) {
    const msg = { role: 'user', text, time: nowISO() };
    if (persist) {
      state.messages.push(msg);
      saveState();
    }
    appendMessageEl('user', text, msg.time, true);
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
      saveState();
    }
    appendMessageEl('assistant', text, msg.time, true);
    speakText(text);
  }

  function handleSend() {
    const text = chatInput.value.trim();
    if (!text) return;
    chatInput.value = '';
    autoResizeTextarea();
    addUserMessage(text, true);
    sendBtn.disabled = true;

    // Simulate thinking
    appendTypingIndicator();
    const delay = 450 + Math.min(text.length * 8, 900);
    setTimeout(() => {
      removeTypingIndicator();
      const reply = generateResponse(text);
      addBotMessage(reply, true);
      sendBtn.disabled = false;
      chatInput.focus();
    }, delay);
  }

  function autoResizeTextarea() {
    chatInput.style.height = 'auto';
    chatInput.style.height = Math.min(chatInput.scrollHeight, 160) + 'px';
  }

  function clearChat() {
    if (!state.messages.length) {
      showToast('A conversa já está vazia.');
      return;
    }
    if (!confirm('Limpar toda a conversa? Isso não apaga suas anotações e tarefas.')) return;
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
    if (chosen) state.settings.zodiac = chosen;
    saveState();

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
        // user cancelled or share failed; fall back to copy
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
          <span class="favorite-meta">${escapeHtml(cat)} • ${formatDateTime(fav.time)}</span>
        </div>
        <button class="favorite-remove" data-id="${fav.id}" aria-label="Remover favorito" title="Remover">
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
    const list = state.notes.filter(n => !q || normalize(n.text).includes(q));
    if (!list.length) {
      notesList.innerHTML = `<p class="empty-state">${state.notes.length ? 'Nenhuma anotação encontrada para essa busca.' : 'Nenhuma anotação ainda. Escreva algo acima para guardar.'}</p>`;
      return;
    }
    list.forEach(note => {
      const card = document.createElement('div');
      card.className = 'note-card';
      card.innerHTML = `
        <p class="note-text">${escapeHtml(note.text)}</p>
        <div class="note-footer">
          <span class="note-date">${formatDateTime(note.time)}</span>
          <div class="note-actions">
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
      `;
      card.querySelector('[data-action="edit"]').addEventListener('click', () => {
        const next = prompt('Editar anotação:', note.text);
        if (next === null) return;
        const trimmed = next.trim();
        if (!trimmed) { showToast('A anotação não pode ficar vazia.'); return; }
        note.text = trimmed;
        note.time = nowISO();
        saveState();
        renderNotes();
        showToast('Anotação atualizada.');
      });
      card.querySelector('[data-action="copy"]').addEventListener('click', () => {
        const text = note.text;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => showToast('Anotação copiada!'));
        } else {
          fallbackCopy(text);
        }
      });
      card.querySelector('[data-action="delete"]').addEventListener('click', () => {
        if (!confirm('Excluir esta anotação?')) return;
        state.notes = state.notes.filter(n => n.id !== note.id);
        saveState();
        renderNotes();
        showToast('Anotação excluída.');
      });
      notesList.appendChild(card);
    });
  }

  function addNote() {
    const text = noteInput.value.trim();
    if (!text) { showToast('Escreva uma anotação primeiro.'); return; }
    state.notes.unshift({ id: uid(), text, time: nowISO() });
    saveState();
    noteInput.value = '';
    renderNotes();
    showToast('Anotação salva.');
  }

  // ---------- Tasks ----------
  function renderTasks() {
    tasksList.innerHTML = '';
    const total = state.tasks.length;
    const done = state.tasks.filter(t => t.done).length;
    tasksSummary.textContent = total ? `${done} de ${total} tarefa(s) concluída(s)` : '';

    const q = normalize(taskSearchInput ? taskSearchInput.value : '');
    const list = state.tasks.filter(t => !q || normalize(t.text).includes(q));

    if (!list.length) {
      tasksList.innerHTML = `<p class="empty-state">${state.tasks.length ? 'Nenhuma tarefa encontrada para essa busca.' : 'Nenhuma tarefa ainda. Adicione algo que você quer fazer.'}</p>`;
      return;
    }

    list.forEach(task => {
      const item = document.createElement('div');
      item.className = `task-item ${task.done ? 'done' : ''}`;
      item.innerHTML = `
        <input class="task-check" type="checkbox" ${task.done ? 'checked' : ''} aria-label="Marcar tarefa">
        <span class="task-text">${escapeHtml(task.text)}</span>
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
        saveState();
        renderTasks();
      });
      item.querySelector('[data-action="edit"]').addEventListener('click', () => {
        const next = prompt('Editar tarefa:', task.text);
        if (next === null) return;
        const trimmed = next.trim();
        if (!trimmed) { showToast('A tarefa não pode ficar vazia.'); return; }
        task.text = trimmed;
        saveState();
        renderTasks();
        showToast('Tarefa atualizada.');
      });
      item.querySelector('.task-delete').addEventListener('click', () => {
        state.tasks = state.tasks.filter(t => t.id !== task.id);
        saveState();
        renderTasks();
      });
      tasksList.appendChild(item);
    });
  }

  function clearDoneTasks() {
    const doneCount = state.tasks.filter(t => t.done).length;
    if (!doneCount) { showToast('Não há tarefas concluídas para limpar.'); return; }
    if (!confirm(`Remover ${doneCount} tarefa(s) concluída(s)?`)) return;
    state.tasks = state.tasks.filter(t => !t.done);
    saveState();
    renderTasks();
    showToast('Tarefas concluídas removidas.');
  }

  function addTask() {
    const text = taskInput.value.trim();
    if (!text) { showToast('Escreva uma tarefa primeiro.'); return; }
    state.tasks.unshift({ id: uid(), text, done: false, time: nowISO() });
    saveState();
    taskInput.value = '';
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
    // keep last 30
    state.moods = state.moods.slice(0, 30);
    saveState();
    renderMoodHistory();
    showToast('Humor registrado.');
  }

  function renderMoodHistory() {
    moodHistory.innerHTML = '';
    if (!state.moods.length) {
      moodHistory.innerHTML = '<p class="empty-state">Nenhum registro ainda.</p>';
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
  }

  // ---------- Settings ----------
  function loadSettingsForm() {
    userNameInput.value = state.settings.userName || '';
    toneSelect.value = state.settings.tone || 'amigavel';
    themeSelect.value = state.settings.theme || 'dark';
    const fontSizeSelect = document.getElementById('fontSizeSelect');
    if (fontSizeSelect) fontSizeSelect.value = state.settings.fontSize || 'normal';
    const ttsToggle = document.getElementById('ttsToggle');
    if (ttsToggle) ttsToggle.checked = !!state.settings.tts;
    const reminderEnabledToggle = document.getElementById('reminderEnabledToggle');
    const reminderTimeInput = document.getElementById('reminderTimeInput');
    const reminderTextInput = document.getElementById('reminderTextInput');
    if (reminderEnabledToggle) reminderEnabledToggle.checked = !!state.settings.reminderEnabled;
    if (reminderTimeInput) reminderTimeInput.value = state.settings.reminderTime || '09:00';
    if (reminderTextInput) reminderTextInput.value = state.settings.reminderText || '';
  }

  function saveSettings() {
    state.settings.userName = userNameInput.value.trim().slice(0, 40);
    state.settings.tone = toneSelect.value;
    state.settings.theme = themeSelect.value;
    const fontSizeSelect = document.getElementById('fontSizeSelect');
    if (fontSizeSelect) state.settings.fontSize = fontSizeSelect.value;
    const ttsToggle = document.getElementById('ttsToggle');
    if (ttsToggle) state.settings.tts = ttsToggle.checked;
    const reminderEnabledToggle = document.getElementById('reminderEnabledToggle');
    const reminderTimeInput = document.getElementById('reminderTimeInput');
    const reminderTextInput = document.getElementById('reminderTextInput');
    if (reminderEnabledToggle) state.settings.reminderEnabled = reminderEnabledToggle.checked;
    if (reminderTimeInput) state.settings.reminderTime = reminderTimeInput.value || '09:00';
    if (reminderTextInput) state.settings.reminderText = reminderTextInput.value.trim().slice(0, 140) || 'Hora de cuidar de você. Veja suas tarefas e respire um pouco.';
    saveState();
    applyTheme();
    applyFontSize();
    setGreeting();
    showToast('Configurações salvas.');
  }

  function handleReset() {
    if (!confirm('Tem certeza que deseja apagar TODOS os dados da Luna (conversas, anotações, tarefas, humor e configurações)? Essa ação não pode ser desfeita.')) return;
    resetState();
    applyTheme();
    loadSettingsForm();
    setGreeting();
    renderMessages();
    renderNotes();
    renderTasks();
    renderMoodHistory();
    renderFavorites();
    renderDailyAdvice();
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
      URL.revokeObjectURL(url);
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
        state = {
          ...base,
          ...parsed,
          settings: { ...base.settings, ...(parsed.settings || {}) },
          messages: Array.isArray(parsed.messages) ? parsed.messages : base.messages,
          notes: Array.isArray(parsed.notes) ? parsed.notes : base.notes,
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : base.tasks,
          moods: Array.isArray(parsed.moods) ? parsed.moods : base.moods,
          favorites: Array.isArray(parsed.favorites) ? parsed.favorites : base.favorites,
          dailyAdvice: (parsed.dailyAdvice && typeof parsed.dailyAdvice === 'object') ? parsed.dailyAdvice : base.dailyAdvice
        };
        saveState();
        applyTheme();
        loadSettingsForm();
        setGreeting();
        renderMessages();
        renderNotes();
        renderTasks();
        renderMoodHistory();
        renderFavorites();
        renderDailyAdvice();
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
    clearChatBtn.addEventListener('click', clearChat);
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

    // Tasks
    addTaskBtn.addEventListener('click', addTask);
    taskInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addTask();
      }
    });
    if (taskSearchInput) taskSearchInput.addEventListener('input', renderTasks);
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

    // Close sidebar on ESC
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeSidebar();
    });
  }

  // ---------- Service worker (PWA/offline) ----------
  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {
          // SW registration may fail on file://; app still works
        });
      });
    }
  }

  // ---------- Init ----------
  function checkReminder() {
    try {
      if (!state.settings.reminderEnabled) return;
      const now = new Date();
      const hh = String(now.getHours()).padStart(2,'0');
      const mm = String(now.getMinutes()).padStart(2,'0');
      const current = `${hh}:${mm}`;
      const target = state.settings.reminderTime || '09:00';
      if (current !== target) return;
      const key = dayKey(now);
      if (state.reminderLastFired === key) return;
      state.reminderLastFired = key;
      saveState();
      const msg = state.settings.reminderText || 'Hora de cuidar de você.';
      showToast(msg);
      // also drop a friendly message in chat if chat is empty-ish? no: just toast
    } catch (e) { /* ignore */ }
  }

  function startReminderLoop() {
    checkReminder();
    setInterval(checkReminder, 30000);
  }

  function init() {
    applyTheme();
    applyFontSize();
    setGreeting();
    loadSettingsForm();
    renderDailyAdvice();
    renderMessages();
    renderNotes();
    renderTasks();
    renderMoodHistory();
    renderFavorites();
    // Show an initial advice
    showAdvice(null);
    bindEvents();
    setupVoice();
    registerServiceWorker();
    if (appVersionLabel) appVersionLabel.textContent = APP_VERSION;
    renderHoroscope(state.settings.zodiac);
    // Check updates quietly on startup
    setTimeout(() => { checkForUpdates(false); }, 1200);
    startReminderLoop();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
