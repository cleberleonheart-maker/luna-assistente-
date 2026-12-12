/* ==========================================
   LUNA - Servidor de notificações push (Web Push / VAPID)
   ==========================================
   Uso:
     node server/server.js

   Variáveis de ambiente:
     PORT                 porta HTTP (padrão 8787)
     LUNA_ADMIN_TOKEN     token para enviar push manualmente (padrão: luna-admin)
     LUNA_VAPID_SUBJECT   contato do VAPID (padrão: mailto:luna@localhost)
     LUNA_VAPID_PUBLIC_KEY / LUNA_VAPID_PRIVATE_KEY  (opcional, se não usar data/vapid.json)
   ========================================== */

'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const webpush = require('web-push');
const { zonedParts, zonedToUtc, dayKeyIn, parseHM } = require('./datetime.js');

// Os dados ficam fora do repositório para sobreviver a git pull / reinícios
const DATA_DIR = process.env.LUNA_PUSH_DATA_DIR || path.join(os.homedir(), '.config', 'luna-push');
const SUBS_FILE = path.join(DATA_DIR, 'subscriptions.json');
const REMINDERS_FILE = path.join(DATA_DIR, 'reminders.json');
const VAPID_FILE = path.join(DATA_DIR, 'vapid.json');

const PORT = parseInt(process.env.PORT || '8787', 10);
const ADMIN_TOKEN = process.env.LUNA_ADMIN_TOKEN || 'luna-admin';
const VAPID_SUBJECT = process.env.LUNA_VAPID_SUBJECT || 'mailto:luna@localhost';

fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- Chaves VAPID ----------
function loadVapid() {
  if (process.env.LUNA_VAPID_PUBLIC_KEY && process.env.LUNA_VAPID_PRIVATE_KEY) {
    return {
      publicKey: process.env.LUNA_VAPID_PUBLIC_KEY,
      privateKey: process.env.LUNA_VAPID_PRIVATE_KEY
    };
  }
  if (fs.existsSync(VAPID_FILE)) {
    try { return JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8')); } catch (e) { /* recria abaixo */ }
  }
  const keys = webpush.generateVAPIDKeys();
  fs.writeFileSync(VAPID_FILE, JSON.stringify(keys, null, 2));
  console.log('[vapid] chaves geradas em', VAPID_FILE);
  return keys;
}

const vapid = loadVapid();
webpush.setVapidDetails(VAPID_SUBJECT, vapid.publicKey, vapid.privateKey);

// ---------- Armazenamento simples em JSON ----------
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}
function writeJson(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}
let subscriptions = readJson(SUBS_FILE, {});   // deviceId -> { endpoint, keys, createdAt }
let reminders = readJson(REMINDERS_FILE, {});   // deviceId -> { timezone, items:[], fired:{} }
const saveSubs = () => writeJson(SUBS_FILE, subscriptions);
const saveRem = () => writeJson(REMINDERS_FILE, reminders);

// ---------- Helpers de data/fuso ----------
// (implementados em datetime.js — compartilhados com os testes)

// ---------- Envio de push ----------
function sendPush(deviceId, payload, opts = {}) {
  const sub = subscriptions[deviceId];
  if (!sub || !sub.endpoint) return Promise.resolve({ sent: false, reason: 'sem subscription' });
  const body = JSON.stringify(payload);
  return webpush.sendNotification(sub, body, {
    TTL: opts.ttl || 60 * 60,
    urgency: opts.urgency || 'normal'
  }).then(() => ({ sent: true })).catch((err) => {
    const code = err && err.statusCode;
    if (code === 404 || code === 410) {
      delete subscriptions[deviceId];
      saveSubs();
      return { sent: false, reason: 'subscription removida (' + code + ')' };
    }
    console.error('[push] erro ao enviar para', deviceId, code || '', err && err.message);
    return { sent: false, reason: err && err.message ? err.message : 'erro' };
  });
}

function notifyAll(payload, opts) {
  const ids = Object.keys(subscriptions);
  return Promise.all(ids.map((id) => sendPush(id, payload, opts)))
    .then((results) => ({
      total: ids.length,
      sent: results.filter((r) => r.sent).length,
      failed: results.filter((r) => !r.sent).length
    }));
}

// ---------- Agendador de lembretes ----------
function fireDueReminders() {
  const now = new Date();
  const jobs = [];
  for (const [deviceId, data] of Object.entries(reminders)) {
    const tz = data.timezone || 'UTC';
    const items = Array.isArray(data.items) ? data.items : [];
    const fired = data.fired || (data.fired = {});
    for (const rem of items) {
      if (!rem || rem.enabled === false) continue;
      const hm = parseHM(rem.time);
      if (!hm) continue;
      let fireAt;
      let key;
      if (rem.date) {
        const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rem.date);
        if (!dm) continue;
        fireAt = zonedToUtc(+dm[1], +dm[2], +dm[3], hm.hour, hm.minute, tz);
        key = `${rem.id}@${rem.date} ${rem.time}`;
      } else {
        const p = zonedParts(now, tz);
        fireAt = zonedToUtc(p.year, p.month, p.day, hm.hour, hm.minute, tz);
        key = `${rem.id}@${dayKeyIn(now, tz)}`;
      }
      if (now < fireAt) continue;
      if (fired[key]) continue;
      // atrasado há mais de 24h -> marca como entregue sem notificar
      const lateMs = now - fireAt;
      fired[key] = new Date().toISOString();
      if (lateMs > 24 * 60 * 60 * 1000) continue;
      jobs.push({ deviceId, rem, key });
    }
    reminders[deviceId] = data;
  }
  if (!jobs.length) return;
  saveRem();
  for (const job of jobs) {
    const text = job.rem.text || 'Lembrete da Luna';
    sendPush(job.deviceId, {
      title: 'Luna 🌙',
      body: text,
      url: './',
      tag: `luna-reminder-${job.rem.id}`,
      type: 'reminder'
    }, { urgency: 'high' }).then((r) => {
      console.log('[lembrete]', job.rem.id, '->', job.deviceId, r.sent ? 'enviado' : r.reason);
    });
  }
}

setInterval(fireDueReminders, 20000).unref?.();
fireDueReminders();

// ---------- HTTP ----------
function sendJson(res, code, obj) {
  const data = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, x-luna-token',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Cache-Control': 'no-store'
  });
  res.end(data);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) { reject(new Error('corpo grande demais')); req.destroy(); return; }
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(new Error('JSON inválido')); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'OPTIONS') return sendJson(res, 204, {});

  try {
    if (req.method === 'GET' && (path === '/api/health' || path === '/health' || path === '/')) {
      return sendJson(res, 200, {
        ok: true, service: 'luna-push',
        devices: Object.keys(subscriptions).length,
        vapidPublicKey: vapid.publicKey,
        time: new Date().toISOString()
      });
    }

    if (req.method === 'GET' && path === '/api/vapid') {
      return sendJson(res, 200, { vapidPublicKey: vapid.publicKey });
    }

    if (req.method === 'POST' && path === '/api/subscribe') {
      const body = await readBody(req);
      const deviceId = String(body.deviceId || '').trim();
      const endpoint = body.endpoint && String(body.endpoint);
      const keys = body.keys || {};
      if (!deviceId || !endpoint || !keys.p256dh || !keys.auth) {
        return sendJson(res, 400, { ok: false, error: 'deviceId, endpoint e keys são obrigatórios' });
      }
      subscriptions[deviceId] = {
        endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth },
        createdAt: new Date().toISOString(),
        userAgent: String(req.headers['user-agent'] || '').slice(0, 200)
      };
      saveSubs();
      console.log('[subscribe]', deviceId, 'total', Object.keys(subscriptions).length);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST' && path === '/api/unsubscribe') {
      const body = await readBody(req);
      const deviceId = String(body.deviceId || '').trim();
      if (deviceId) { delete subscriptions[deviceId]; saveSubs(); }
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST' && path === '/api/reminders') {
      const body = await readBody(req);
      const deviceId = String(body.deviceId || '').trim();
      if (!deviceId) return sendJson(res, 400, { ok: false, error: 'deviceId é obrigatório' });
      const timezone = String(body.timezone || 'UTC');
      const items = Array.isArray(body.items) ? body.items : [];
      const previous = reminders[deviceId] || { fired: {} };
      reminders[deviceId] = {
        timezone,
        items,
        fired: previous.fired || {},
        updatedAt: new Date().toISOString()
      };
      saveRem();
      return sendJson(res, 200, { ok: true, count: items.length });
    }

    if (req.method === 'POST' && path === '/api/mark-fired') {
      // o app já disparou o lembrete localmente -> evita notificação duplicada
      const body = await readBody(req);
      const deviceId = String(body.deviceId || '').trim();
      const id = String(body.id || '').trim();
      const date = String(body.date || '').trim();
      const time = String(body.time || '').trim();
      if (deviceId && id) {
        const data = reminders[deviceId] || { timezone: 'UTC', items: [], fired: {} };
        data.fired = data.fired || {};
        data.fired[date ? `${id}@${date} ${time}` : `${id}@${date || dayKeyIn(new Date(), data.timezone || 'UTC')}`] = new Date().toISOString();
        reminders[deviceId] = data;
        saveRem();
      }
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST' && path === '/api/self-test') {
      // notificação de teste apenas para o próprio aparelho (sem token admin)
      const body = await readBody(req);
      const deviceId = String(body.deviceId || '').trim();
      if (!deviceId) return sendJson(res, 400, { ok: false, error: 'deviceId é obrigatório' });
      const result = await sendPush(deviceId, {
        title: 'Luna 🌙',
        body: String(body.body || 'Teste de notificação da Luna. Funcionando!'),
        url: './',
        tag: 'luna-teste',
        type: 'test'
      }, { urgency: 'high' });
      return sendJson(res, 200, { ok: result.sent, result });
    }

    if (req.method === 'POST' && (path === '/api/notify' || path === '/api/test')) {
      const token = req.headers['x-luna-token'] || url.searchParams.get('token');
      if (String(token || '') !== ADMIN_TOKEN) {
        return sendJson(res, 401, { ok: false, error: 'token inválido' });
      }
      const body = await readBody(req);
      const payload = {
        title: String(body.title || 'Luna 🌙'),
        body: String(body.body || 'Teste de notificação da Luna.'),
        url: String(body.url || './'),
        tag: String(body.tag || 'luna-teste'),
        type: 'test'
      };
      if (body.deviceId) {
        const r = await sendPush(String(body.deviceId), payload, { urgency: 'high' });
        return sendJson(res, 200, { ok: r.sent, result: r });
      }
      const r = await notifyAll(payload);
      return sendJson(res, 200, { ok: true, ...r });
    }

    return sendJson(res, 404, { ok: false, error: 'rota não encontrada' });
  } catch (err) {
    return sendJson(res, 400, { ok: false, error: err && err.message ? err.message : 'erro' });
  }
});

// Só abre a porta quando executado direto (node server.js).
// Nos testes o servidor é criado sob demanda, para não deixar
// handles abertos travando o runner.
if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log('[luna-push] ouvindo em http://0.0.0.0:' + PORT);
    console.log('[luna-push] VAPID public key:', vapid.publicKey);
  });
}

module.exports = { server, loadVapid };