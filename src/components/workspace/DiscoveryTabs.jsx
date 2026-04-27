/**
 * DiscoveryTabs — Trending + Questions (PAA), both multi-selectable.
 *
 * Step 5 of CONTENT-TOOLS-PLAN-2026-04-23.md. Real data, no mocks:
 *   - Trending → /api/brands/generate-topics (Claude Opus 4.7 + audience research + Exa)
 *   - Questions → /api/studio/paa-themes (DataForSEO PAA, grouped by theme)
 *
 * Emits onToggle(item) when the user checks/unchecks a row. The parent owns
 * the selection set — this component is stateless with respect to "selected".
 */

import React, { useEffect, useState } from 'react';
import { Loader2, RefreshCw, Sparkles, HelpCircle, Check, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import usePersistentState from '@/hooks/usePersistentState';

export default function DiscoveryTabs({ brand, brandProfile, selectedIds, onToggle }) {
  // Persist the active tab per brand so a tab switch isn't lost on reload.
  const [activeTab, setActiveTab] = usePersistentState(
    brand?.id ? `ws:discovery:tab:${brand.id}` : null,
    'trending',
  );

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="bg-gray-100 mb-4">
          <TabsTrigger value="trending" className="text-xs data-[state=active]:bg-[#7C3AED] data-[state=active]:text-white">
            <Sparkles className="w-3 h-3 mr-1.5 inline" /> Trending
          </TabsTrigger>
          <TabsTrigger value="questions" className="text-xs data-[state=active]:bg-[#7C3AED] data-[state=active]:text-white">
            <HelpCircle className="w-3 h-3 mr-1.5 inline" /> Questions (PAA)
          </TabsTrigger>
        </TabsList>

        <TabsContent value="trending">
          <TrendingList
            brand={brand}
            brandProfile={brandProfile}
            selectedIds={selectedIds}
            onToggle={onToggle}
            enabled={activeTab === 'trending'}
          />
        </TabsContent>

        <TabsContent value="questions">
          <QuestionsList
            brand={brand}
            selectedIds={selectedIds}
            onToggle={onToggle}
            enabled={activeTab === 'questions'}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Trending
// ─────────────────────────────────────────────────────────────────────────────

function TrendingList({ brand, brandProfile, selectedIds, onToggle, enabled }) {
  // Persisted per-brand cache of discovered topics + 'fetched' flag so a
  // tab switch / reload / navigation doesn't reset the list.
  const storageKey = brandProfile?.id ? `ws:discovery:trending:${brandProfile.id}` : null;
  const [cache, setCache] = usePersistentState(storageKey, { topics: [], fetched: false });
  const topics = Array.isArray(cache?.topics) ? cache.topics : [];
  const fetched = !!cache?.fetched;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchTopics = async (append = false) => {
    if (!brandProfile?.id) {
      setError('Brand profile required. Configure the brand in the Brand Kit.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/brands/generate-topics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand_profile_id: brandProfile.id,
          count: 8,
          include_news: true,
        }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      const incoming = (data.topics || []).map((t, idx) => ({
        id: t.id || `trending-${Date.now()}-${idx}`,
        source: 'trending',
        title: t.title,
        hook: t.hook_concept || t.hook || '',
        payoff: t.payoff || null,
        story_context: t.story_context || null,
        emotional_driver: t.emotional_driver || null,
        is_evergreen: t.is_evergreen ?? null,
        grounded_in: t.grounded_in || null,
        content_angle_id: t.content_angle_id || null,
      }));
      setCache(prev => {
        const prevTopics = Array.isArray(prev?.topics) ? prev.topics : [];
        const merged = append ? dedupeById([...prevTopics, ...incoming]) : incoming;
        return { topics: merged, fetched: true, fetchedAt: new Date().toISOString() };
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const clearCache = () => setCache({ topics: [], fetched: false });

  // Only fetch on first enter if no cached topics exist.
  useEffect(() => {
    if (enabled && !fetched && topics.length === 0 && brandProfile?.id) {
      fetchTopics(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, brandProfile?.id]);

  return (
    <ListFrame
      title="Trending"
      subtitle="Discovered from your brand's audience research, recent news, and outlier content patterns. Cached locally — survives tab switches + reloads."
      loading={loading}
      error={error}
      count={topics.length}
      onFindMore={() => fetchTopics(true)}
      findMoreLabel="Find more"
      headerExtras={topics.length > 0 ? (
        <button
          type="button"
          onClick={clearCache}
          className="flex items-center gap-1 text-[11px] px-2 py-1 rounded border border-gray-300 text-gray-600 hover:bg-gray-50"
          title="Clear this brand's cached trending topics."
        >
          <Trash2 className="w-3 h-3" /> Clear
        </button>
      ) : null}
    >
      {topics.map(t => (
        <TopicRow
          key={t.id}
          item={t}
          checked={selectedIds.has(t.id)}
          onToggle={() => onToggle(t)}
        />
      ))}
      {fetched && !loading && topics.length === 0 && (
        <div className="text-xs text-gray-500 italic p-3">No trending topics returned. Try "Find more" or check the brand has audience research.</div>
      )}
    </ListFrame>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Questions (PAA)
// ─────────────────────────────────────────────────────────────────────────────

function QuestionsList({ brand, selectedIds, onToggle, enabled }) {
  // Persisted per-brand PAA snapshot (themes + metadata + filter toggles).
  const storageKey = brand?.id ? `ws:discovery:paa:${brand.id}` : null;
  const [cache, setCache] = usePersistentState(storageKey, {
    themes: [], fetched: false, tenant: null,
    usedHidden: 0, curatedHidden: 0,
    excludeUsed: true, onlyQuestionThemes: true,
  });
  const themes = Array.isArray(cache?.themes) ? cache.themes : [];
  const fetched = !!cache?.fetched;
  const tenant = cache?.tenant || null;
  const usedHidden = cache?.usedHidden || 0;
  const curatedHidden = cache?.curatedHidden || 0;
  const excludeUsed = cache?.excludeUsed ?? true;
  const onlyQuestionThemes = cache?.onlyQuestionThemes ?? true;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchThemes = async () => {
    if (!brand?.id) {
      setError('Pick a brand first.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/studio/paa-themes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand_kit_id: brand.id,
          tool: 'workspace',
          exclude_used: excludeUsed,
          only_question_themes: onlyQuestionThemes,
        }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setCache(prev => ({
        ...prev,
        themes: data.themes || [],
        tenant: data.tenant || null,
        usedHidden: data.used_hidden_count || 0,
        curatedHidden: data.curated_themes_hidden || 0,
        fetched: true,
        fetchedAt: new Date().toISOString(),
      }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const clearCache = () => setCache({
    themes: [], fetched: false, tenant: null,
    usedHidden: 0, curatedHidden: 0,
    excludeUsed, onlyQuestionThemes,
  });

  // Fetch on first enter only if no cached themes. Filter toggles trigger a
  // refetch because they change what the server returns.
  useEffect(() => {
    if (enabled && !fetched && themes.length === 0 && brand?.id) {
      fetchThemes();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, brand?.id]);

  // Refetch whenever a filter toggle changes, but not on first mount if we
  // already have cached data. Track previous toggle values.
  const firstToggleRef = React.useRef(true);
  useEffect(() => {
    if (!enabled || !brand?.id) return;
    if (firstToggleRef.current) { firstToggleRef.current = false; return; }
    fetchThemes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [excludeUsed, onlyQuestionThemes]);

  const totalQuestions = themes.reduce((sum, t) => sum + (t.questions?.length || 0), 0);

  return (
    <ListFrame
      title="Questions (PAA)"
      subtitle={
        tenant
          ? <>Real People Also Ask queries from <span className="font-medium text-gray-900">{tenant}</span>, grouped by theme.</>
          : 'Real People Also Ask queries, keyword-matched to the brand.'
      }
      loading={loading}
      error={error}
      count={totalQuestions}
      onFindMore={() => fetchThemes()}
      findMoreLabel="Refresh"
      headerExtras={
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-[11px] text-gray-600 cursor-pointer" title="Hide questions already used in a previous run.">
            <input type="checkbox" checked={excludeUsed} onChange={e => setCache(c => ({ ...c, excludeUsed: e.target.checked }))} />
            Hide used ({usedHidden})
          </label>
          <label className="flex items-center gap-1.5 text-[11px] text-gray-600 cursor-pointer"
                 title="Hide themes that aren't real Google PAA queries (Doubleclicker content-planning labels like 'Master pillar overview', 'Hub intro for X').">
            <input type="checkbox" checked={onlyQuestionThemes} onChange={e => setCache(c => ({ ...c, onlyQuestionThemes: e.target.checked }))} />
            Real questions only ({curatedHidden} hidden)
          </label>
          <button
            type="button"
            onClick={clearCache}
            className="flex items-center gap-1 text-[11px] px-2 py-1 rounded border border-gray-300 text-gray-600 hover:bg-gray-50"
            title="Clear the cached PAA snapshot for this brand."
          >
            <Trash2 className="w-3 h-3" /> Clear
          </button>
        </div>
      }
    >
      {themes.map((theme, idx) => (
        <details key={idx} className="rounded-lg border border-gray-200 bg-gray-50" open={idx === 0}>
          <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-gray-800 flex items-center justify-between hover:bg-gray-100 rounded-t-lg">
            <span className="truncate pr-2">{theme.theme}</span>
            <span className="text-[10px] text-gray-500 flex-shrink-0">{theme.question_count} questions</span>
          </summary>
          <div className="p-2 space-y-1 bg-white rounded-b-lg">
            {(theme.questions || []).map(q => {
              const id = `paa-${q.id}`;
              const checked = selectedIds.has(id);
              const item = {
                id,
                source: 'paa',
                title: q.keyword,
                hook: '',
                commercial_score: q.commercial_score,
                used_before: q.used_before,
                paa_question_id: q.id,
              };
              return (
                <TopicRow
                  key={id}
                  item={item}
                  checked={checked}
                  onToggle={() => onToggle(item)}
                  compact
                  badge={q.used_before ? 'used before' : null}
                />
              );
            })}
          </div>
        </details>
      ))}
      {fetched && !loading && themes.length === 0 && (
        <div className="text-xs text-gray-500 italic p-3">
          No PAA questions for this brand yet. Your brand needs a matching DataForSEO pull (Doubleclicker) or a domain/expertise that matches an existing question in the pool.
        </div>
      )}
    </ListFrame>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared list frame + row
// ─────────────────────────────────────────────────────────────────────────────

function ListFrame({ title, subtitle, loading, error, count, onFindMore, findMoreLabel = 'Find more', headerExtras, children }) {
  return (
    <div>
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-gray-900">{title} <span className="ml-1 text-[11px] text-gray-500">({count})</span></div>
          {subtitle && <div className="text-[11px] text-gray-500 mt-0.5">{subtitle}</div>}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {headerExtras}
          <button
            type="button"
            onClick={onFindMore}
            disabled={loading}
            className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded border border-gray-300 hover:bg-gray-50 disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
            {findMoreLabel}
          </button>
        </div>
      </div>

      {error && <div className="mb-2 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-900">{error}</div>}

      <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
        {loading && count === 0 && (
          <div className="flex items-center gap-2 text-xs text-gray-500 p-3">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Discovering…
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

function TopicRow({ item, checked, onToggle, compact = false, badge = null }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={
        'w-full text-left rounded-lg border px-3 py-2 transition flex items-start gap-2 ' +
        (checked
          ? 'border-[#7C3AED] bg-[#7C3AED]/5'
          : 'border-gray-200 bg-white hover:border-gray-400')
      }
    >
      <span
        className={`mt-0.5 inline-flex items-center justify-center w-4 h-4 rounded border flex-shrink-0 ${
          checked ? 'bg-[#7C3AED] border-[#7C3AED] text-white' : 'bg-white border-gray-300'
        }`}
      >
        {checked && <Check className="w-3 h-3" />}
      </span>
      <div className="flex-1 min-w-0">
        <div className={`text-${compact ? '[12px]' : 'sm'} font-medium ${checked ? 'text-[#4C1D95]' : 'text-gray-900'} leading-snug`}>
          {item.title}
        </div>
        {!compact && item.hook && (
          <div className="text-[11px] text-gray-600 mt-0.5 line-clamp-2">{item.hook}</div>
        )}
        {!compact && (item.emotional_driver || item.is_evergreen !== null) && (
          <div className="mt-1 flex gap-1.5 flex-wrap">
            {item.emotional_driver && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">{item.emotional_driver}</span>
            )}
            {item.is_evergreen === true && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">Evergreen</span>
            )}
            {item.is_evergreen === false && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">News</span>
            )}
            {item.grounded_in && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-800" title={item.grounded_in}>Grounded</span>
            )}
          </div>
        )}
        {badge && (
          <span className="inline-block mt-1 text-[10px] px-1.5 py-0.5 rounded bg-gray-200 text-gray-600">{badge}</span>
        )}
      </div>
    </button>
  );
}

// Dedupe an array of items by their `id`, keeping the first occurrence.
// Used by Trending "Find more" so repeated fetches don't re-surface the same
// topic twice (server-side dedup + client-side belt-and-braces).
function dedupeById(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    if (!it || !it.id || seen.has(it.id)) continue;
    seen.add(it.id);
    out.push(it);
  }
  return out;
}
