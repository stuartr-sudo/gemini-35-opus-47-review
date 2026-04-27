-- distiller_batches
--
-- Durable record of Anthropic Batch API submissions for Brief Distiller work.
-- Solves: "user closes window mid-batch → we lose the result". Anthropic holds
-- batch results for 29 days; this table lets our poller reconcile and trigger
-- the Writer when the batch ends.
--
-- Flow:
--   1. workspaceRunner submits a batch of distillations. Insert one row here.
--   2. api/cron/process-distiller-batches.js polls where status='in_progress'.
--   3. When Anthropic reports processing_status='ended', poller:
--        - downloads results
--        - for each successful distill, calls the per-format Writer path
--        - flips status='ended' + results_persisted=true
--   4. If the server was down during batch end, the next poller tick catches
--      up. Nothing is lost.

create table if not exists distiller_batches (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references auth.users(id) on delete cascade,
  workspace_run_id      uuid references workspace_runs(id) on delete cascade,
  anthropic_batch_id    text not null unique,      -- 'msgbatch_xxx' from Anthropic
  status                text not null default 'in_progress',  -- in_progress | ended | failed | partial
  submitted_at          timestamptz not null default now(),
  expected_custom_ids   jsonb not null,            -- [{ custom_id, topic_title, item_index }, ...]
  results_persisted     boolean not null default false,
  anthropic_status      text,                      -- verbatim from Anthropic (in_progress / ending / ended / canceling / canceled / failed / expired)
  request_counts        jsonb,                     -- { processing, succeeded, errored, canceled, expired }
  results_url           text,                      -- from Anthropic when ended
  ended_at              timestamptz,
  processed_at          timestamptz,               -- when OUR side finished reading + triggering Writer
  error                 text,
  metadata              jsonb,                     -- free-form: brand_profile_id, purpose, etc.
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index if not exists idx_distiller_batches_user   on distiller_batches (user_id);
create index if not exists idx_distiller_batches_run    on distiller_batches (workspace_run_id);
create index if not exists idx_distiller_batches_status on distiller_batches (status);
create index if not exists idx_distiller_batches_ab_id  on distiller_batches (anthropic_batch_id);

alter table distiller_batches enable row level security;

create policy "distiller_batches_owner_all" on distiller_batches
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

comment on table distiller_batches is
  'Durable tracker for Anthropic Batch API submissions (Brief Distiller). Poller reconciles on completion so window-close does not drop results.';

-- Add a 'distilling' status to workspace_runs semantics (no schema change needed
-- — status is already text — but document the expected state machine):
--   queued → researching → distilling → running → completed | failed
-- 'distilling' means research is done + brief-batch submitted + waiting for
-- Anthropic. 'running' means briefs are back and per-format Writer work is in
-- flight. UI can show progress.phase + progress.done_distillation independently.

comment on column workspace_runs.status is
  'State machine: queued → researching → distilling → running → completed | failed. Distilling = brief batch in flight (see distiller_batches).';
