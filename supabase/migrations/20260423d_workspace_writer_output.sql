-- Capture the Writer's raw structured output per run output so the Review
-- UI can surface "exactly what the LLM said" for audit.
-- The Composition Plan is already stored in workspace_run_outputs.plan.

ALTER TABLE workspace_run_outputs
  ADD COLUMN IF NOT EXISTS writer_output jsonb;

COMMENT ON COLUMN workspace_run_outputs.writer_output IS
  'Full fichteanWriter.generate() result for the topic, sliced to this platform. Enables LLM I/O audit in the Review UI.';
