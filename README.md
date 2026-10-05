<div align="center">

# 🍽️ Restaurant Digital

**Cardápio digital e gestão de pedidos para restaurante, em microsserviços que conversam por filas.**

O cliente pede pela mesa, a cozinha recebe na hora e o garçom fecha a conta — três apps, quatro
serviços, e o pedido anda entre eles por eventos, não por chamadas diretas.

![Next.js](https://img.shields.io/badge/Next.js-14-000000?logo=nextdotjs&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-10-E0234E?logo=nestjs&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-topic%20exchange-FF6600?logo=rabbitmq&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-tempo%20real-010101?logo=socketdotio&logoColor=white)
![Supabase](https://img.shields.io/badge/PostgreSQL-Supabase-3ECF8E?logo=supabase&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-Upstash-DC382D?logo=redis&logoColor=white)

[Cliente](https://restaurant-digital-web.vercel.app/) ·
[Cozinha](https://restaurant-digital-kitchen.vercel.app/) ·
[Garçom](https://restaurant-digital-waiter.vercel.app/)

</div>

<p align="center">
  <img src="docs/screenshots/03-cozinha.png" width="820" alt="Tela da cozinha com pedidos nas colunas Recebidos, Em preparo e Finalizados">
</p>

---

## Sumário

- [O que é](#o-que-é)
- [Telas](#telas)
- [Como funciona](#como-funciona)
- [A vida de um pedido](#a-vida-de-um-pedido)
- [Rodando localmente](#rodando-localmente)
- [Decisões técnicas](#decisões-técnicas)
- [Deploy](#deploy)
- [Estrutura](#estrutura)

---

## O que é

Num restaurante, o pedido passa por três pessoas que não estão na mesma tela: o cliente, que
escolhe; a cozinha, que prepara; e o garçom, que cobra. O Restaurant Digital dá a cada uma o seu
app e faz o pedido atravessar os três em tempo real: o cliente vê o prato sair da cozinha e o
garçom vê a mesa pedir a conta sem ninguém precisar ir até o balcão.

O projeto é um estudo de arquitetura orientada a eventos: cada serviço tem o seu banco, nenhum lê
o banco do outro, e o pedido avança por mensagens publicadas no RabbitMQ.

**O que dá para fazer:**

|                              |                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------- |
| 📱 **Pedir pela mesa**       | Cada mesa tem a sua URL (`/mesa/4`). Cardápio por categoria, carrinho e envio    |
| ⏱️ **Acompanhar o pedido**   | O status muda sozinho de *recebido* para *em preparo* e *pronto*, via WebSocket  |
| 👨‍🍳 **Organizar a cozinha** | Quadro em três colunas, com tempo desde a chegada e ação de um clique por pedido |
| 🙋 **Chamar o garçom**       | O cliente pede a conta pelo app; o card da mesa acende no painel do garçom       |
| 🧾 **Fechar a comanda**      | O garçom vê tudo o que a mesa consumiu e fecha a conta quando a cozinha terminou |

---

## Telas

<table>
<tr>
<td width="50%">
<img src="docs/screenshots/01-cardapio.png" alt="Cardápio do cliente com fotos dos lanches">
<p align="center"><em>Cardápio da mesa, separado por categoria</em></p>
</td>
<td width="50%">
<img src="docs/screenshots/02-carrinho.png" alt="Carrinho com itens, quantidades e total">
<p align="center"><em>Carrinho antes de confirmar o pedido</em></p>
</td>
</tr>
<tr>
<td width="50%">
<img src="docs/screenshots/04-pedidos.png" alt="Acompanhamento do pedido com status Em preparo">
<p align="center"><em>O cliente acompanha o status em tempo real</em></p>
</td>
<td width="50%">
<img src="docs/screenshots/05-garcom.png" alt="Painel do garçom com mesas abertas e uma pedindo a conta">
<p align="center"><em>Painel do garçom: a mesa 7 pediu a conta</em></p>
</td>
</tr>
<tr>
<td width="50%">
<img src="docs/screenshots/06-comanda.png" alt="Comanda da mesa com itens consumidos e botão Fechar conta">
<p align="center"><em>Comanda da mesa, pronta para fechar</em></p>
</td>
<td width="50%">
<img src="docs/screenshots/03-cozinha.png" alt="Quadro da cozinha">
<p align="center"><em>Cozinha: recebido → em preparo → pronto</em></p>
</td>
</tr>
</table>

<p align="center">
  <img src="docs/screenshots/08-mobile-cardapio.png" width="260" alt="Cardápio em tela de celular">
  &nbsp;&nbsp;
  <img src="docs/screenshots/07-mobile-pedidos.png" width="260" alt="Acompanhamento do pedido em tela de celular">
  <br><em>O app do cliente foi pensado para o celular, que é onde ele é usado</em>
</p>

---

## Como funciona

Três frontends Next.js, quatro serviços NestJS e um exchange do tipo *topic* no RabbitMQ no meio.
Os frontends falam com os serviços por REST (para ler e para agir) e recebem as atualizações por
WebSocket. Entre os serviços, o pedido anda por eventos.

```mermaid
flowchart LR
    subgraph Frontends["Frontends · Next.js 14"]
        WEB["apps/web<br/><small>cliente na mesa</small>"]
        KIT["apps/kitchen<br/><small>tela da cozinha</small>"]
        WAI["apps/waiter<br/><small>painel do garçom</small>"]
    end

    subgraph Servicos["Serviços · NestJS"]
        ORD["order-service<br/><small>:3001</small>"]
        KS["kitchen-service<br/><small>:3002</small>"]
        SAL["sale-service<br/><small>:3003</small>"]
        NOT["notification-service<br/><small>:3004</small>"]
    end

    MQ{{"RabbitMQ<br/><small>exchange 'restaurant'</small>"}}

    ORD_DB[("Supabase<br/>orders")]
    SAL_DB[("Supabase<br/>sales · sale_items")]
    REDIS[("Redis<br/>fila da cozinha")]

    WEB -- "POST /orders" --> ORD
    KIT -- "PATCH status" --> KS
    WAI -- "POST /close" --> SAL

    ORD <--> MQ
    KS <--> MQ
    SAL <--> MQ
    MQ --> NOT

    ORD --- ORD_DB
    SAL --- SAL_DB
    KS --- REDIS

    NOT -. "WebSocket<br/>rooms por mesa" .-> WEB
    NOT -. "WebSocket" .-> KIT
    NOT -. "WebSocket" .-> WAI
    KS -. "WebSocket<br/>fila completa" .-> KIT
```

**Quem é dono do quê**

| Serviço                  | Banco               | Responsabilidade                                                             |
| ------------------------ | ------------------- | ---------------------------------------------------------------------------- |
| **order-service**        | Supabase (Postgres) | Cria o pedido, calcula o total e mantém o status atualizado                  |
| **kitchen-service**      | Redis               | Mantém a fila da cozinha e a transição *pendente → em preparo → pronto*     |
| **sale-service**         | Supabase (Postgres) | Agrupa os pedidos de cada mesa numa comanda, registra o pedido de conta e fecha |
| **notification-service** | —                   | Não guarda nada: traduz eventos da fila em mensagens WebSocket para cada tela |

**Os eventos**

Os contratos ficam num só lugar, [`packages/shared-types`](packages/shared-types/src/index.ts), e
todos os serviços importam de lá. Nenhum serviço redefine o formato do evento de outro.

| Evento                   | Publicado por   | Consumido por                                  | O que provoca                                       |
| ------------------------ | --------------- | ---------------------------------------------- | --------------------------------------------------- |
| `order.created`          | order-service   | —                                              | Registro do pedido criado (sem consumidor hoje)     |
| `order.confirmed`        | order-service   | kitchen-service, sale-service                  | Entra na fila da cozinha e na comanda da mesa       |
| `kitchen.queued`         | kitchen-service | notification-service                           | Card novo aparece na tela da cozinha                |
| `kitchen.status_updated` | kitchen-service | notification-service, order-service            | Cliente vê o novo status; o pedido é atualizado     |
| `sale.updated`           | sale-service    | notification-service                           | Painel do garçom recarrega a mesa                   |
| `sale.closed`            | sale-service    | notification-service, order-service            | Pedidos da mesa são encerrados; a mesa é liberada   |

Cada consumidor tem a sua própria fila ligada ao exchange (`kitchen.order.confirmed`,
`sale.order.confirmed`, …). É isso que permite que o mesmo `order.confirmed` chegue à cozinha e à
comanda sem que o order-service saiba que nenhum dos dois existe.

---

## A vida de um pedido

```mermaid
sequenceDiagram
    autonumber
    actor C as Cliente (mesa 4)
    participant O as order-service
    participant Q as RabbitMQ
    participant K as kitchen-service
    participant S as sale-service
    participant N as notification-service
    actor Co as Cozinha
    actor G as Garçom

    C->>O: POST /orders
    O->>Q: order.confirmed
    par fan-out
        Q->>K: guarda na fila (Redis)
        K->>Q: kitchen.queued
        Q->>N: kitchen.queued
        N-->>Co: order:new
    and
        Q->>S: soma na comanda da mesa 4
        S->>Q: sale.updated
        Q->>N: sale.updated
        N-->>G: order:new_sale
    end
    Co->>K: PATCH status = preparing
    K->>Q: kitchen.status_updated
    Q->>N: kitchen.status_updated
    N-->>C: order:preparing (room table:4)
    Q->>O: kitchen.status_updated
    C->>N: request:bill
    N-->>G: bill:requested
    G->>S: POST /sales/table/4/close
    S->>Q: sale.closed
    Q->>O: sale.closed (encerra os pedidos)
    Q->>N: sale.closed
    N-->>C: sale:closed
```

O WebSocket usa *rooms* do Socket.IO: o cliente entra em `table:4`, a cozinha em `kitchen` e o
garçom em `waiter`. Assim o "seu pedido está pronto" vai só para a mesa certa, e não para todas
as telas abertas. A tela da cozinha abre ainda uma segunda conexão, direto no kitchen-service, que
manda a fila inteira a cada mudança — assim ela nunca fica dessincronizada com o Redis.

---

## Rodando localmente

Requer Node.js 18+, Docker e um projeto no [Supabase](https://supabase.com) (o plano gratuito
basta).

### 1. Infraestrutura

```bash
git clone https://github.com/GuiCMoreira/restaurant-digital.git
cd restaurant-digital
docker compose up -d
```

| Serviço         | Porta   | Observação                                                   |
| --------------- | ------- | ------------------------------------------------------------ |
| RabbitMQ (AMQP) | `5672`  | usuário `admin`, senha `admin`                               |
| RabbitMQ painel | `15672` | <http://localhost:15672> — dá para ver as filas e mensagens  |
| Redis           | `6379`  |                                                              |

### 2. Tabelas no Supabase

Rode no SQL Editor do projeto:

<details>
<summary><strong>Schema</strong></summary>

```sql
CREATE TABLE orders (
  id UUID PRIMARY KEY,
  table_number INTEGER NOT NULL,
  items JSONB NOT NULL,
  total_amount DECIMAL(10,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  table_number INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  total_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  bill_requested BOOLEAN DEFAULT FALSE,
  bill_requested_at TIMESTAMPTZ
);

CREATE TABLE sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES sales(id),
  order_id UUID NOT NULL,
  items JSONB NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

</details>

### 3. Variáveis de ambiente

```bash
for s in order kitchen sale notification; do
  cp services/$s-service/.env.example services/$s-service/.env
done
```

Preencha `SUPABASE_URL` e `SUPABASE_KEY` no `order-service` e no `sale-service`, e troque o
`ORDER_SERVICE_URL` do `sale-service` para `http://localhost:3001`. Os frontends não precisam de
`.env` para rodar localmente: sem variável, apontam para `localhost:3001…3004`. (Os
`.env.example` dos apps têm as URLs de produção — não copie esses para desenvolver.)

### 4. Subir tudo

```bash
cd packages/shared-types && npm install && npm run build && cd ../..
```

Em um terminal por processo:

```bash
cd services/order-service && npm install && npm run start:dev
cd services/kitchen-service && npm install && npm run start:dev
cd services/sale-service && npm install && npm run start:dev
cd services/notification-service && npm install && npm run start:dev

cd apps/web && npm install && npx next dev -p 3000
cd apps/kitchen && npm install && npx next dev -p 3010
cd apps/waiter && npm install && npx next dev -p 3020
```

Abra três abas lado a lado — <http://localhost:3000/mesa/4>, <http://localhost:3010> e
<http://localhost:3020> — e faça um pedido. O card aparece na cozinha e a mesa no garçom sem
recarregar nada.

---

## Decisões técnicas

<details>
<summary><strong>Por que filas, e não um serviço chamando o outro</strong></summary>

Se o order-service chamasse a cozinha e a comanda por HTTP, ele precisaria saber que as duas
existem, esperar as duas responderem e decidir o que fazer quando uma delas estivesse fora do ar.
Publicando `order.confirmed` num exchange, ele só anuncia o fato. Quem tiver interesse se inscreve.
Adicionar um quarto consumidor — um serviço de estoque, por exemplo — não muda uma linha do
order-service. E se a cozinha cair por um minuto, as mensagens esperam na fila dela em vez de se
perderem.

</details>

<details>
<summary><strong>Por que Redis na cozinha e Postgres no resto</strong></summary>

A fila da cozinha é efêmera: interessa o que está sendo preparado agora, e o pedido sai dela
quando a cozinha limpa os finalizados. Uma lista (`kitchen:queue`) mais uma chave por pedido no
Redis resolvem isso com leitura rápida e sem schema. Pedido e comanda são o contrário — é o
histórico do que foi vendido e precisa durar — então ficam no Postgres. Cada serviço escolhe o
banco que combina com o seu dado, o que só é possível porque nenhum deles lê o banco do outro.

</details>

<details>
<summary><strong>Por que um serviço só para notificação</strong></summary>

Os três frontends precisam de tempo real, mas nenhum serviço de domínio deveria saber quantas
telas estão abertas. O notification-service é o único que conhece WebSocket: consome eventos e
decide quem recebe o quê pelas *rooms* do Socket.IO. Os outros serviços continuam só publicando
fatos. Ele também não tem banco — se cair, nada se perde, as telas só deixam de atualizar
sozinhas até ele voltar.

</details>

<details>
<summary><strong>Por que os contratos num pacote compartilhado</strong></summary>

Com eventos, o compilador não vê a chamada entre serviços: quem publica e quem consome estão em
projetos diferentes. Se o kitchen-service renomeasse `tableNumber` para `table`, o
notification-service quebraria em produção sem erro de build. Com as interfaces em
`@restaurant/shared-types` importadas pelos dois lados, essa mudança vira erro de compilação nos
dois.

</details>

<details>
<summary><strong>O que eu faria diferente</strong></summary>

**Uma exceção à regra das filas.** Antes de fechar a conta, o sale-service pergunta ao
order-service, por HTTP, se ainda há pedido em preparo na mesa. É o único acoplamento síncrono
entre serviços e ele existe porque a pergunta precisa de resposta *agora*. O caminho mais fiel à
arquitetura seria o sale-service consumir `kitchen.status_updated` e manter a própria visão do que
está pendente em cada mesa.

**Eventos sem dono.** `order.created` é publicado mas ninguém consome, e o `notify.table`
declarado nos tipos nunca virou fila — a notificação da mesa acabou indo direto por WebSocket.
Enquanto `sale.updated` é publicado e consumido, mas ficou fora da lista de filas do pacote
compartilhado. São sinais de que o contrato evoluiu mais rápido do que o pacote que deveria
descrevê-lo.

**Testes desde o começo.** O projeto não tem testes automatizados, e é o tipo de sistema que mais
precisa deles: um evento com campo trocado não quebra o build de quem publica, só o de quem
consome, e só em tempo de execução. Um teste de contrato por evento pegaria isso.

**Idempotência.** Se a mesma mensagem `order.confirmed` for entregue duas vezes, o pedido entra
duas vezes na comanda. RabbitMQ garante entrega *pelo menos uma vez*, então os consumidores
deveriam ignorar um `orderId` que já processaram.

</details>

---

## Deploy

| Parte         | Onde                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------ |
| Frontends     | Vercel — um projeto por app, com `apps/<app>` como diretório raiz                          |
| Serviços      | Render — um web service por serviço                                                         |
| Fila          | CloudAMQP                                                                                  |
| Redis         | Upstash                                                                                    |
| Postgres      | Supabase                                                                                   |

Os apps importam `@restaurant/shared-types` de fora do próprio diretório, então o
[`vercel.json`](apps/web/vercel.json) de cada um instala e compila o pacote antes do `next build`.

Os frontends leem a URL de cada serviço de variáveis `NEXT_PUBLIC_*_SERVICE_URL`; os serviços leem
`RABBITMQ_URL`, `REDIS_URL`, `SUPABASE_URL`, `SUPABASE_KEY` e `PORT`. Os nomes exatos estão no
`.env.example` de cada pasta.

---

## Estrutura

```
restaurant-digital/
├── apps/
│   ├── web/                    cliente na mesa: cardápio, carrinho, status
│   ├── kitchen/                tela da cozinha em três colunas
│   └── waiter/                 painel do garçom: mesas e comandas
├── services/
│   ├── order-service/          cria pedidos e mantém o status
│   ├── kitchen-service/        fila da cozinha no Redis
│   ├── sale-service/           comanda por mesa e fechamento de conta
│   └── notification-service/   ponte entre a fila e o WebSocket
├── packages/
│   └── shared-types/           contratos dos eventos
├── docs/screenshots/           imagens deste README
└── docker-compose.yml          RabbitMQ e Redis locais
```
