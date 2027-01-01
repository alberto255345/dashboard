import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultDist = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const digest = (value) => createHash('sha256').update(value).digest();
const validWebhook = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      /^[a-z]+-apia\.coolkit\.cc$/.test(url.hostname) &&
      !url.username && !url.password && !url.port && !url.hash &&
      url.pathname === '/v2/smartscene2/webhooks/execute' &&
      url.searchParams.getAll('id').length === 1 &&
      /^[a-f0-9]{32}$/i.test(url.searchParams.get('id')) &&
      [...url.searchParams.keys()].every((key) => key === 'id') ? url : null;
  } catch {
    return null;
  }
};

function json(res, status, message) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ ok: status === 200, message }));
}

export function createGateServer({
  env = process.env,
  fetchImpl = globalThis.fetch,
  now = Date.now,
  dist = defaultDist,
  log = (event) => console.log(JSON.stringify({ event, time: new Date().toISOString() })),
} = {}) {
  const webhook = validWebhook(env.EWELINK_WEBHOOK_URL);
  const accessCode = env.GATE_ACCESS_CODE || '';
  const configured = Boolean(webhook && accessCode.length >= 16 && accessCode.length <= 256 &&
    /^[\x21-\x7e]+$/.test(accessCode));
  const expected = digest(accessCode);
  const allowedOrigins = new Set((env.GATE_ALLOWED_ORIGINS || 'https://gate.agendapramim.app')
    .split(',').map((origin) => origin.trim()).filter(Boolean));
  let invalidAttempts = [];
  let inFlight = false;
  let nextAllowed = 0;

  return createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const pathname = (req.url || '').split('?')[0];

    if (pathname === '/api/gate/open') {
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        req.resume();
        return json(res, 405, 'Método não permitido.');
      }
      if (!configured) {
        req.resume();
        return json(res, 503, 'A abertura não está configurada.');
      }
      if (!allowedOrigins.has(req.headers.origin) ||
          req.headers['transfer-encoding'] || Number(req.headers['content-length'] || 0) !== 0) {
        req.resume();
        return json(res, 403, 'Solicitação não autorizada.');
      }

      const time = now();
      invalidAttempts = invalidAttempts.filter((attempt) => time - attempt < 60000);
      if (invalidAttempts.length >= 5) {
        res.setHeader('Retry-After', '60');
        return json(res, 429, 'Muitas tentativas. Aguarde um minuto.');
      }

      const header = req.headers.authorization || '';
      const code = header.startsWith('Bearer ') ? header.slice(7) : '';
      if (!code || code.length > 256 || !timingSafeEqual(digest(code), expected)) {
        invalidAttempts.push(time);
        log('gate_access_denied');
        return json(res, 401, 'Código de acesso inválido.');
      }

      if (inFlight || time < nextAllowed) {
        res.setHeader('Retry-After', '10');
        return json(res, 429, 'Aguarde antes de tentar novamente.');
      }

      inFlight = true;
      try {
        // O eWeLink recebe a URL exclusivamente no servidor. Nunca exponha a resposta original.
        const result = await fetchImpl(webhook, {
          method: 'GET',
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
          headers: { Accept: 'application/json' },
        });
        if (!result.ok) throw new Error('upstream_http_error');
        const data = await result.json();
        if (data?.error !== 0) throw new Error('upstream_scene_error');
        log('gate_scene_accepted');
        return json(res, 200, 'Comando aceito pelo eWeLink.');
      } catch {
        log('gate_upstream_error');
        return json(res, 502, 'Não foi possível confirmar o comando. Verifique o portão antes de tentar novamente.');
      } finally {
        nextAllowed = now() + 10000;
        inFlight = false;
      }
    }

    if (pathname.startsWith('/api/')) return json(res, 404, 'Rota não encontrada.');
    if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, 'Método não permitido.');
    try {
      const requested = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
      const file = resolve(dist, '.' + requested);
      if (!file.startsWith(resolve(dist) + sep) || !mime[extname(file)]) {
        return json(res, 404, 'Arquivo não encontrado.');
      }
      const content = await readFile(file);
      res.writeHead(200, { 'Content-Type': mime[extname(file)], 'Content-Length': content.length });
      return res.end(req.method === 'HEAD' ? undefined : content);
    } catch {
      return json(res, 404, 'Arquivo não encontrado.');
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8080);
  createGateServer().listen(port, '0.0.0.0', () => console.log('Servidor iniciado.'));
}
