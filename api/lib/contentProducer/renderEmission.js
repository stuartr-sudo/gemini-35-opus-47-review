// api/lib/contentProducer/renderEmission.js
//
// Takes ONE emission out of a PackV1, produces ONE workspace_run_outputs
// row end-to-end: insert row → FAL background (where applicable) →
// generateCompositionPlan → renderComposition / renderCarouselComposition
// → upload to Supabase storage → update row.
//
// Split out of workspaceRunner so the V2 path (inline) and the V2 batch
// completion handler share the exact same rendering logic per emission.

import { generatePostBackgroundImage } from '../postImageGenerator.js';
import { generateCompositionPlan } from '../compositionPlanner.js';
import { renderComposition, renderCarouselComposition } from '../compositorTemplates/index.js';
import { buildBrandPalette } from './brandPalette.js';

/**
 * @returns {Promise<{ ok: boolean, rowId?: string, error?: string }>}
 */
export async function renderEmission({
  emission,          // one entry from pack.outputs[]
  outputConfigSlot,  // the matching slot from output_config.outputs[]
  brandKit,
  brandProfile,
  supabase,
  runId,
  userId,
  itemIndex,
  username,
  item,              // the workspace_run item (source of .source, .title, etc.)
  keys,              // { falKey } — from getUserKeys
  designLanguageId,
}) {
  const { slot_key, format, platform } = emission;

  // Step 1 — insert the row immediately (status='generating'), so the UI can
  // show a pending placeholder the instant the pack is unpacked.
  const baseRow = {
    run_id: runId,
    user_id: userId,
    item_index: itemIndex,
    source_type: item.source === 'paa' ? 'paa' : 'trending',
    source_topic_title: item.title,
    format,
    platform,
    placement_id: outputConfigSlot.placement?.id || null,
    status: 'generating',
  };
  // Round-8 audit Agent 3 O-HIGH-7: upsert to be idempotent on retry.
  // The unique index on (run_id, item_index, format, platform) means a
  // straight insert dead-ends on the second run. Upsert writes a fresh
  // row OR updates the existing one to status='generating' so the
  // subsequent steps can re-render. If the existing row is already in
  // a terminal state (approved/ready), we should not overwrite — but
  // the renderer is only ever invoked from the runner, which schedules
  // each (run_id, item_index, format, platform) once per pack. The
  // re-entry case is replay/retry, where overwriting back to
  // 'generating' is the intended state.
  const { data: row, error: insertErr } = await supabase
    .from('workspace_run_outputs')
    .upsert(baseRow, { onConflict: 'run_id,item_index,format,platform' })
    .select('id')
    .single();
  if (insertErr || !row) {
    return { ok: false, error: `upsert row failed: ${insertErr?.message || 'unknown'}` };
  }

  const markFailed = async (error) => {
    await supabase.from('workspace_run_outputs')
      .update({ status: 'failed', error, updated_at: new Date().toISOString() })
      .eq('id', row.id);
    return { ok: false, error, rowId: row.id };
  };

  try {
    // ── format: post ──────────────────────────────────────────────────────
    if (format === 'post') {
      const placement = outputConfigSlot.placement;
      if (!placement) return markFailed(`No placement for ${slot_key}`);

      let baseImageUrl = null;
      if (emission.content?.image?.prompt) {
        if (!keys?.falKey) return markFailed('FAL_KEY missing — post needs a background image');
        baseImageUrl = await generatePostBackgroundImage({
          prompt: emission.content.image.prompt,
          falKey: keys.falKey,
          supabase,
          username,
        });
        if (!baseImageUrl) return markFailed('FAL returned no image (null result)');
      }

      const content = {
        headline: emission.content.headline,
        body:     emission.content.body || '',
        cta:      emission.content.cta?.text || '',
        approved_hook: emission.content.headline,
        eyebrow:  emission.content.eyebrow || null,
      };

      // Round-5/6 audits: wire Writer's editorial choices (emitted_variant +
      // emphasis_run) THROUGH to the planner so they actually reach the
      // canvas. Round-6 Agent 2 #1: also pass writer_palette so the planner
      // can resolve emphasis.band_color_role → hex (the override was inert
      // until this was added — emitted wrong shape with role name in hex slot).
      // Round-7 audit Agent 1 #6: post-path was silently swallowing palette
      // build errors and rendering with placeholder hexes (#534AB7 etc.) —
      // the user got a generic-looking post on a brand they thought was
      // fully branded, with no failure signal. Now: fail visibly. The
      // carousel path already does this (line ~209) — mirror here.
      let writerPalette;
      try {
        writerPalette = buildBrandPalette(brandKit);
      } catch (palErr) {
        return markFailed(`post: brand palette build failed — ${palErr.message}`);
      }
      const plan = await generateCompositionPlan({
        workspaceRunId: runId,
        topicIndex: itemIndex,
        anthropicKey: keys?.anthropicKey || null,
        designLanguageId,
        placementId: placement.id,
        content,
        imageUrl: baseImageUrl,
        imageDescription: emission.content.image?.prompt || null,
        brand: brandKit,
        brief: {
          audience_framing: brandProfile.audience_framing || null,
          audience_research: brandProfile.audience_research || null,
          writer_emitted_variant: emission.emitted_variant || null,
          writer_emphasis_run: emission.content.emphasis_run || null,
          writer_palette: writerPalette,
        },
        username,
        strictContent: false,
      });
      const { pngBuffer } = await renderComposition({
        designLanguageId, plan, brand: brandKit, content, placement,
      });
      const path = `workspace/${userId}/${runId}/${itemIndex}-${platform}-${Date.now()}.png`;
      const { error: upErr } = await supabase.storage.from('media')
        .upload(path, pngBuffer, { contentType: 'image/png', upsert: false });
      if (upErr) return markFailed(`upload: ${upErr.message}`);
      const { data: { publicUrl } } = supabase.storage.from('media').getPublicUrl(path);

      await supabase.from('workspace_run_outputs').update({
        title:     emission.content.headline,
        copy:      emission.caption || '',
        hashtags:  Array.isArray(emission.hashtags) ? emission.hashtags : [],
        writer_output: emission,
        image_url: publicUrl,
        plan,
        status:    'ready',
        updated_at: new Date().toISOString(),
      }).eq('id', row.id);
      return { ok: true, rowId: row.id };
    }

    // ── format: carousel ──────────────────────────────────────────────────
    if (format === 'carousel') {
      const placement = outputConfigSlot.placement;
      if (!placement) return markFailed(`No placement for ${slot_key}`);

      // Base hero image from slide[0] image prompt (shared across cards).
      // Image lives inside content.image (not at slide level) — see the
      // namespace-collision fix in packSchema.js.
      let baseImageUrl = null;
      const firstPrompt = emission.slides?.[0]?.content?.image?.prompt;
      if (firstPrompt && keys?.falKey) {
        try {
          baseImageUrl = await generatePostBackgroundImage({
            prompt: firstPrompt, falKey: keys.falKey, supabase, username,
          });
        } catch (e) {
          console.warn(`[renderEmission] carousel base image failed: ${e.message}`);
        }
      }

      // Plan each card. Round-6 audit (Agent 2 #2): pass writer overrides
      // per-slide so the per-slide marker word + variant choice survives
      // to the renderer. Previously only the post path plumbed these.
      // Round-8 Agent 2 #3: NO silent swallow on palette build failure —
      // the post path correctly markFailed; carousel was silently catching
      // and falling through with null palette → planner throws when
      // writer_emphasis_run is set. markFailed visibly.
      let cardPalette;
      try {
        cardPalette = buildBrandPalette(brandKit);
      } catch (palErr) {
        return markFailed(`carousel: brand palette build failed — ${palErr.message}`);
      }
      const cards = [];
      for (let i = 0; i < emission.slides.length; i++) {
        const s = emission.slides[i];
        const content = {
          headline: s.content?.headline || '',
          body:     s.content?.body || '',
          cta:      s.content?.cta?.text || null,
          approved_hook: s.content?.headline || '',
          eyebrow:  s.content?.eyebrow || null,
        };
        const plan = await generateCompositionPlan({
          workspaceRunId: runId,
          topicIndex: itemIndex,
          anthropicKey: keys?.anthropicKey || null,
          designLanguageId,
          placementId: placement.id,
          content,
          imageUrl: baseImageUrl,
          imageDescription: s.content?.image?.prompt || emission.visual_world,
          brand: brandKit,
          brief: {
            audience_framing: brandProfile.audience_framing || null,
            writer_emitted_variant: s.emitted_variant || null,
            writer_emphasis_run: s.content?.emphasis_run || null,
            writer_palette: cardPalette,
          },
          username,
          strictContent: false,
        });
        cards.push({ ...plan, role: s.card_role, index: i, content, image_url: baseImageUrl });
      }

      // PlanSet for the carousel composer. Round-4 audit (Audit 4 #60)
      // found this was using POSITIONAL access (brandColors[0], [2])
      // which disagreed with the role-tagged palette the WRITER was told
      // about (outputConfig.palette.ink/paper/accent). Result: Writer
      // composed prompts naming "graphite-black accent" but renderer
      // composed images with whatever was at brandColors[2] — a different
      // hue. Use the role-tagged palette so Writer + renderer agree.
      // outputConfigSlot is the per-slot config; outputConfig.palette is
      // the role-tagged palette built upstream by buildBrandPalette. The
      // slot doesn't carry the palette directly, so we reconstruct from
      // brandKit (the same source upstream uses).
      let palette;
      try {
        palette = buildBrandPalette(brandKit);
      } catch (palErr) {
        return markFailed(`carousel: brand palette build failed — ${palErr.message}`);
      }
      // Round-5 audit (Agent 2 #3, #4): per-style ground + marker. The
      // hardcoded paper-ground inverted brutalist's intended dark default
      // (paper_on_ink); hardcoded accent-marker discarded duotone's primary
      // marker contract (slotContracts says duotone marker is `primary`).
      // Style-aware mapping aligns the carousel composer with the slot-
      // contract defaults the Writer was told about.
      const STYLE_GROUND_ROLE = {
        brutalist:               'shadow', // dark ground default
        duotone_editorial:       'shadow', // dark canvas (duotone scrim)
        quiet_editorial:         'paper',  // light canvas
        magazine_cover_portrait: 'paper',  // light canvas
      };
      const STYLE_MARKER_ROLE = {
        brutalist:               'accent',
        duotone_editorial:       'primary', // contracts say primary
        quiet_editorial:         'accent',
        magazine_cover_portrait: 'accent',
      };
      const groundRole = STYLE_GROUND_ROLE[designLanguageId] || 'paper';
      const markerRole = STYLE_MARKER_ROLE[designLanguageId] || 'accent';
      const groundPrimary = palette[groundRole]?.hex || palette.paper.hex;
      const markerColor   = palette[markerRole]?.hex || palette.accent.hex;
      if (!groundPrimary || !markerColor) {
        return markFailed('carousel: could not resolve ground_primary/marker from brand palette — configure ink/paper/accent on the Brand Kit Visual tab');
      }
      const planSet = {
        design_language_id: designLanguageId,
        carousel_theme: {
          palette_lock: { ground_primary: groundPrimary, marker_color: markerColor },
          headline_size_canvas_ratio: 0.10,
          page_counter: { show: true, position: 'bottom-right' },
        },
        cards,
      };

      const { frames } = await renderCarouselComposition({ planSet, brand: brandKit, placement });
      const frameUrls = [];
      for (let fi = 0; fi < frames.length; fi++) {
        const f = frames[fi];
        if (!f.pngBuffer) { frameUrls.push(null); continue; }
        const path = `workspace/${userId}/${runId}/${itemIndex}-carousel-${platform}-${fi}-${Date.now()}.png`;
        const { error: upErr } = await supabase.storage.from('media')
          .upload(path, f.pngBuffer, { contentType: 'image/png', upsert: false });
        if (upErr) { frameUrls.push(null); continue; }
        const { data: { publicUrl } } = supabase.storage.from('media').getPublicUrl(path);
        frameUrls.push(publicUrl);
      }

      const coverUrl = frameUrls.find((u) => u) || null;
      const failedCount = frameUrls.filter((u) => !u).length;
      await supabase.from('workspace_run_outputs').update({
        title:     emission.slides?.[0]?.content?.headline || item.title,
        copy:      emission.caption_text || '',
        hashtags:  [],
        writer_output: { ...emission, frame_urls: frameUrls, base_image_url: baseImageUrl },
        plan:      planSet,
        image_url: coverUrl,
        status:    coverUrl ? 'ready' : 'failed',
        error:     coverUrl
          ? (failedCount > 0 ? `${failedCount}/${frames.length} frames failed` : null)
          : 'All carousel frames failed to render',
        updated_at: new Date().toISOString(),
      }).eq('id', row.id);
      return { ok: !!coverUrl, rowId: row.id };
    }

    // ── format: ad (meta / linkedin — composed image per variation) ──────
    if (format === 'ad' && (emission.subplatform === 'meta' || emission.subplatform === 'linkedin')) {
      const placement = outputConfigSlot.placement;
      if (!placement) return markFailed('No placement for ad');
      if (!keys?.falKey) return markFailed('FAL_KEY missing — ad needs a background image');

      const variationResults = [];
      for (let vi = 0; vi < emission.variations.length; vi++) {
        const v = emission.variations[vi];
        let imgUrl = null;
        let imgErr = null;
        try {
          imgUrl = await generatePostBackgroundImage({
            prompt: v.image?.prompt, falKey: keys.falKey, supabase, username,
          });
          if (!imgUrl) imgErr = 'FAL returned no image';
        } catch (e) {
          imgErr = `FAL failed: ${e.message}`;
        }
        if (!imgUrl) {
          variationResults.push({ ...v, composed_image_url: null, error: imgErr });
          continue;
        }
        // Round-4 audit (Audit 4 #6): shape parity. Posts/carousels emit
        // `cta: { text, cta_enum }`; ads emit `cta: <enum string>`. The
        // composer / planner expects the object shape; passing a bare
        // string here would either render the literal enum or break.
        // Normalise to the object form so downstream sees one shape only.
        const content = {
          headline: v.headline,
          body:     v.body,
          cta:      typeof v.cta === 'string' ? { text: v.cta, cta_enum: v.cta } : v.cta,
          approved_hook: v.headline,
          eyebrow:  null,
        };
        // Round-6 audit (Agent 2 #3): pass writer_palette so the planner
        // can resolve emphasis.band_color_role → hex on ad variations.
        // Ads do not currently emit emitted_variant in the schema, but
        // the brief shape stays consistent with post + carousel.
        // Round-8 Agent 2 #3: NO silent swallow on palette build failure —
        // a missing/invalid palette must fail loud, not silently substitute null.
        let adPalette;
        try {
          adPalette = buildBrandPalette(brandKit);
        } catch (palErr) {
          return markFailed(`ad: brand palette build failed — ${palErr.message}`);
        }
        try {
          const plan = await generateCompositionPlan({
            workspaceRunId: runId,
            topicIndex: itemIndex,
            anthropicKey: keys?.anthropicKey || null,
            designLanguageId,
            placementId: placement.id,
            content,
            imageUrl: imgUrl,
            imageDescription: v.image?.prompt,
            brand: brandKit,
            brief: {
              audience_framing: brandProfile.audience_framing || null,
              writer_emitted_variant: null, // ad variations don't have emitted_variant yet
              writer_emphasis_run: null,    // ditto — ad headlines pick their own marker
              writer_palette: adPalette,
            },
            username,
            strictContent: false,
          });
          const { pngBuffer } = await renderComposition({
            designLanguageId, plan, brand: brandKit, content, placement,
          });
          const path = `workspace/${userId}/${runId}/${itemIndex}-ad-${platform}-v${vi + 1}-${Date.now()}.png`;
          const { error: upErr } = await supabase.storage.from('media')
            .upload(path, pngBuffer, { contentType: 'image/png', upsert: false });
          if (upErr) throw new Error(upErr.message);
          const { data: { publicUrl } } = supabase.storage.from('media').getPublicUrl(path);
          variationResults.push({ ...v, base_image_url: imgUrl, plan, composed_image_url: publicUrl });
        } catch (e) {
          variationResults.push({ ...v, base_image_url: imgUrl, composed_image_url: null, error: e.message });
        }
      }

      const coverUrl = variationResults.find((v) => v.composed_image_url)?.composed_image_url || null;
      const successCount = variationResults.filter((v) => v.composed_image_url).length;
      await supabase.from('workspace_run_outputs').update({
        title: emission.variations[0]?.headline || item.title,
        copy:  variationResults.map((v, i) => `[V${i + 1}] ${v.headline}\n${v.body}${v.error ? `\n⚠ ${v.error}` : ''}`).join('\n\n---\n\n'),
        hashtags: [],
        writer_output: { ...emission, variation_results: variationResults },
        image_url: coverUrl,
        status: coverUrl ? 'ready' : 'failed',
        error: coverUrl
          ? (successCount < emission.variations.length ? `${emission.variations.length - successCount}/${emission.variations.length} variations failed` : null)
          : 'All ad variations failed to render',
        updated_at: new Date().toISOString(),
      }).eq('id', row.id);
      return { ok: !!coverUrl, rowId: row.id };
    }

    // ── format: ad.google_rsa (text-only) ────────────────────────────────
    if (format === 'ad' && emission.subplatform === 'google_rsa') {
      const copyText = [
        'HEADLINES:\n' + (emission.headlines || []).map((h, i) => `  ${String(i + 1).padStart(2, '0')}. ${h}`).join('\n'),
        '\nDESCRIPTIONS:\n' + (emission.descriptions || []).map((d, i) => `  ${String(i + 1).padStart(2, '0')}. ${d}`).join('\n'),
      ].join('\n');
      await supabase.from('workspace_run_outputs').update({
        title: emission.headlines?.[0] || item.title,
        copy:  copyText,
        hashtags: [],
        writer_output: emission,
        status: 'ready',
        updated_at: new Date().toISOString(),
      }).eq('id', row.id);
      return { ok: true, rowId: row.id };
    }

    return markFailed(`Unknown emission shape: format=${format} subplatform=${emission.subplatform}`);
  } catch (err) {
    return markFailed(err.message || String(err));
  }
}

export default { renderEmission };
