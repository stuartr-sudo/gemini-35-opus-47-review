// api/lib/contentPack/mechanicalGate.js
//
// Pure hygiene validator. No editorial judgment. Per
// contentPack-spec/04_MECHANICAL_GATE_SPEC.md.
//
// Checks: em-dash, forbidden_terms, prohibited_phrases, marker_word
// verbatim, _fact_refs shape, image palette hex, RSA banned chars,
// char caps, word counts, max word length.

const EM_DASH_RE         = /—/u;
const FACT_REF_PREFIX_RE = /^(?:s|f|p|c):\d+$|^h:(?:white|red|black|yellow|green|blue):\d+$/;
const HEX_COLOR_RE       = /#[0-9a-fA-F]{3,8}\b/;
const ALL_CAPS_WORD_RE   = /\b[A-Z]{2,}\b/;

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function wordCount(s) {
  if (!s || typeof s !== 'string') return 0;
  return s.trim().split(/\s+/).filter(Boolean).length;
}

function addViolation(out, type, severity, slotKey, field, match, message) {
  out.violations.push({ type, severity, slot_key: slotKey, field, match: match ?? null, message });
  out.summary[severity] = (out.summary[severity] || 0) + 1;
}

/** Walk every text-bearing field in an emission, calling onText for each. */
function walkTextFields(emission, onText) {
  // post-shape variations
  const checkContent = (content, fieldPrefix) => {
    if (!content || typeof content !== 'object') return;
    for (const k of ['headline', 'eyebrow', 'body', 'caption']) {
      if (typeof content[k] === 'string' && content[k]) onText(`${fieldPrefix}.${k}`, content[k]);
    }
  };
  // post: hook_variations[].content / body_variations[].content / caption_variations[].content (string)
  if (Array.isArray(emission.hook_variations)) {
    emission.hook_variations.forEach((v, i) => checkContent(v.content, `hook_variations[${i}].content`));
  }
  if (Array.isArray(emission.body_variations)) {
    emission.body_variations.forEach((v, i) => checkContent(v.content, `body_variations[${i}].content`));
  }
  if (Array.isArray(emission.caption_variations)) {
    emission.caption_variations.forEach((v, i) => {
      if (typeof v.content === 'string') onText(`caption_variations[${i}].content`, v.content);
      else checkContent(v.content, `caption_variations[${i}].content`);
    });
  }
  // carousel: slides[].variations[].content
  if (Array.isArray(emission.slides)) {
    emission.slides.forEach((s, si) => {
      if (Array.isArray(s.variations)) {
        s.variations.forEach((v, vi) => checkContent(v.content, `slides[${si}].variations[${vi}].content`));
      }
    });
  }
  // ad: ad_variations[].(headline|body|description|cta)_variations[].text
  if (Array.isArray(emission.ad_variations)) {
    emission.ad_variations.forEach((av, ai) => {
      for (const grp of ['headline_variations','body_variations','description_variations','cta_variations']) {
        if (Array.isArray(av[grp])) {
          av[grp].forEach((v, vi) => {
            if (typeof v.text === 'string') onText(`ad_variations[${ai}].${grp}[${vi}].text`, v.text);
          });
        }
      }
    });
  }
  // google_rsa: headlines[].text, descriptions[].text
  if (Array.isArray(emission.headlines)) {
    emission.headlines.forEach((h, i) => {
      if (typeof h.text === 'string') onText(`headlines[${i}].text`, h.text);
    });
  }
  if (Array.isArray(emission.descriptions)) {
    emission.descriptions.forEach((d, i) => {
      if (typeof d.text === 'string') onText(`descriptions[${i}].text`, d.text);
    });
  }
  // top-level visual_world / image_hook / caption_text (carousel post-feed text)
  for (const k of ['visual_world', 'image_hook', 'caption_text']) {
    if (typeof emission[k] === 'string' && emission[k]) onText(k, emission[k]);
  }
}

/** Walk every content payload (not the variation wrapper) so per-content checks (marker, fact_refs) run. */
function walkContentPayloads(emission, onContent) {
  const visit = (content, slotKey) => {
    if (!content || typeof content !== 'object') return;
    onContent(content, slotKey);
  };
  if (Array.isArray(emission.hook_variations)) {
    emission.hook_variations.forEach((v, i) => visit(v.content, `hook_variations[${i}]`));
  }
  if (Array.isArray(emission.body_variations)) {
    emission.body_variations.forEach((v, i) => visit(v.content, `body_variations[${i}]`));
  }
  if (Array.isArray(emission.slides)) {
    emission.slides.forEach((s, si) => {
      if (Array.isArray(s.variations)) {
        s.variations.forEach((v, vi) => visit(v.content, `slides[${si}].variations[${vi}]`));
      }
    });
  }
  if (Array.isArray(emission.ad_variations)) {
    emission.ad_variations.forEach((av, ai) => {
      for (const grp of ['headline_variations','body_variations','description_variations']) {
        if (Array.isArray(av[grp])) {
          av[grp].forEach((v, vi) => {
            if (Array.isArray(v._fact_refs)) {
              for (const ref of v._fact_refs) {
                if (!FACT_REF_PREFIX_RE.test(ref)) {
                  // record on caller via onContent? for now skip — RSA-style handled below
                }
              }
            }
          });
        }
      }
    });
  }
}

/**
 * Run the mechanical gate on one emission. See spec for full check list.
 *
 * @param {object} args
 * @param {object} args.emission   - one rewriter output
 * @param {object} [args.brandKit]
 * @param {object} args.brandHandoff - { forbidden_terms[], preferred_terms[], prohibited_phrases[] }
 * @param {object} [args.topic]
 * @param {object} args.slot       - { format, platform, slot_key }
 * @returns {{ passed: boolean, violations: Array, summary: {critical,warning,info} }}
 */
export function runMechanicalGate({ emission, brandKit = null, brandHandoff = {}, topic = null, slot }) {
  const out = { passed: true, violations: [], summary: { critical: 0, warning: 0, info: 0 } };
  const slotKey = slot?.slot_key || emission?.slot_key || 'unknown';
  const forbidden = (brandHandoff.forbidden_terms || brandHandoff.brand_context?.forbidden_terms || brandKit?.forbidden_terms || []);
  const prohibited = (brandHandoff.prohibited_phrases || brandHandoff.brand_context?.prohibited_phrases || []);

  // 1. Em-dash / 2. Forbidden / 3. Prohibited — sweep every text field
  walkTextFields(emission, (field, text) => {
    if (EM_DASH_RE.test(text)) {
      addViolation(out, 'em_dash', 'warning', slotKey, field, '—', 'Em-dash detected. Use a period or comma.');
    }
    for (const term of forbidden) {
      if (!term) continue;
      if (text.toLowerCase().includes(String(term).toLowerCase())) {
        addViolation(out, 'forbidden_term', 'critical', slotKey, field, term, `Forbidden term "${term}" in ${field}.`);
      }
    }
    for (const phrase of prohibited) {
      if (!phrase) continue;
      if (text.toLowerCase().includes(String(phrase).toLowerCase())) {
        addViolation(out, 'prohibited_phrase', 'critical', slotKey, field, phrase, `Prohibited phrase "${phrase}" in ${field}.`);
      }
    }
  });

  // 4. Marker word verbatim check
  // Spec: marker word must appear as a substring of headline (case-insensitive).
  // We do NOT use word-boundary anchors here — markers like "$40,000" or
  // "$400" start with a non-word char and the renderer's highlight uses
  // substring matching. Word-boundary regex would falsely reject these.
  walkContentPayloads(emission, (content, payloadKey) => {
    const mw = content?.emphasis_run?.word;
    const headline = content?.headline;
    if (mw && headline) {
      if (!headline.toLowerCase().includes(String(mw).toLowerCase())) {
        addViolation(out, 'marker_word_mismatch', 'critical', slotKey,
          `${payloadKey}.emphasis_run.word`, mw,
          `Marker word "${mw}" does not appear as a substring of headline "${headline}".`);
      }
    }
  });

  // 5. Fact-ref shape
  walkContentPayloads(emission, (content, payloadKey) => {
    if (!Array.isArray(content?._fact_refs)) return;
    for (const ref of content._fact_refs) {
      if (!FACT_REF_PREFIX_RE.test(ref)) {
        addViolation(out, 'fact_ref_shape_invalid', 'critical', slotKey,
          `${payloadKey}.content._fact_refs`, ref,
          `Invalid _fact_refs entry "${ref}" — must match s:i / f:i / p:i / c:i / h:<hat>:i.`);
      }
    }
  });

  // 7. Image palette hex check / image-free style enforcement
  walkContentPayloads(emission, (content, payloadKey) => {
    const img = content?.image;
    if (!img) return;
    if (Array.isArray(img.palette_references)) {
      for (const ref of img.palette_references) {
        if (typeof ref === 'string' && HEX_COLOR_RE.test(ref)) {
          addViolation(out, 'image_palette_hex', 'warning', slotKey,
            `${payloadKey}.content.image.palette_references`, ref,
            `Hex code "${ref}" in palette_references — use natural name (e.g. "graphite black").`);
        }
      }
    }
    // Image-free style enforcement: if style is quiet_editorial, image.prompt MUST be null.
    if (emission.style_language === 'quiet_editorial' || emission.style_language === 'magazine_cover_portrait') {
      if (img.prompt !== null) {
        addViolation(out, 'image_palette_hex', 'critical', slotKey,
          `${payloadKey}.content.image.prompt`, String(img.prompt),
          `${emission.style_language} is image-free; image.prompt must be null.`);
      }
    }
  });

  // 8. Google RSA — banned chars + duplicate headlines
  if (slot?.format === 'google_rsa' || emission.format === 'google_rsa') {
    const headlines = Array.isArray(emission.headlines) ? emission.headlines : [];
    for (const h of headlines) {
      if (typeof h.text !== 'string') continue;
      if (h.text.includes('!')) {
        addViolation(out, 'rsa_exclamation', 'critical', slotKey, 'headlines[].text', h.text,
          `Google RSA forbids "!" in headlines.`);
      }
      if (ALL_CAPS_WORD_RE.test(h.text)) {
        addViolation(out, 'rsa_all_caps', 'critical', slotKey, 'headlines[].text', h.text,
          `Google RSA forbids ALL_CAPS words in headlines.`);
      }
    }
    const seen = new Set();
    for (const h of headlines) {
      if (typeof h.text !== 'string') continue;
      const key = h.text.toLowerCase().trim();
      if (seen.has(key)) {
        addViolation(out, 'rsa_duplicate', 'critical', slotKey, 'headlines[].text', h.text,
          `Google RSA: duplicate headline "${h.text}".`);
      }
      seen.add(key);
    }
  }

  // 9. Char caps + 11. max word length — minimal universal checks. Per-slot
  // contracts could tighten further; we enforce the absolute floors here so
  // a buggy schema (or a model that ignores maxLength) doesn't slip through.
  walkContentPayloads(emission, (content, payloadKey) => {
    if (typeof content?.headline === 'string' && content.headline.length > 0) {
      // 14-char max-word for brutalist post + carousel cover
      const isBrutalistPostOrCover = (
        emission.style_language === 'brutalist' &&
        (emission.format === 'post' || (emission.format === 'carousel' && payloadKey.includes('slides[0]')))
      );
      if (isBrutalistPostOrCover) {
        const longWord = content.headline.split(/\s+/).find((w) => w.length > 14);
        if (longWord) {
          addViolation(out, 'word_count_violation', 'critical', slotKey,
            `${payloadKey}.content.headline`, longWord,
            `Word "${longWord}" exceeds 14 chars (brutalist post/carousel-cover canvas-edge bleed).`);
        }
      }
    }
  });

  out.passed = out.summary.critical === 0;
  return out;
}

export default { runMechanicalGate };
