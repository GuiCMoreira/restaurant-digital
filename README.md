<div align="center">

# 🍽️ Restaurant Digital

**Cardápio digital e gestão de pedidos para restaurante, em microsserviços que conversam por filas.**

O cliente pede pela mesa, a cozinha recebe na hora e o garçom fecha a conta. São três apps e quatro
serviços, e o pedido passa de um serviço ao outro por eventos.

![Next.js](https://img.shields.io/badge/Next.js-14-000000?logo=nextdotjs&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-10-E0234E?logo=nestjs&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-topic%20exchange-FF6600?logo=rabbitmq&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-tempo%20real-010101?logo=socketdotio&logoColor=white)
![Supabase](https://img.shields.io/badge/PostgreSQL-Supabase-3ECF8E?logo=supabase&logoColor=white)

**[Testar a demo](https://restaurant-digital-web.vercel.app)**

</div>

<p align="center">
  <img src="docs/screenshots/03-cozinha.png" width="820" alt="Tela da cozinha com pedidos nas colunas Recebidos, Em preparo e Finalizados">
</p>

---

## Sumário

- [O que é](#o-que-é)
- [Testando a demo](#testando-a-demo)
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

O projeto é um estudo de arquitetura orientada a eventos: cada serviço é dono das próprias tabelas,
nenhum lê a tabela do outro, e o pedido avança por mensagens publicadas no RabbitMQ.

**O que dá para fazer:**

|                              |                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------- |
| 📱 **Pedir pela mesa**       | Cada mesa tem a sua URL (`/mesa/412`). Cardápio por categoria, carrinho e envio    |
| ⏱️ **Acompanhar o pedido**   | O status muda sozinho de *recebido* para *em preparo* e *pronto*, via WebSocket  |
| 👨‍🍳 **Organizar a cozinha** | Quadro em três colunas, com tempo desde a chegada e ação de um clique por pedido |
| 🙋 **Chamar o garçom**       | O cliente pede a conta pelo app; o card da mesa acende no painel do garçom       |
| 🧾 **Fechar a comanda**      | O garçom vê tudo o que a mesa consumiu e fecha a conta quando a cozinha terminou |

---

## Testando a demo

Abra a [página inicial](https://restaurant-digital-web.vercel.app). Ela reserva uma mesa para você
e abre as três telas já filtradas por ela, para um visitante não ver o pedido do outro. Faça um
pedido, prepare na cozinha, peça a conta e feche a comanda no garçom. Os pedidos são apagados
depois de 24 horas.

---

## Telas

<p align="center">
  <img src="docs/screenshots/00-inicio.png" width="820" alt="Página inicial da demo com a mesa do visitante e os três passos">
  <br><em>A página inicial separa uma mesa para cada visitante</em>
</p>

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
<p align="center"><em>Painel do garçom: a mesa 731 pediu a conta</em></p>
</td>
</tr>
<tr>
<td width="50%">
<img src="docs/screenshots/06-comanda.png" alt="Comanda da mesa com itens consumidos e botão Fechar conta">
<p align="center"><em>Comanda da mesa, com o total e o botão de fechar</em></p>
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
        ORD["order-service<br/><small>pedidos</small>"]
        KS["kitchen-service<br/><small>cozinha</small>"]
        SAL["sale-service<br/><small>comandas</small>"]
        NOT["notification-service<br/><small>avisos</small>"]
    end

    MQ{{"RabbitMQ<br/><small>exchange 'restaurant'</small>"}}

    ORD_DB[("Supabase<br/>orders")]
    SAL_DB[("Supabase<br/>sales · sale_items")]
    KIT_DB[("Supabase<br/>kitchen_orders")]

    WEB -- "POST /orders" --> ORD
    KIT -- "PATCH status" --> KS
    WAI -- "POST /close" --> SAL

    ORD <--> MQ
    KS <--> MQ
    SAL <--> MQ
    MQ --> NOT

    ORD --- ORD_DB
    SAL --- SAL_DB
    KS --- KIT_DB

    NOT -. "WebSocket<br/>rooms por mesa" .-> WEB
    NOT -. "WebSocket" .-> KIT
    NOT -. "WebSocket" .-> WAI
    KS -. "WebSocket<br/>fila completa" .-> KIT
```

**Quem é dono do quê**

| Serviço                  | Banco               | Responsabilidade                                                             |
| ------------------------ | ------------------- | ---------------------------------------------------------------------------- |
| **order-service**        | Supabase (Postgres) | Cria o pedido, calcula o total e mantém o status atualizado                  |
| **kitchen-service**      | Supabase (Postgres) | Mantém a fila da cozinha e a transição *pendente → em preparo → pronto* |
| **sale-service**         | Supabase (Postgres) | Agrupa os pedidos de cada mesa numa comanda, registra o pedido de conta e fecha |
| **notification-service** | -                   | Não guarda nada: traduz eventos da fila em mensagens WebSocket para cada tela |

**Os eventos**

Os contratos ficam num só lugar, [`packages/shared-types`](packages/shared-types/src/index.ts), e
todos os serviços importam de lá. Nenhum serviço redefine o formato do evento de outro.

| Evento                   | Publicado por   | Consumido por                                  | O que provoca                                       |
| ------------------------ | --------------- | ---------------------------------------------- | --------------------------------------------------- |
| `order.created`          | order-service   | -                   | Registro do pedido criado (sem consumidor hoje)     |
| `order.confirmed`        | order-service   | kitchen-service, sale-service                  | Entra na fila da cozinha e na comanda da mesa       |
| `kitchen.queued`         | kitchen-service | notification-service                           | Card novo aparece na tela da cozinha                |
| `kitchen.status_updated` | kitchen-service | notification-service, order-service, sale-service | Cliente vê o novo status; pedido e comanda são atualizados |
| `sale.updated`           | sale-service    | notification-service                           | Painel do garçom recarrega a mesa                   |
| `sale.closed`            | sale-service    | notification-service, order-service            | Pedidos da mesa são encerrados; a mesa é liberada   |

Cada consumidor tem a sua própria fila ligada ao exchange (`kitchen.order.confirmed`,
`sale.order.confirmed` e assim por diante). É isso que permite que o mesmo `order.confirmed` chegue à cozinha e à
comanda sem que o order-service saiba que nenhum dos dois existe.

---

## A vida de um pedido

```mermaid
sequenceDiagram
    autonumber
    actor C as Cliente (mesa 412)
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
        Q->>K: guarda na fila da cozinha
        K->>Q: kitchen.queued
        Q->>N: kitchen.queued
        N-->>Co: order:new
    and
        Q->>S: soma na comanda da mesa 412
        S->>Q: sale.updated
        Q->>N: sale.updated
        N-->>G: order:new_sale
    end
    Co->>K: PATCH status = preparing
    K->>Q: kitchen.status_updated
    Q->>N: kitchen.status_updated
    N-->>C: order:preparing (room table:412)
    Q->>O: kitchen.status_updated
    Q->>S: kitchen.status_updated
    C->>N: request:bill
    N-->>G: bill:requested
    G->>S: POST /sales/table/412/close
    S->>Q: sale.closed
    Q->>O: sale.closed (encerra os pedidos)
    Q->>N: sale.closed
    N-->>C: sale:closed
```

O WebSocket usa *rooms* do Socket.IO: o cliente entra em `table:412`, a cozinha em `kitchen` e o
garçom em `waiter`. Assim o "seu pedido está pronto" chega só à mesa certa. A tela da cozinha abre
ainda uma segunda conexão, direto no kitchen-service, que manda a fila inteira a cada mudança e a
mantém igual ao banco.

---

## Rodando localmente

Requer Node.js 20+ e Docker. Não precisa de conta em serviço nenhum: o `docker compose` sobe o
RabbitMQ e um Postgres com a mesma API REST do Supabase, já com as tabelas criadas.

```bash
git clone https://github.com/GuiCMoreira/restaurant-digital.git
cd restaurant-digital
cp .env.example .env
docker compose up -d
npm install
npm run build         # tipos compartilhados e os quatro serviços
npm run start:local   # os quatro serviços em http://localhost:4310
```

Em um terminal por app:

```bash
cd apps/web && npm install && npm run dev       # http://localhost:4320
cd apps/kitchen && npm install && npm run dev   # http://localhost:4321
cd apps/waiter && npm install && npm run dev    # http://localhost:4322
```

Abra <http://localhost:4320> e siga os três passos. O painel do RabbitMQ fica em
<http://localhost:15672>, com usuário e senha `admin`.

### Testes

Com a infraestrutura e o servidor no ar:

```bash
npm test
```

Os testes percorrem o sistema pela porta pública, com fila, banco e WebSocket de verdade: o pedido
da mesa até a conta fechada, cinco pedidos simultâneos na mesma mesa, um pedido que chega durante o
fechamento, preço adulterado e requisições inválidas. Rodam no GitHub Actions a cada pull request e
também contra a produção: `BASE_URL=https://restaurant-digital.onrender.com npm test`.

---

## Decisões técnicas

<details>
<summary><strong>Por que filas, e não um serviço chamando o outro</strong></summary>

Se o order-service chamasse a cozinha e a comanda por HTTP, ele precisaria saber que as duas
existem, esperar as duas responderem e decidir o que fazer quando uma delas estivesse fora do ar.
Publicando `order.confirmed` num exchange, ele só anuncia o fato. Quem tiver interesse se inscreve.
Um serviço de estoque, por exemplo, poderia consumir o mesmo evento sem mudar uma linha do
order-service. E se a cozinha cair por um minuto, as mensagens esperam na fila dela em vez de se
perderem.

</details>

<details>
<summary><strong>Por que os quatro serviços rodam num processo só em produção</strong></summary>

A primeira versão tinha um serviço por projeto no Render, e a demo vivia fora do ar. O plano
gratuito dá 750 horas por mês para a conta inteira: quatro serviços ligados o mês todo gastariam
cerca de 2.900. [`deploy/server.js`](deploy/server.js) sobe os quatro no mesmo processo, cada um
como uma aplicação Nest separada, com a própria porta interna, e distribui as chamadas por caminho.

O código não sabe disso. Os serviços continuam conversando só pela fila, e cada um ainda roda
sozinho com `npm run start:dev`. Para separá-los de novo, basta mudar a hospedagem.

</details>

<details>
<summary><strong>Por que a cozinha saiu do Redis</strong></summary>

A fila da cozinha usava uma lista no Redis. Para dezenas de pedidos não havia ganho, e era mais um
serviço gratuito que se desligava sozinho. Hoje é uma tabela no Postgres. Os três serviços com
banco dividem o mesmo projeto Supabase, mas cada um só toca nas próprias tabelas.

</details>

<details>
<summary><strong>Como a comanda fica certa com pedidos simultâneos</strong></summary>

O RabbitMQ entrega cada mensagem *pelo menos* uma vez, e dois pedidos da mesma mesa podem chegar
juntos, ou no instante em que o garçom fecha a conta. Quem garante a regra é o banco: as funções
`add_order_to_sale` e `close_sale` travam a mesa enquanto trabalham, e índices únicos impedem duas
comandas abertas ou o mesmo pedido cobrado duas vezes. O total sai sempre da soma dos itens.

</details>

<details>
<summary><strong>O que acontece quando a fila cai</strong></summary>

O servidor responde na hora que não pode aceitar pedidos, em vez de gravar um pedido que nunca
chegaria à cozinha. Quando o RabbitMQ volta, os serviços reconectam sozinhos. Uma mensagem com erro
é tentada mais uma vez e então descartada, para não girar na fila para sempre.

</details>

<details>
<summary><strong>Por que um serviço só para notificação</strong></summary>

Os três frontends precisam de tempo real, e os serviços de pedido e de comanda não deveriam saber
quantas telas estão abertas. O notification-service consome os eventos e decide quem recebe o quê
pelas *rooms* do Socket.IO. A exceção é a cozinha, que tem um WebSocket próprio para mandar a fila
inteira à tela dela. O notification-service não tem banco: se ele cair, nenhum dado se perde, e as
telas voltam a atualizar quando ele voltar.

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

**Mais testes.** Os que existem cobrem o fluxo de ponta a ponta. Faltam testes de contrato por
evento, que apontariam qual serviço quebrou.

**Autenticação.** Qualquer pessoa pode agir como cozinha ou garçom. Numa demo isso é o objetivo;
num restaurante, cada papel precisaria de login.

**Mensagens descartadas.** Hoje elas ficam só no log. Uma *dead letter queue* permitiria
reprocessar.

</details>

---

## Deploy

| Parte     | Onde                                                                              |
| --------- | --------------------------------------------------------------------------------- |
| Frontends | Vercel, um projeto por app, com `apps/<app>` como diretório raiz                  |
| Serviços  | Render, um único web service na raiz: `npm run build` e `npm start`               |
| Fila      | CloudAMQP                                                                         |
| Banco     | Supabase, com as tabelas de [`database/schema.sql`](database/schema.sql)          |

O servidor lê `RABBITMQ_URL`, `SUPABASE_URL` e `SUPABASE_KEY` (a chave secreta, porque as tabelas
não abrem acesso à chave pública). Os endereços públicos dos apps ficam no `.env.production` de
cada um.

`/health` diz se o processo está de pé. `/health/ready` testa fila e banco e responde 503 se algo
estiver fora: é a rota que o monitoramento consulta, e a consulta também mantém tudo acordado.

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
│   ├── kitchen-service/        fila da cozinha
│   ├── sale-service/           comanda por mesa e fechamento de conta
│   └── notification-service/   ponte entre a fila e o WebSocket
├── packages/
│   └── shared-types/           contratos dos eventos
├── database/                   esquema das tabelas
├── deploy/                     os quatro serviços numa porta só
├── tests/                      fluxo completo
├── docs/screenshots/           imagens deste README
└── docker-compose.yml          RabbitMQ e Postgres locais
```
