/**
 * DISABLED — contentPack rebuild dropped the Anthropic Batch API path.
 *
 * The legacy contentProducer pipeline used Anthropic's Batch API for
 * multi-topic runs (≥2 items) to get the 50% async discount. The
 * contentPack rebuild replaced contentProducer with multiPassWriter +
 * per-slot rewriter calls; those run inline (not batched) because
 * multiPassWriter is itself a 13-call pipeline whose orchestration
 * doesn't compose with Batch.
 *
 * This file is kept as a no-op handler so any cron invocation receives
 * a clean 200 instead of throwing on the stubbed
 * `processContentProducerBatchCompletion` in workspaceRunner.js.
 *
 * To fully remove: delete this file, then drop any cron registration
 * (vercel.json / fly.toml / external scheduler) that points to it.
 */

export default async function handler(req, res) {
  return res.status(200).json({
    disabled: true,
    reason: 'contentPack rebuild — Anthropic Batch API path was dropped. multiPassWriter runs inline, no batched submissions.',
    processed: 0,
  });
}
