-- WhatsApp campaign foundation. Execute in Supabase SQL Editor.
-- Sending stays disabled until official Meta onboarding and consent validation.

create table if not exists public.whatsapp_settings (
  id boolean primary key default true check (id = true),
  daily_send_limit integer not null default 20 check (daily_send_limit between 1 and 1000),
  timezone text not null default 'America/Sao_Paulo',
  sending_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.whatsapp_settings (id) values (true) on conflict (id) do nothing;

create table if not exists public.whatsapp_consents (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  phone text not null,
  status text not null check (status in ('granted','revoked')),
  source text not null,
  consent_text text not null,
  scope text not null,
  proof_reference text,
  captured_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists whatsapp_consents_lookup_idx
  on public.whatsapp_consents (business_id, phone, captured_at desc);

create table if not exists public.whatsapp_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  template_name text not null,
  language_code text not null default 'pt_BR',
  status text not null default 'draft'
    check (status in ('draft','review','approved','sending','paused','completed','failed','cancelled')),
  message_preview text,
  recipient_count integer not null default 0,
  eligible_count integer not null default 0,
  approval_snapshot_hash text,
  approved_at timestamptz,
  approved_by text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.whatsapp_campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.whatsapp_campaigns(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  consent_id uuid references public.whatsapp_consents(id),
  phone text not null,
  status text not null default 'pending'
    check (status in ('pending','queued','sending','sent','delivered','read','failed','skipped','optout')),
  wa_message_id text,
  attempts integer not null default 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (campaign_id,business_id)
);
create index if not exists whatsapp_recipients_queue_idx
  on public.whatsapp_campaign_recipients (status,created_at);

create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete set null,
  campaign_id uuid references public.whatsapp_campaigns(id) on delete set null,
  phone text not null,
  wa_message_id text unique,
  direction text not null check (direction in ('outbound','inbound')),
  message_type text,
  message_text text,
  status text,
  error text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists whatsapp_messages_phone_time_idx
  on public.whatsapp_messages (phone,occurred_at desc);

create table if not exists public.whatsapp_webhook_events (
  id uuid primary key default gen_random_uuid(),
  event_key text unique,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_error text
);

-- Existing public.suppressions remains the single source for opt-out suppression.
alter table public.whatsapp_settings enable row level security;
alter table public.whatsapp_consents enable row level security;
alter table public.whatsapp_campaigns enable row level security;
alter table public.whatsapp_campaign_recipients enable row level security;
alter table public.whatsapp_messages enable row level security;
alter table public.whatsapp_webhook_events enable row level security;
-- No public policies are added. Server uses SUPABASE_SERVICE_KEY only.
