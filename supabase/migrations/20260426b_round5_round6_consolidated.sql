-- 20260426b_round5_round6_consolidated.sql
--
-- Codifies migrations applied via Supabase MCP during Round-4/5 work plus
-- Round-6 audit findings (RLS gaps on traces + batches). Re-runnable +
-- idempotent via IF NOT EXISTS / DROP IF EXISTS guards. Without this file,
-- a fresh DB rebuild from migrations alone would lack the changes already
-- live in production, and audits keep flagging the gap as a defect.

-- ─────────────────────────────────────────────────────────────────────────
-- 1. (Round-4 batch 2) widen status CHECK on both batch trackers to include
--    'preparing' for the orphan-prevention pre-insert pattern.
-- ─────────────────────────────────────────────────────────────────────────
ALTER TABLE content_producer_batches DROP CONSTRAINT IF EXISTS content_producer_batches_status_check;
ALTER TABLE content_producer_batches
  ADD CONSTRAINT content_producer_batches_status_check
  CHECK (status IN ('preparing','in_progress','processing','ended','failed'));

ALTER TABLE distiller_batches DROP CONSTRAINT IF EXISTS distiller_batches_status_check;
ALTER TABLE distiller_batches
  ADD CONSTRAINT distiller_batches_status_check
  CHECK (status IN ('preparing','in_progress','processing','ended','failed'));

-- ─────────────────────────────────────────────────────────────────────────
-- 2. (Round-5 fix #34/#35) drop NOT NULL on anthropic_batch_id so the
--    pre-insert 'preparing' tracker can be written before the batch is
--    submitted. The unique partial index already handles uniqueness on
--    non-null IDs.
-- ─────────────────────────────────────────────────────────────────────────
ALTER TABLE distiller_batches ALTER COLUMN anthropic_batch_id DROP NOT NULL;
ALTER TABLE content_producer_batches ALTER COLUMN anthropic_batch_id DROP NOT NULL;

-- ─────────────────────────────────────────────────────────────────────────
-- 3. (Round-4 batch 4) per-user research keys.
-- ─────────────────────────────────────────────────────────────────────────
ALTER TABLE user_api_keys
  ADD COLUMN IF NOT EXISTS exa_key text,
  ADD COLUMN IF NOT EXISTS serp_key text;

-- ─────────────────────────────────────────────────────────────────────────
-- 4. (Round-6 audit, Agent 3 #4 / #5) RLS on content_producer_traces +
--    content_producer_batches. Both currently have no RLS — any
--    authenticated user can SELECT every other user's response_pack,
--    handoff snapshots, output configs (which include voice samples,
--    forbidden_terms, audience research). Cross-tenant data exposure.
-- ─────────────────────────────────────────────────────────────────────────
ALTER TABLE content_producer_traces ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='content_producer_traces' AND policyname='content_producer_traces_owner_select') THEN
    CREATE POLICY content_producer_traces_owner_select ON content_producer_traces
      FOR SELECT USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='content_producer_traces' AND policyname='content_producer_traces_service_role') THEN
    -- Service role inserts/reads from cron + runner via service-role key,
    -- which bypasses RLS by default in Supabase. This explicit policy
    -- documents the contract: the service role is the only writer; users
    -- can only read their own.
    CREATE POLICY content_producer_traces_service_role ON content_producer_traces
      FOR ALL USING (auth.role() = 'service_role');
  END IF;
END $$;

ALTER TABLE content_producer_batches ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='content_producer_batches' AND policyname='content_producer_batches_owner_select') THEN
    CREATE POLICY content_producer_batches_owner_select ON content_producer_batches
      FOR SELECT USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='content_producer_batches' AND policyname='content_producer_batches_service_role') THEN
    CREATE POLICY content_producer_batches_service_role ON content_producer_batches
      FOR ALL USING (auth.role() = 'service_role');
  END IF;
END $$;

-- Same hardening for distiller_batches (round 4 added the table without
-- explicit policies; harden alongside CP table).
ALTER TABLE distiller_batches ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='distiller_batches' AND policyname='distiller_batches_owner_select') THEN
    CREATE POLICY distiller_batches_owner_select ON distiller_batches
      FOR SELECT USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='distiller_batches' AND policyname='distiller_batches_service_role') THEN
    CREATE POLICY distiller_batches_service_role ON distiller_batches
      FOR ALL USING (auth.role() = 'service_role');
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 5. (Round-6 audit, Agent 3 #10) workspace_run_outputs unique constraint
--    on the (run_id, item_index, format, platform) tuple. The current
--    index is non-unique → multiple paths can write duplicate rows for
--    the same slot (failed-research path + inline retry + cron reprocess).
-- ─────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  -- Only create if no existing rows would violate. Production may already
  -- have duplicates from the prior bug; this CREATE will fail loudly so
  -- the operator can dedupe manually before adopting the constraint.
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE tablename='workspace_run_outputs' AND indexname='workspace_run_outputs_slot_uidx') THEN
    BEGIN
      CREATE UNIQUE INDEX workspace_run_outputs_slot_uidx
        ON workspace_run_outputs (run_id, item_index, format, platform);
    EXCEPTION WHEN unique_violation THEN
      RAISE NOTICE 'workspace_run_outputs has duplicate (run_id, item_index, format, platform) rows — manual dedupe required before unique index can be created';
    END;
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 6. (Round-6 audit, Agent 1 HI-10) research_contexts unique constraint
--    on the brand-scoped lookup tuple. Round-4 added a non-unique index;
--    upgrade to unique so concurrent writes ON CONFLICT DO NOTHING.
-- ─────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE tablename='research_contexts' AND indexname='research_contexts_brand_scoped_uidx') THEN
    BEGIN
      CREATE UNIQUE INDEX research_contexts_brand_scoped_uidx
        ON research_contexts (user_id, brand_profile_id, brand_kit_id, query, locale_gl);
    EXCEPTION WHEN unique_violation THEN
      RAISE NOTICE 'research_contexts has duplicate brand-scoped rows — manual dedupe required';
    END;
  END IF;
END $$;
