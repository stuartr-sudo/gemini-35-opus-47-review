/**
 * Workspace — the single content-production page.
 *
 * Step 5 of CONTENT-TOOLS-PLAN-2026-04-23.md. User flow:
 *   1. Select brand (via ActiveBrandContext header selector).
 *   2. Discovery shows Trending + Questions (PAA), both multi-selectable.
 *   3. Items flow into the Queue on selection.
 *   4. Generate runs the queue sequentially (step 6 wires the runner).
 *
 * Gate: the brand must have output configuration (design_language_id +
 * output_formats). If not, we prompt the user to open the Brand Kit → Output
 * tab first. No fallbacks.
 */

import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, Settings, ArrowLeft, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useActiveBrand } from '@/contexts/ActiveBrandContext';
import { toast } from 'sonner';
import DiscoveryTabs from '@/components/workspace/DiscoveryTabs';
import Queue from '@/components/workspace/Queue';
import BrandOutputSidePanel from '@/components/brand/BrandOutputSidePanel';

const DESIGN_LANGUAGE_NAMES = {
  brutalist: 'Brutalist',
  magazine_cover_portrait: 'Magazine',
  duotone_editorial: 'Duotone',
  quiet_editorial: 'Quiet Editorial',
};

const FORMAT_NAMES = {
  post: 'Post',
  carousel: 'Carousel',
  ad: 'Ad',
};

export default function WorkspacePage() {
  const { brand, brands, activeBrandId, setActiveBrand, loading: brandsLoading } = useActiveBrand();
  const navigate = useNavigate();

  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [queueItems, setQueueItems] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [outputPanelOpen, setOutputPanelOpen] = useState(false);

  const startGenerate = async () => {
    if (!brand?.id || queueItems.length === 0) return;
    setGenerating(true);
    try {
      const res = await apiFetch('/api/workspace/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brand_kit_id: brand.id, items: queueItems }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);

      // Remove queued items from the Discovery caches so used topics/questions
      // don't resurface next time the user opens the tab.
      try {
        const queuedTrending = new Set(queueItems.filter(i => i.source === 'trending').map(i => i.id));
        const queuedPaa = new Set(queueItems.filter(i => i.source === 'paa').map(i => i.id));

        if (profile?.id && queuedTrending.size > 0) {
          const k = `ws:discovery:trending:${profile.id}`;
          const raw = localStorage.getItem(k);
          if (raw) {
            const cache = JSON.parse(raw);
            cache.topics = (cache.topics || []).filter(t => !queuedTrending.has(t.id));
            localStorage.setItem(k, JSON.stringify(cache));
          }
        }
        if (brand?.id && queuedPaa.size > 0) {
          const k = `ws:discovery:paa:${brand.id}`;
          const raw = localStorage.getItem(k);
          if (raw) {
            const cache = JSON.parse(raw);
            cache.themes = (cache.themes || []).map(theme => ({
              ...theme,
              questions: (theme.questions || []).filter(q => !queuedPaa.has(`paa-${q.id}`)),
              question_count: (theme.questions || []).filter(q => !queuedPaa.has(`paa-${q.id}`)).length,
            })).filter(t => t.question_count > 0);
            localStorage.setItem(k, JSON.stringify(cache));
          }
        }
      } catch (cacheErr) {
        console.warn('[workspace] cache prune failed (non-fatal):', cacheErr);
      }

      toast.warning(`Queue running — ${queueItems.length} item${queueItems.length === 1 ? '' : 's'} in progress.`);
      navigate(`/workspace/runs/${data.run_id}`);
    } catch (err) {
      toast.error(`Couldn't start run: ${err.message}`);
    } finally {
      setGenerating(false);
    }
  };

  // Load the brand_profile linked to the active brand_kit so we have
  // design_language_id, output_formats, format_platforms available.
  const loadProfile = useCallback(async () => {
    if (!brand?.id) { setProfile(null); return; }
    setProfileLoading(true);
    try {
      const res = await apiFetch('/api/brands/profiles');
      const data = await res.json();
      const p = (data.profiles || []).find(x => x.brand_kit_id === brand.id);
      if (!p) { setProfile(null); return; }
      const detailRes = await apiFetch(`/api/brands/profiles/${p.id}`);
      const detail = await detailRes.json();
      setProfile(detail.profile || null);
    } catch (err) {
      console.error('[workspace] profile load failed:', err);
      setProfile(null);
    } finally {
      setProfileLoading(false);
    }
  }, [brand?.id]);

  useEffect(() => { loadProfile(); }, [loadProfile]);

  // Re-hydrate when the BrandKitModal fires a profile-updated event for this
  // brand, so a config save made in a modal over /workspace reflects
  // immediately without a page reload.
  useEffect(() => {
    const onUpdated = (e) => {
      if (!brand?.id) return;
      if (!e.detail?.brand_kit_id || e.detail.brand_kit_id === brand.id) {
        loadProfile();
      }
    };
    window.addEventListener('brand-profile-updated', onUpdated);
    return () => window.removeEventListener('brand-profile-updated', onUpdated);
  }, [brand?.id, loadProfile]);

  // Reset queue when brand changes so items from brand A don't leak into brand B.
  useEffect(() => { setQueueItems([]); }, [brand?.id]);

  const selectedIds = new Set(queueItems.map(i => i.id));

  const toggleItem = (item) => {
    setQueueItems(prev =>
      prev.some(x => x.id === item.id)
        ? prev.filter(x => x.id !== item.id)
        : [...prev, item]
    );
  };

  const removeFromQueue = (id) => {
    setQueueItems(prev => prev.filter(x => x.id !== id));
  };

  // Brand output configuration checks
  const hasLanguage = !!profile?.design_language_id;
  const hasFormats = Array.isArray(profile?.output_formats) && profile.output_formats.length > 0;
  const formatPlatforms = profile?.format_platforms || {};
  const missingPlatforms = hasFormats
    ? profile.output_formats.filter(f => !(formatPlatforms[f] || []).length)
    : [];
  const isConfigured = hasLanguage && hasFormats && missingPlatforms.length === 0;

  // ── Loading / empty states ───────────────────────────────────────────────
  if (brandsLoading) {
    return <PageFrame><Loader2 className="w-5 h-5 animate-spin text-gray-500" /></PageFrame>;
  }

  if (!brand) {
    return (
      <PageFrame>
        <BrandSelector brands={brands} activeBrandId={activeBrandId} onChange={setActiveBrand} />
        <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
          <div className="text-sm text-gray-700 mb-1">No brand selected.</div>
          <div className="text-xs text-gray-500">Pick a brand above, or add one in the Brand Kit.</div>
        </div>
      </PageFrame>
    );
  }

  return (
    <PageFrame>
      <BrandSelector brands={brands} activeBrandId={activeBrandId} onChange={setActiveBrand} />

      {/* Output summary strip */}
      <div className="mb-4 rounded-xl border border-gray-200 bg-white p-4">
        {profileLoading ? (
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading brand configuration…
          </div>
        ) : isConfigured ? (
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <Pill label="Language" value={DESIGN_LANGUAGE_NAMES[profile.design_language_id] || profile.design_language_id} />
              <Pill label="Formats" value={profile.output_formats.map(f => FORMAT_NAMES[f] || f).join(' · ')} />
              <Pill
                label="Placements"
                value={profile.output_formats.map(f => `${FORMAT_NAMES[f] || f}: ${(formatPlatforms[f] || []).length}`).join(' · ')}
              />
            </div>
            <button
              type="button"
              onClick={() => setOutputPanelOpen(true)}
              className="text-[11px] text-gray-500 hover:text-gray-900 flex items-center gap-1"
            >
              <Settings className="w-3 h-3" /> Edit output config
            </button>
          </div>
        ) : (
          <NotConfiguredNotice
            hasLanguage={hasLanguage}
            hasFormats={hasFormats}
            missingPlatforms={missingPlatforms}
            onRefresh={loadProfile}
            onOpenPanel={() => setOutputPanelOpen(true)}
            refreshing={profileLoading}
          />
        )}
      </div>

      {/* Discovery + Queue */}
      {isConfigured && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <DiscoveryTabs
              brand={brand}
              brandProfile={profile}
              selectedIds={selectedIds}
              onToggle={toggleItem}
            />
          </div>
          <div className="lg:sticky lg:top-6 self-start">
            <Queue
              items={queueItems}
              onRemove={removeFromQueue}
              onGenerate={startGenerate}
              generating={generating}
            />
          </div>
        </div>
      )}

      <BrandOutputSidePanel
        isOpen={outputPanelOpen}
        onClose={() => setOutputPanelOpen(false)}
        brand={brand}
      />
    </PageFrame>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function PageFrame({ children }) {
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-6xl mx-auto p-6">
        <Link
          to="/studio"
          className="inline-flex items-center gap-1.5 text-xs text-gray-600 hover:text-gray-900 mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Studio
        </Link>
        <div className="mb-5">
          <h1 className="text-2xl font-bold text-gray-900">Workspace</h1>
          <p className="text-sm text-gray-600 mt-0.5">
            Brand Kit drives every decision. Pick topics. Queue runs. Outputs emerge.
          </p>
        </div>
        {children}
      </div>
    </div>
  );
}

function BrandSelector({ brands, activeBrandId, onChange }) {
  if (!brands || brands.length === 0) {
    return (
      <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        No brands yet. Create one in the Brand Kit first.
      </div>
    );
  }
  return (
    <div className="mb-4 flex items-center gap-2">
      <label className="text-xs font-semibold text-gray-700">Brand</label>
      <select
        value={activeBrandId || ''}
        onChange={e => onChange(e.target.value)}
        className="rounded border border-gray-300 px-2.5 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/30"
      >
        {brands.map(b => (
          <option key={b.id} value={b.id}>{b.brand_name || b.username}</option>
        ))}
      </select>
    </div>
  );
}

function Pill({ label, value }) {
  return (
    <div className="text-xs">
      <span className="text-gray-500">{label}: </span>
      <span className="font-medium text-gray-900">{value}</span>
    </div>
  );
}

function NotConfiguredNotice({ hasLanguage, hasFormats, missingPlatforms, onRefresh, onOpenPanel, refreshing }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="text-sm font-semibold text-[#4C1D95]">Brand isn't configured for output yet.</div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="flex items-center gap-1 text-[11px] px-2 py-1 rounded border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            title="Reload from the database."
          >
            {refreshing ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
            Refresh
          </button>
          <button
            type="button"
            onClick={onOpenPanel}
            className="flex items-center gap-1 text-[11px] px-2 py-1 rounded bg-[#7C3AED] text-white hover:bg-[#6D28D9]"
          >
            <Settings className="w-3 h-3" />
            Configure
          </button>
        </div>
      </div>
      <div className="text-xs text-gray-700 leading-relaxed">
        Click <span className="font-semibold">Configure</span> above to set:
      </div>
      <ul className="mt-2 space-y-1 text-xs text-gray-700">
        <li className="flex items-start gap-2">
          <span className={hasLanguage ? 'text-emerald-600' : 'text-amber-600'}>{hasLanguage ? '✓' : '○'}</span>
          Design language (Brutalist / Magazine / Duotone / Quiet).
        </li>
        <li className="flex items-start gap-2">
          <span className={hasFormats ? 'text-emerald-600' : 'text-amber-600'}>{hasFormats ? '✓' : '○'}</span>
          At least one output format (Post / Carousel / Ad).
        </li>
        <li className="flex items-start gap-2">
          <span className={missingPlatforms.length === 0 ? 'text-emerald-600' : 'text-amber-600'}>
            {missingPlatforms.length === 0 ? '✓' : '○'}
          </span>
          At least one platform per enabled format
          {missingPlatforms.length > 0 && (
            <span className="text-amber-700"> (missing: {missingPlatforms.join(', ')})</span>
          )}.
        </li>
      </ul>
      <div className="mt-3 text-[11px] text-gray-500 italic">
        Saved and still stuck? The modal now shows an error toast if save fails — if no toast appeared, try the Refresh button.
      </div>
    </div>
  );
}
