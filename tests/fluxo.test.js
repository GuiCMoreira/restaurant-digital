// Percorre a demo pela porta pública: pedido, cozinha, conta e fechamento.
// Precisa da infraestrutura e do servidor no ar (veja o README).
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { io } = require('socket.io-client');

const BASE = process.env.BASE_URL ?? 'http://localhost:4310';
// Localmente cada rodada conta como um visitante novo no limite de ações por minuto.
// Em produção a Cloudflare recusa quem tenta escrever esse cabeçalho.
const visitor = BASE.startsWith('https')
  ? {}
  : { 'cf-connecting-ip': `teste-${process.pid}-${Date.now()}` };

async function api(method, path, body) {
  const response = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...visitor,
    },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

async function eventually(check, message, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.fail(message);
}

const order = (tableNumber, items = [{ id: 'x-bacon', quantity: 2 }]) =>
  api('POST', '/orders', { tableNumber, items });
const sale = async (table) => (await api('GET', `/sales/table/${table}`)).body;

/** Sorteia uma mesa sem comanda aberta. */
async function newTable() {
  const table = 100 + Math.floor(Math.random() * 900);
  return (await sale(table)) ? newTable() : table;
}

before(() =>
  eventually(
    async () => (await fetch(`${BASE}/health/ready`)).ok,
    'os serviços não ficaram prontos',
    60_000,
  ),
);

test('pedido vai da mesa à cozinha e à conta fechada', async () => {
  const table = await newTable();
  const received = [];
  const customer = io(BASE);
  const kitchen = io(`${BASE}/kitchen`, { path: '/kitchen/socket.io' });
  customer.on('connect', () =>
    customer.emit('join:table', { tableNumber: table }),
  );
  customer.onAny((event) => received.push(event));
  kitchen.on('queue:updated', () => received.push('queue:updated'));
  await eventually(
    () => customer.connected && kitchen.connected,
    'os sockets não conectaram',
  );

  try {
    const { status, body: created } = await order(table);
    assert.equal(status, 201);
    assert.equal(created.total_amount, 57.8);

    await eventually(
      async () =>
        (await api('GET', '/kitchen/queue')).body.some(
          (item) => item.orderId === created.id && item.status === 'pending',
        ),
      'o pedido não chegou à cozinha',
    );
    await eventually(
      async () => (await sale(table))?.total_amount === 57.8,
      'o pedido não entrou na comanda',
    );

    const early = await api('POST', `/sales/table/${table}/close`);
    assert.equal(early.status, 400, 'fechou a conta com pedido na cozinha');

    for (const next of ['preparing', 'ready']) {
      const path = `/kitchen/orders/${created.id}/status`;
      assert.equal((await api('PATCH', path, { status: next })).status, 200);
      await eventually(
        () => received.includes(`order:${next}`),
        `o cliente não foi avisado de "${next}"`,
      );
    }
    assert.ok(received.includes('queue:updated'));

    const back = await api('PATCH', `/kitchen/orders/${created.id}/status`, {
      status: 'preparing',
    });
    assert.equal(back.body.status, 'ready', 'o pedido pronto voltou para preparo');

    assert.equal(
      (await api('POST', `/sales/table/${table}/request-bill`)).status,
      201,
    );
    await eventually(
      async () => (await sale(table)).items[0].kitchen_status === 'ready',
      'a comanda não soube que o pedido ficou pronto',
    );
    assert.equal(
      (await api('POST', `/sales/table/${table}/close`)).status,
      201,
    );
    await eventually(
      () => received.includes('sale:closed'),
      'o cliente não foi avisado do fechamento',
    );
    await eventually(
      async () => (await api('GET', `/orders/table/${table}`)).body.length === 0,
      'os pedidos da mesa não foram encerrados',
    );
  } finally {
    customer.close();
    kitchen.close();
  }
});

test('pedidos simultâneos caem numa única comanda, com o total certo', async () => {
  const table = await newTable();
  const results = await Promise.all(Array.from({ length: 5 }, () => order(table)));
  assert.ok(results.every(({ status }) => status === 201));

  const result = await eventually(async () => {
    const response = await sale(table);
    return response?.items?.length === 5 && response.total_amount === 289
      ? response
      : null;
  }, 'a comanda não somou os cinco pedidos');
  assert.equal(result.status, 'open');
});

test('fechar a conta junto com um pedido novo não perde o pedido', async () => {
  const table = await newTable();
  const { body: first } = await order(table);
  await eventually(() => sale(table), 'a comanda não abriu');
  for (const status of ['preparing', 'ready']) {
    await api('PATCH', `/kitchen/orders/${first.id}/status`, { status });
  }
  await eventually(
    async () => (await sale(table)).items[0].kitchen_status === 'ready',
    'o pedido não ficou pronto',
  );

  const [second] = await Promise.all([
    order(table),
    api('POST', `/sales/table/${table}/close`),
    api('POST', `/sales/table/${table}/close`),
  ]);
  await eventually(
    async () =>
      (await sale(table))?.items.some((item) => item.order_id === second.body.id),
    'o segundo pedido sumiu da comanda',
  );
});

test('o servidor ignora nome e preço enviados pelo navegador', async () => {
  const { body } = await order(await newTable(), [
    { id: 'brownie', quantity: 1, price: 0, name: 'texto qualquer' },
  ]);
  assert.equal(body.total_amount, 15);
  assert.equal(body.items[0].name, 'Brownie');
});

test('entradas inválidas são recusadas', async () => {
  const table = await newTable();
  const invalid = [
    order(table, []),
    order(table, [{ id: 'nao-existe', quantity: 1 }]),
    order(table, [{ id: 'brownie', quantity: 0 }]),
    order(table, [{ id: 'brownie', quantity: 999 }]),
    order(5000),
    api('PATCH', '/kitchen/orders/nao-e-uuid/status', { status: 'ready' }),
    api('PATCH', '/kitchen/orders/7c9e6679-7425-40de-944b-e07fc1f90ae7/status', {
      status: 'texto',
    }),
  ];
  for (const { status } of await Promise.all(invalid)) assert.equal(status, 400);
});

test('requisições malformadas não derrubam o servidor', { skip: BASE.startsWith('https') }, async () => {
  const { hostname, port } = new URL(BASE);
  const send = (text) =>
    new Promise((resolve) => {
      const socket = net.connect(Number(port), hostname, () => socket.write(text));
      const finish = () => {
        socket.destroy();
        resolve();
      };
      socket.on('data', finish).on('close', finish).on('error', finish);
    });

  const upgrade = 'Host: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n';
  await send('GET http://[ HTTP/1.1\r\nHost: x\r\n\r\n');
  await send(`GET http://[ HTTP/1.1\r\n${upgrade}`);
  await send(`POST /orders HTTP/1.1\r\n${upgrade}`);

  assert.equal((await fetch(`${BASE}/health`)).status, 200);
});
