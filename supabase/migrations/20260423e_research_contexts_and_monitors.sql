-- Research Contexts + Exa Monitors
--
-- `research_contexts` caches the output of topicResearcher.researchTopic() so
-- workspace runs don't re-pay Exa+SERP for the same topic, and so the Writer
-- can reconstitute the grounding bundle for audits.
--
-- `exa_monitors` mirrors monitors created via Exa's API so we can:
--   - store the one-time webhookSecret (used for HMAC signature verification)
--   - scope monitors per user
--   - join monitor runs back to brand_profiles

-- ── research_contexts ──────────────────────────────────────────────────────
create table if not exists research_contexts (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  brand_profile_id  uuid references brand_profiles(id) on delete set null,
  brand_kit_id      uuid references brand_kit(id) on delete set null,
  query             text not null,
  locale_gl         text default 'us',
  locale_hl         text default 'en',
  trends_geo        text default 'US',
  advertiser_id     text,
  context_json      jsonb not null,
  telemetry         jsonb,
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null default (now() + interval '7 days')
);

create index if not exists idx_research_contexts_user_query  on research_contexts (user_id, query);
create index if not exists idx_research_contexts_brand_query on research_contexts (brand_profile_id, query);
create index if not exists idx_research_contexts_expires     on research_contexts (expires_at);

alter table research_contexts enable row level security;

drop policy if exists "research_contexts_owner_select" on research_contexts;
create policy "research_contexts_owner_select" on research_contexts
  for select using (auth.uid() = user_id);

drop policy if exists "research_contexts_owner_all" on research_contexts;
create policy "research_contexts_owner_all" on research_contexts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

comment on table research_contexts is
  'Cached output of topicResearcher.researchTopic(). 7-day TTL. Writer/workspace re-reads for grounding so no re-paying Exa+SERP per retry.';

-- ── exa_monitors ───────────────────────────────────────────────────────────
create table if not exists exa_monitors (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  brand_profile_id  uuid references brand_profiles(id) on delete set null,
  exa_monitor_id    text not null unique,      -- 'mon_xxx' from Exa
  webhook_secret    text not null,             -- only returned once at creation
  name              text,
  status            text not null default 'active',
  search_query      text not null,
  search_config     jsonb,                     -- full search payload for audit
  trigger_period    text,                      -- '1h' | '6h' | '1d' | '7d' or null
  output_schema     jsonb,
  metadata          jsonb,                     -- app-level tags (brand_profile_id, purpose, etc.)
  last_run_id       text,
  last_run_at       timestamptz,
  last_run_status   text,
  next_run_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists idx_exa_monitors_user        on exa_monitors (user_id);
create index if not exists idx_exa_monitors_brand       on exa_monitors (brand_profile_id);
create index if not exists idx_exa_monitors_status      on exa_monitors (status);
create index if not exists idx_exa_monitors_exa_id      on exa_monitors (exa_monitor_id);

alter table exa_monitors enable row level security;

drop policy if exists "exa_monitors_owner_all" on exa_monitors;
create policy "exa_monitors_owner_all" on exa_monitors
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

comment on table exa_monitors is
  'App-side mirror of Exa Monitors. Stores the one-time webhook_secret needed for HMAC signature verification; remote monitor lives in Exa.';

-- ── exa_monitor_runs (lightweight log) ──────────────────────────────────────
create table if not exists exa_monitor_runs (
  id                uuid primary key default gen_random_uuid(),
  exa_monitor_pk    uuid not null references exa_monitors(id) on delete cascade,
  exa_monitor_id    text not null,
  exa_run_id        text not null,
  status            text,
  output            jsonb,                     -- results + grounding
  fail_reason       text,
  started_at        timestamptz,
  completed_at      timestamptz,
  received_at       timestamptz not null default now(),
  unique (exa_run_id)
);

create index if not exists idx_exa_monitor_runs_monitor on exa_monitor_runs (exa_monitor_pk, received_at desc);

alter table exa_monitor_runs enable row level security;

drop policy if exists "exa_monitor_runs_owner_select" on exa_monitor_runs;
create policy "exa_monitor_runs_owner_select" on exa_monitor_runs
  for select using (
    exists (
      select 1 from exa_monitors m
      where m.id = exa_monitor_runs.exa_monitor_pk
      and m.user_id = auth.uid()
    )
  );

comment on table exa_monitor_runs is
  'Log of Exa monitor runs received via webhook. Full run payload stored in output jsonb for replay/audit.';
