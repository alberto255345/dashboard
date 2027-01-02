import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGateServer } from './index.mjs';

const origin = 'https://gate.example.test';
const env = {
  EWELINK_WEBHOOK_URL: 'https://us-apia.coolkit.cc/v2/smartscene2/webhooks/execute?id=' + '0'.repeat(32),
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
    headers: { Origin: origin },
    ...overrides,
  });
  try { await fn({ request, calls, advance: (milliseconds) => { currentTime += milliseconds; } }); }
  finally { await new Promise((resolve) => server.close(resolve)); }
}

test('recusa GET e POST de outra origem ou com corpo', async () => {
  await withServer(async ({ request, calls }) => {
    assert.equal((await request({ method: 'GET' })).status, 405);
    assert.equal((await request({ headers: {} })).status, 403);
    assert.equal((await request({ headers: { Origin: 'https://wrong.example.test' } })).status, 403);
    assert.equal((await request({ body: 'unexpected' })).status, 403);
    assert.equal(calls.length, 0);
  });
});

test('POST sem código aciona o transporte simulado e respeita o intervalo', async () => {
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
  for (const config of [{ ...env, EWELINK_WEBHOOK_URL: '' }, { ...env, EWELINK_WEBHOOK_URL: 'https://example.test' }]) {
    await withServer(async ({ request, calls }) => {
      assert.equal((await request()).status, 503);
      assert.equal(calls.length, 0);
    }, { env: config });
  }
});

test('recusa outro comando enquanto há um acionamento em andamento', async () => {
  let markStarted;
  let finish;
  const started = new Promise((resolve) => { markStarted = resolve; });
  const upstream = new Promise((resolve) => { finish = resolve; });
  await withServer(async ({ request }) => {
    const first = request();
    await Promise.race([started, first.then((reply) => {
      assert.fail(`Primeiro comando recusado: ${reply.status}`);
    })]);
    try {
      assert.equal((await request()).status, 429);
    } finally {
      finish(new Response(JSON.stringify({ error: 0 })));
      assert.equal((await first).status, 200);
    }
  }, { fetchImpl: () => { markStarted(); return upstream; } });
});

test('falha de rede retorna erro e não tenta novamente', async () => {
  let count = 0;
  await withServer(async ({ request }) => {
    assert.equal((await request()).status, 502);
    assert.equal((await request()).status, 429);
    assert.equal(count, 1);
  }, { fetchImpl: async () => { count++; throw new Error('network'); } });
});
