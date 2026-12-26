/**
 * Roda os quatro serviços num único processo, atrás de uma única porta pública.
 *
 * O plano gratuito do Render dá 750 horas por mês para a conta toda: cobre um serviço
 * ligado o mês inteiro, não quatro. Cada serviço continua sendo uma aplicação Nest
 * separada, com a própria porta interna, e continua podendo rodar sozinho.
 */
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

const PORT = Number(process.env.PORT ?? 4310);
const WRITES_PER_MINUTE = 60;
// Cada ação aceita publica mensagens. Os tetos diários fazem a cota mensal gratuita da fila
// durar o mês, sem que um visitante sozinho gaste a de todos.
const WRITES_PER_DAY = 5000;
const WRITES_PER_DAY_PER_CLIENT = 500;
const SELF_PING_INTERVAL_MS = 10 * 60 * 1000;

const services = [
  { name: 'order', port: 4311, prefix: '/orders' },
  { name: 'kitchen', port: 4312, prefix: '/kitchen' },
  { name: 'sale', port: 4313, prefix: '/sales' },
  { name: 'notification', port: 4314, prefix: '/socket.io' },
];

const isUnder = (pathname, prefix) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

const isSocketPath = (pathname) =>
  ['/socket.io', '/kitchen/socket.io'].some((path) => isUnder(pathname, path));

/** Uma URL malformada devolve null em vez de derrubar o processo. */
function parsePathname(url) {
  if (!URL.canParse(url, 'http://localhost')) return null;
  return new URL(url, 'http://localhost').pathname;
}

const findService = (pathname) =>
  services.find(({ prefix }) => isUnder(pathname, prefix));

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(body));
}

const writesByClient = new Map();
setInterval(() => writesByClient.clear(), 60_000).unref();

let acceptedToday = 0;
const acceptedByClient = new Map();
setInterval(() => {
  acceptedToday = 0;
  acceptedByClient.clear();
}, 24 * 60 * 60 * 1000).unref();

// Preenchido pela borda do Render. O x-forwarded-for pode ser escrito pelo visitante.
const clientOf = (req) =>
  req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress;

const isWrite = (req, pathname) =>
  !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !isSocketPath(pathname);

function addToQuota(client, amount) {
  acceptedToday = Math.max(0, acceptedToday + amount);
  acceptedByClient.set(
    client,
    Math.max(0, (acceptedByClient.get(client) ?? 0) + amount),
  );
}

function isRateLimited(req, pathname) {
  if (!isWrite(req, pathname)) return false;
  const client = clientOf(req);
  const writes = (writesByClient.get(client) ?? 0) + 1;
  writesByClient.set(client, writes);

  return (
    writes > WRITES_PER_MINUTE ||
    acceptedToday >= WRITES_PER_DAY ||
    (acceptedByClient.get(client) ?? 0) >= WRITES_PER_DAY_PER_CLIENT
  );
}

async function checkService({ name, port }) {
  if (!services.find((service) => service.name === name).ready) {
    return [name, { ok: false, reason: 'iniciando' }];
  }
  try {
    const response = await fetch(`http://127.0.0.1:${port}/health`, {
      signal: AbortSignal.timeout(8000),
    });
    return [name, { ok: response.ok, ...(await response.json()) }];
  } catch (error) {
    return [name, { ok: false, reason: error.message }];
  }
}

const server = http.createServer(async (req, res) => {
  // Processo de pé. É o que o Render consulta: fila ou banco fora do ar não pede reinício.
  if (req.url === '/health') return sendJson(res, 200, { ok: true });

  // Tudo funcionando de verdade: serviços, fila e banco. É o que o monitoramento consulta.
  if (req.url === '/health/ready') {
    const results = await Promise.all(services.map(checkService));
    const ok = results.every(([, result]) => result.ok);
    return sendJson(res, ok ? 200 : 503, {
      ok,
      services: Object.fromEntries(results),
    });
  }

  const pathname = parsePathname(req.url);
  if (pathname === null) return sendJson(res, 400, { message: 'URL inválida' });

  const service = findService(pathname);
  if (!service) return sendJson(res, 404, { message: 'Rota não encontrada' });
  if (isRateLimited(req, pathname)) {
    return sendJson(res, 429, { message: 'Muitas ações em pouco tempo' });
  }

  // Reserva antes de encaminhar: fechar a conexão no meio não escapa da contagem.
  const write = isWrite(req, pathname);
  if (write) addToQuota(clientOf(req), 1);

  const proxied = http.request(
    {
      host: '127.0.0.1',
      port: service.port,
      path: req.url,
      method: req.method,
      headers: req.headers,
    },
    (response) => {
      const rejected = response.statusCode >= 400 && response.statusCode < 500;
      if (write && rejected) addToQuota(clientOf(req), -1);
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    },
  );
  proxied.on('error', () => {
    if (res.headersSent) return res.destroy();
    sendJson(res, 503, { message: `${service.name}-service indisponível` });
  });
  res.on('close', () => proxied.destroy());
  req.pipe(proxied);
});

server.on('upgrade', (req, socket, head) => {
  const pathname = parsePathname(req.url);
  const isWebSocket =
    req.method === 'GET' &&
    req.headers.upgrade?.toLowerCase() === 'websocket' &&
    pathname !== null &&
    isSocketPath(pathname);
  if (!isWebSocket) return socket.destroy();

  // O socket da cozinha fica dentro de /kitchen; o outro é do notification-service.
  const service = findService(pathname);

  const upstream = net.connect(service.port, '127.0.0.1', () => {
    const headers = [];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      headers.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    }
    upstream.write(
      `${req.method} ${req.url} HTTP/1.1\r\n${headers.join('\r\n')}\r\n\r\n`,
    );
    upstream.write(head);
    upstream.pipe(socket).pipe(upstream);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});

// A porta pública abre antes dos serviços: sem RabbitMQ eles esperam, e o deploy não falha.
server.listen(PORT, () => console.log(`[deploy] ouvindo na porta ${PORT}`));

for (const service of services) {
  const entry = path.join(
    __dirname,
    `../services/${service.name}-service/dist/create-app.js`,
  );
  require(entry)
    .createApp()
    .then((app) => app.listen(service.port, '127.0.0.1'))
    .then(() => {
      service.ready = true;
      console.log(`[deploy] ${service.name}-service pronto`);
    })
    .catch((error) => {
      console.error(`[deploy] ${service.name}-service falhou:`, error);
      process.exit(1);
    });
}

// Acesso à própria URL pública, para o plano gratuito não desligar a demo por inatividade.
if (process.env.RENDER_EXTERNAL_URL) {
  setInterval(() => {
    fetch(`${process.env.RENDER_EXTERNAL_URL}/health/ready`)
      .then((response) => {
        if (!response.ok) console.error('[deploy] saúde:', response.status);
      })
      .catch((error) => console.error('[deploy] saúde:', error.message));
  }, SELF_PING_INTERVAL_MS);
}
