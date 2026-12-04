create table searches(id uuid primary key default gen_random_uuid(), prompt text, plan jsonb, created_at timestamptz default now());
create table businesses(
 id uuid primary key default gen_random_uuid(), search_id uuid references searches(id), place_id text unique,
 name text, category text, address text, phone text, website text, rating numeric, reviews int,
 site_analysis jsonb, score int, factors jsonb, priority text, confidence text, ai jsonb, message text,
 status text default 'novo', notes text, approved boolean default false, opt_in_basis text,
 created_at timestamptz default now());
create table suppressions(phone text primary key, created_at timestamptz default now());
create table message_logs(id uuid primary key default gen_random_uuid(), business_id uuid, phone text, wa_message_id text, status text, error text, created_at timestamptz default now());
create table ai_tool_logs(id uuid primary key default gen_random_uuid(), search_id uuid, tool text, params jsonb, output jsonb, created_at timestamptz default now());
alter table searches enable row level security; alter table businesses enable row level security;
alter table suppressions enable row level security; alter table message_logs enable row level security; alter table ai_tool_logs enable row level security;