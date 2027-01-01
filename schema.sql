create schema if not exists orderdesk;

create table if not exists orderdesk.orgs (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  access_key text not null,
  inbound_token text not null,
  created_at timestamptz not null default now()
);

create table if not exists orderdesk.customers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orderdesk.orgs(id) on delete cascade,
  name text not null,
  contact text,
  email text,
  terms text,
  created_at timestamptz not null default now()
);

create table if not exists orderdesk.products (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orderdesk.orgs(id) on delete cascade,
  sku text not null,
  name text not null,
  price numeric(12,2) not null default 0,
  stock int not null default 0,
  unique (org_id, sku)
);

create table if not exists orderdesk.messages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orderdesk.orgs(id) on delete cascade,
  from_name text,
  from_email text,
  subject text,
  body text not null,
  source text not null default 'email',
  status text not null default 'new',
  created_at timestamptz not null default now()
);

create table if not exists orderdesk.orders (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orderdesk.orgs(id) on delete cascade,
  ref text not null,
  customer_id uuid references orderdesk.customers(id),
  status text not null default 'confirmed',
  total numeric(12,2) not null default 0,
  note text,
  message_id uuid references orderdesk.messages(id),
  created_at timestamptz not null default now(),
  unique (org_id, ref)
);

create table if not exists orderdesk.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orderdesk.orders(id) on delete cascade,
  sku text not null,
  qty int not null,
  price numeric(12,2) not null
);

create table if not exists orderdesk.proposals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orderdesk.orgs(id) on delete cascade,
  message_id uuid references orderdesk.messages(id),
  trace jsonb not null,
  actions jsonb not null,
  reply text,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create table if not exists orderdesk.audit (
  id bigserial primary key,
  org_id uuid not null references orderdesk.orgs(id) on delete cascade,
  actor text not null,
  action text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);

create index if not exists messages_org_created on orderdesk.messages (org_id, created_at desc);
create index if not exists proposals_org_status on orderdesk.proposals (org_id, status, created_at desc);
create index if not exists audit_org_created on orderdesk.audit (org_id, created_at desc);

alter table orderdesk.orgs enable row level security;
alter table orderdesk.customers enable row level security;
alter table orderdesk.products enable row level security;
alter table orderdesk.messages enable row level security;
alter table orderdesk.orders enable row level security;
alter table orderdesk.order_items enable row level security;
alter table orderdesk.proposals enable row level security;
alter table orderdesk.audit enable row level security;

create sequence if not exists orderdesk.order_ref_seq start 1001;
