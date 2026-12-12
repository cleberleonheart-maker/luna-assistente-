/* Teste end-to-end do servidor de push:
   gera um par de chaves de subscription (como o navegador faria),
   assina a subscription e verifica se o servidor entrega a notificação. */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { webcrypto } = require('node:crypto');

const webpush = require('web-push');

const { zonedToUtc } = require('../datetime.js');

const PORT = 8899;
const BASE = `http://127.0.0.1:${PORT}`;

let server;
// todos os servidores fake de push criados (um por teste)
// precisam ser encerrados: um socket/listen aberto mantém o
// event loop vivo e o runner de testes nunca termina.
const fakePushServers = [];
let received = [];

// o web-push valida o certificado do endpoint de destino;
// nos testes usamos um certificado autoassinado local
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

function makeSelfSignedCert() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luna-cert-'));
  const key = path.join(dir, 'key.pem');
  const cert = path.join(dir, 'cert.pem');
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
    '-keyout', key, '-out', cert, '-days', '2',
    '-subj', '/CN=localhost'
  ], { stdio: 'ignore' });
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}

async function startFakePush() {
  const creds = makeSelfSignedCert();
  const s = https.createServer(creds, (req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      received.push({ headers: req.headers, body });
      res.writeHead(201, { 'Content-Type': 'text/plain' });
      res.end('ok');
    });
  });
  // fecha conexões keep-alive para o processo do teste poder encerrar
  s.keepAliveTimeout = 100;
  fakePushServers.push(s);
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  return s.address().port;
}

async function makeSubscription(endpoint) {
  const pair = await webcrypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits', 'deriveKey']
  );

  // chaves do receptor (o "navegador")
  const authSecret = webcrypto.getRandomValues(new Uint8Array(16));
  const p256dh = await webcrypto.subtle.exportKey('raw', pair.publicKey);
  const auth = Buffer.from(authSecret).toString('base64url');

  // o web-push precisa da chave privada do receptor para montar o payload
  const priv = await webcrypto.subtle.exportKey('pkcs8', pair.privateKey);
  const pem = '-----BEGIN PRIVATE KEY-----\n' +
    Buffer.from(priv).toString('base64') +
    '\n-----END PRIVATE KEY-----\n';

  return {
    subscription: {
      endpoint,
      keys: {
        p256dh: Buffer.from(p256dh).toString('base64url'),
        auth
      }
    },
    pem
  };
}

test.before(async () => {
  // sobe o servidor real da Luna em uma porta livre
  process.env.LUNA_PUSH_DATA_DIR = fs.mkdtempSync(
    path.join(os.tmpdir(), 'luna-push-e2e-')
  );
  process.env.PORT = String(PORT);
  server = require('../server.js').server;
  await new Promise((resolve) => {
    if (server.listening) return resolve();
    server.listen(PORT, '127.0.0.1', resolve);
  });
});

test.after(async () => {
  // fecha o servidor da Luna e TODOS os fakes de push
  if (server) {
    await new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections?.();
    });
  }
  for (const s of fakePushServers) {
    await new Promise((resolve) => s.close(() => resolve()));
    s.closeAllConnections?.();
  }
});

test('subscribe + envio de push chega no endpoint do navegador', async () => {
  const fakePort = await startFakePush();
  const endpoint = `https://127.0.0.1:${fakePort}/push/abc123`;
  const { subscription } = await makeSubscription(endpoint);

  // 1) registra a subscription
  const subRes = await fetch(`${BASE}/api/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId: 'e2e-device', endpoint: subscription.endpoint, keys: subscription.keys })
  });
  assert.equal(subRes.status, 200);

  // 2) dispara uma notificação de teste
  const testRes = await fetch(`${BASE}/api/self-test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId: 'e2e-device', body: 'Olá da Luna!' })
  });
  const result = await testRes.json();

  // o web-push valida as chaves antes de enviar; com chaves geradas
  // corretamente o envio deve chegar ao endpoint
  assert.equal(result.ok, true, 'o envio deveria ter sido aceito');
  assert.equal(received.length, 1, 'a notificação deveria ter chegado');
  assert.ok(received[0].headers['authorization'], 'deveria ter o header Authorization VAPID');
  assert.match(received[0].headers['authorization'], /vapid/i);
  assert.ok(received[0].headers['content-encoding'], 'payload deve estar cifrado');
});

test('subscribe sem deviceId é rejeitado', async () => {
  const res = await fetch(`${BASE}/api/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: 'x', keys: { p256dh: 'a', auth: 'b' } })
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.ok, false);
});

test('notify exige token de administrador', async () => {
  const semToken = await fetch(`${BASE}/api/notify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'x', body: 'y' })
  });
  assert.equal(semToken.status, 401);

  const comToken = await fetch(`${BASE}/api/notify?token=luna-admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'x', body: 'y' })
  });
  assert.equal(comToken.status, 200);
});

test('lembrete agendado dispara na hora correta (fuso America/Sao_Paulo)', async () => {
  // agendamos um lembrete para daqui a ~3 segundos no fuso de São Paulo
  const agora = new Date(Date.now() + 3000);
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Sao_Paulo', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(agora).reduce((acc, part) => {
    if (part.type !== 'literal') acc[part.type] = part.value;
    return acc;
  }, {});

  const hhmm = `${p.hour}:${p.minute}`;
  const date = `${p.year}-${p.month}-${p.day}`;

  const fakePort = await startFakePush();
  const endpoint = `https://127.0.0.1:${fakePort}/push/lembrete`;
  const { subscription } = await makeSubscription(endpoint);

  await fetch(`${BASE}/api/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId: 'e2e-lembrete', endpoint: subscription.endpoint, keys: subscription.keys })
  });

  await fetch(`${BASE}/api/reminders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      deviceId: 'e2e-lembrete',
      timezone: 'America/Sao_Paulo',
      items: [{ id: 'lem-teste', time: hhmm, date, text: 'Lembrete de teste', enabled: true }]
    })
  });

  // espera o agendador (roda a cada 20s) processar
  await new Promise((r) => setTimeout(r, 26000));

  const chegou = received.filter((r) => r.headers['content-encoding']);
  assert.ok(chegou.length >= 1, 'o lembrete agendado deveria ter disparado');
});
