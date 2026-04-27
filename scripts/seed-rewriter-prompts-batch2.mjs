// Seed batch 2: 6 rewriter prompts authored by parallel Opus sub-agents.
// Loads from /tmp/prompt-*.mjs files, normalises any schema deviations,
// inserts via supabase service role.

import dotenv from 'dotenv';
dotenv.config({ override: true });
import { createClient } from '@supabase/supabase-js';

const PROMPT_FILES = [
  '/tmp/prompt-brutalist-post-instagram.mjs',
  '/tmp/prompt-brutalist-post-linkedin.mjs',
  '/tmp/prompt-brutalist-carousel-instagram.mjs',
  '/tmp/prompt-duotone-post-instagram.mjs',
  '/tmp/prompt-magazine-post-linkedin.mjs',
  '/tmp/prompt-brutalist-google_rsa-google.mjs',
];

const ALLOWED_KEYS = new Set([
  'style_language', 'format', 'platform',
  'system_prompt', 'user_prompt_template', 'input_schema',
  'is_active', 'notes',
]);

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const rows = [];
for (const file of PROMPT_FILES) {
  const mod = await import(file);
  const raw = mod.default;
  // Normalise: drop any extra keys (e.g. tool_name from sub-agent off-script);
  // ensure is_active=true if missing.
  const clean = {};
  for (const [k, v] of Object.entries(raw)) {
    if (ALLOWED_KEYS.has(k)) clean[k] = v;
  }
  if (clean.is_active === undefined) clean.is_active = true;
  // Validate required string/object fields
  for (const k of ['style_language', 'format', 'platform', 'system_prompt', 'user_prompt_template']) {
    if (typeof clean[k] !== 'string' || clean[k].length === 0) throw new Error(`${file}: ${k} required string`);
  }
  if (typeof clean.input_schema !== 'object' || !clean.input_schema) throw new Error(`${file}: input_schema required object`);
  rows.push(clean);
}

console.log(`Inserting ${rows.length} prompts...`);
const { data, error } = await supabase.from('rewriter_prompts').insert(rows).select('id, style_language, format, platform');
if (error) {
  console.error('Insert failed:', error);
  process.exit(1);
}
console.log('Seeded:');
for (const r of data) console.log(`  ${r.style_language} × ${r.format} × ${r.platform}  →  ${r.id}`);

// Verify total count in DB
const { data: all } = await supabase.from('rewriter_prompts').select('style_language, format, platform').eq('is_active', true).order('style_language').order('format').order('platform');
console.log(`\nActive prompts in rewriter_prompts: ${all.length}`);
for (const r of all) console.log(`  ${r.style_language} × ${r.format} × ${r.platform}`);
