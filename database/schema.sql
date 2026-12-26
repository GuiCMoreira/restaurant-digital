-- Esquema da demo. Um único projeto Supabase; cada serviço só toca nas próprias tabelas:
--   order-service: orders | sale-service: sales, sale_items | kitchen-service: kitchen_orders
-- Pode rodar mais de uma vez.

create table if not exists orders (
  id uuid primary key,
  table_number integer not null,
  items jsonb not null,
  total_amount decimal(10,2) not null,
  status text not null default 'pending',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists orders_table_number_idx on orders (table_number);

create table if not exists sales (
  id uuid primary key default gen_random_uuid(),
  table_number integer not null,
  status text not null default 'open',
  total_amount decimal(10,2) not null default 0,
  created_at timestamptz default now(),
  closed_at timestamptz,
  bill_requested boolean default false,
  bill_requested_at timestamptz
);
-- Garante uma comanda aberta por mesa, mesmo com pedidos simultâneos.
create unique index if not exists sales_uma_aberta_por_mesa on sales (table_number) where status = 'open';

create table if not exists sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references sales(id) on delete cascade,
  order_id uuid not null,
  items jsonb not null,
  amount decimal(10,2) not null,
  kitchen_status text not null default 'pending',
  created_at timestamptz default now()
);
-- Garante que um pedido reentregue pela fila não seja cobrado duas vezes.
create unique index if not exists sale_items_order_id_idx on sale_items (order_id);

create table if not exists kitchen_orders (
  order_id uuid primary key,
  table_number integer not null,
  items jsonb not null,
  status text not null default 'pending',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Só os serviços acessam o banco, com a chave secreta. Sem policies, a chave pública não lê nada.
alter table orders enable row level security;
alter table sales enable row level security;
alter table sale_items enable row level security;
alter table kitchen_orders enable row level security;
