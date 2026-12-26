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
  bill_requested_at timestamptz,
  updated_at timestamptz default now()
);
alter table sales add column if not exists updated_at timestamptz default now();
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

-- Abre a comanda se preciso, registra o pedido e refaz o total. A trava por mesa impede que
-- pedidos simultâneos, ou um fechamento no mesmo instante, deixem a conta errada.
create or replace function add_order_to_sale(
  p_table integer, p_order uuid, p_items jsonb, p_amount numeric
) returns sales language plpgsql set search_path = public as $$
declare
  v_sale sales;
begin
  perform pg_advisory_xact_lock(p_table);

  -- Pedido já registrado: a fila reentregou a mensagem.
  select s.* into v_sale from sales s join sale_items i on i.sale_id = s.id where i.order_id = p_order;
  if found then return v_sale; end if;

  select * into v_sale from sales where table_number = p_table and status = 'open';
  if not found then
    insert into sales (table_number) values (p_table) returning * into v_sale;
  end if;

  insert into sale_items (sale_id, order_id, items, amount) values (v_sale.id, p_order, p_items, p_amount);
  update sales set updated_at = now(),
    total_amount = (select sum(amount) from sale_items where sale_id = v_sale.id)
    where id = v_sale.id returning * into v_sale;
  return v_sale;
end $$;

create or replace function close_sale(p_table integer)
returns sales language plpgsql set search_path = public as $$
declare
  v_sale sales;
begin
  perform pg_advisory_xact_lock(p_table);

  select * into v_sale from sales where table_number = p_table and status = 'open';
  if not found then raise exception 'sale_not_found'; end if;
  if exists (select 1 from sale_items where sale_id = v_sale.id and kitchen_status <> 'ready') then
    raise exception 'sale_has_active_orders';
  end if;

  update sales set status = 'closed', closed_at = now(), updated_at = now()
    where id = v_sale.id returning * into v_sale;
  return v_sale;
end $$;

revoke execute on function add_order_to_sale, close_sale from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke execute on function add_order_to_sale, close_sale from anon, authenticated;
    grant execute on function add_order_to_sale, close_sale to service_role;
  end if;
end $$;

-- Só os serviços acessam o banco, com a chave secreta. Sem policies, a chave pública não lê nada.
alter table orders enable row level security;
alter table sales enable row level security;
alter table sale_items enable row level security;
alter table kitchen_orders enable row level security;
