import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGateServer } from './index.mjs';

const origin = 'https://gate.example.test';
const code = 'fake-code-only-for-tests';
const env = {
  EWELINK_WEBHOOK_URL: 'https://us-apia.coolkit.cc/v2/smartscene2/webhooks/execute?id=' + '0'.repeat(32),
  GATE_ACCESS_CODE: code,
  GATE_ALLOWED_ORIGINS: origin,
};

async function withServer(fn, options = {}) {
  const calls = [];
  let currentTime = 1000;
  const server = createGateServer({
    env,
    now: () => currentTime,
    log: () => {},
    fetchImpl: async (...args) => {
      calls.push(args);
      return new Response(JSON.stringify({ error: 0 }), { status: 200 });
    },
    ...options,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  const request = (overrides = {}) => fetch(url + '/api/gate/open', {
    method: 'POST',
    headers: { Origin: origin, Authorization: 'Bearer ' + code },
    ...overrides,
  });
  try { await fn({ request, calls, advance: (milliseconds) => { currentTime += milliseconds; } }); }
  finally { await new Promise((resolve) => server.close(resolve)); }
}

test('GET não aciona e POST sem origem ou com código inválido é recusado', async () => {
  await withServer(async ({ request, calls }) => {
    assert.equal((await request({ method: 'GET' })).status, 405);
    assert.equal((await request({ headers: { Authorization: 'Bearer ' + code } })).status, 403);
    assert.equal((await request({ headers: { Origin: 'https://wrong.example.test', Authorization: 'Bearer ' + code } })).status, 403);
    assert.equal((await request({ headers: { Origin: origin } })).status, 401);
    assert.equal((await request({ headers: { Origin: origin, Authorization: 'Bearer wrong' } })).status, 401);
    assert.equal(calls.length, 0);
  });
});

test('código válido aciona somente o transporte simulado e aplica intervalo de segurança', async () => {
  await withServer(async ({ request, calls, advance }) => {
    const reply = await request();
    assert.equal(reply.status, 200);
    assert.deepEqual(await reply.json(), { ok: true, message: 'Comando aceito pelo eWeLink.' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][1].method, 'GET');
    assert.equal(calls[0][1].redirect, 'error');
    assert.equal((await request()).status, 429);
    assert.equal(calls.length, 1);
    advance(10001);
    assert.equal((await request()).status, 200);
    assert.equal(calls.length, 2);
  });
});

test('erro do eWeLink em HTTP 200 não é tratado como sucesso e não expõe detalhes', async () => {
  await withServer(async ({ request }) => {
    const reply = await request();
    assert.equal(reply.status, 502);
    const data = await reply.json();
    assert.equal(data.ok, false);
    assert.equal(JSON.stringify(data).includes('upstream-sensitive'), false);
  }, { fetchImpl: async () => new Response(JSON.stringify({ error: 406, msg: 'upstream-sensitive' })) });
});

test('sem segredo ou com URL de outro domínio, bloqueia por padrão', async () => {
  for (const config of [{ ...env, GATE_ACCESS_CODE: '' }, { ...env, EWELINK_WEBHOOK_URL: 'https://example.test' }]) {
    await withServer(async ({ request, calls }) => {
      assert.equal((await request()).status, 503);
      assert.equal(calls.length, 0);
    }, { env: config });
  }
});

test('limita tentativas inválidas por instância', async () => {
  await withServer(async ({ request, calls, advance }) => {
    for (let i = 0; i < 5; i++) {
      assert.equal((await request({ headers: { Origin: origin, Authorization: 'Bearer bad' } })).status, 401);
    }
    assert.equal((await request()).status, 429);
    assert.equal(calls.length, 0);
    advance(60001);
    assert.equal((await request()).status, 200);
  });
});

test('falha de rede retorna erro e não tenta novamente', async () => {
  let count = 0;
  await withServer(async ({ request }) => {
    assert.equal((await request()).status, 502);
    assert.equal((await request()).status, 429);
    assert.equal(count, 1);
  }, { fetchImpl: async () => { count++; throw new Error('network'); } });
});
