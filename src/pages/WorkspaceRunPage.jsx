/**
 * Workspace Run — lives at /workspace/runs/:id
 *
 * Step 7 UX: compact thumbnail grid + click-to-expand detail modal.
 * Group-by toggle: Topic (default) or Platform. Detail modal shows the
 * full output at real aspect ratio, expanded copy, and prev/next
 * navigation through the current group's outputs (swipe with ← → or
 * buttons).
 */

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, Loader2, AlertTriangle, Download, Check, RefreshCw,
  Copy, CheckCheck, ExternalLink, ChevronLeft, ChevronRight, X as XIcon,
  Code2,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { toast } from 'sonner';
import FeedPreview from '@/components/workspace/FeedPreview';

const PLATFORM_ASPECT = {
  linkedin: '4 / 5',
  instagram: '4 / 5',
  facebook: '4 / 5',
  threads: '1 / 1',
  x: '16 / 9',
  pinterest: '2 / 3',
  og_card: '1.91 / 1',
  meta: '4 / 5',
  google: '16 / 9',
};

const PLATFORM_LABEL = {
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
  facebook: 'Facebook',
  threads: 'Threads',
  x: 'X',
  pinterest: 'Pinterest',
  og_card: 'OG Card',
  meta: 'Meta',
  google: 'Google',
};

const DESIGN_LANGUAGE_LABEL = {
  brutalist: 'Brutalist',
  magazine_cover_portrait: 'Magazine',
  duotone_editorial: 'Duotone',
  quiet_editorial: 'Quiet Editorial',
};

export default function WorkspaceRunPage() {
  const { id } = useParams();
  const [run, setRun] = useState(null);
  const [outputs, setOutputs] = useState([]);
  const [brand, setBrand] = useState(null);
  const [counts, setCounts] = useState({ ready: 0, approved: 0, failed: 0, generating: 0, pending: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [groupBy, setGroupBy] = useState('topic');      // 'topic' | 'platform'
  const [detail, setDetail] = useState(null);           // { groupKey, index } | null

  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/workspace/runs/${id}`);
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setRun(data.run);
      setOutputs(data.outputs || []);
      setBrand(data.brand || null);
      setCounts(data.counts || counts);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!run) return;
    if (run.status === 'completed' || run.status === 'failed') return;
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [run, load]);

  const patchOutput = (next) =>
    setOutputs(prev => prev.map(o => o.id === next.id ? next : o));

  const toggleApprove = async (output) => {
    try {
      const next = output.status === 'approved' ? 'unapprove' : 'approve';
      const res = await apiFetch(`/api/workspace/runs/${id}/outputs/${output.id}/${next}`, { method: 'POST' });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      patchOutput(data.output);
      setCounts(c => {
        const copy = { ...c };
        if (output.status === 'approved') {
          copy.approved = Math.max(0, copy.approved - 1); copy.ready++;
        } else if (output.status === 'ready') {
          copy.ready = Math.max(0, copy.ready - 1); copy.approved++;
        }
        return copy;
      });
    } catch (err) {
      toast.error(`Approval toggle failed: ${err.message}`);
    }
  };

  const approveAllReady = async (groupOutputs) => {
    const readyOnes = groupOutputs.filter(o => o.status === 'ready');
    if (readyOnes.length === 0) return;
    await Promise.all(readyOnes.map(o => toggleApprove(o)));
  };

  const download = async (output) => {
    if (!output.image_url) return;
    try {
      const r = await fetch(output.image_url);
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeTitle = (output.source_topic_title || 'output').replace(/[^a-z0-9]+/gi, '-').slice(0, 40);
      a.download = `${safeTitle}-${output.platform}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(`Download failed: ${err.message}`);
    }
  };

  // Grouping —----------------------------------------------------------------
  const grouped = useMemo(() => {
    const m = new Map();
    for (const o of outputs) {
      const key = groupBy === 'platform' ? o.platform : `item-${o.item_index}`;
      if (!m.has(key)) {
        m.set(key, {
          key,
          title: groupBy === 'platform'
            ? (PLATFORM_LABEL[o.platform] || o.platform)
            : o.source_topic_title,
          subtitle: groupBy === 'platform' ? null : (o.source_type === 'paa' ? 'PAA question' : 'Trending'),
          outputs: [],
          topics: new Set(),
        });
      }
      const g = m.get(key);
      g.outputs.push(o);
      g.topics.add(o.source_topic_title);
    }
    return Array.from(m.values()).sort((a, b) => {
      if (groupBy === 'platform') return a.title.localeCompare(b.title);
      // topic mode — preserve original order by first output's item_index
      const ai = a.outputs[0]?.item_index ?? 0;
      const bi = b.outputs[0]?.item_index ?? 0;
      return ai - bi;
    });
  }, [outputs, groupBy]);

  // Detail nav ---------------------------------------------------------------
  const detailGroup = detail ? grouped.find(g => g.key === detail.groupKey) : null;
  const detailOutput = detailGroup?.outputs[detail?.index];

  const gotoPrev = () => setDetail(d => d ? ({ ...d, index: Math.max(0, d.index - 1) }) : d);
  const gotoNext = () => setDetail(d => {
    if (!d) return d;
    const g = grouped.find(x => x.key === d.groupKey);
    if (!g) return d;
    return { ...d, index: Math.min(g.outputs.length - 1, d.index + 1) };
  });

  useEffect(() => {
    if (!detail) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setDetail(null);
      if (e.key === 'ArrowLeft') gotoPrev();
      if (e.key === 'ArrowRight') gotoNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detail]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading && !run) {
    return <div className="min-h-screen bg-gray-50"><div className="max-w-6xl mx-auto p-6"><Loader2 className="w-5 h-5 animate-spin text-gray-500" /></div></div>;
  }

  if (error || !run) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-6xl mx-auto p-6">
          <Link to="/workspace" className="inline-flex items-center gap-1.5 text-xs text-gray-600 hover:text-gray-900 mb-3">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Workspace
          </Link>
          <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            {error || 'Run not found'}
          </div>
        </div>
      </div>
    );
  }

  const progress = run.progress || {};
  const total = progress.total ?? (run.items?.length ?? 0);
  const done = progress.done ?? 0;
  const isActive = run.status === 'queued' || run.status === 'running';

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-6xl mx-auto p-6">
        <div className="flex items-center justify-between mb-3">
          <Link to="/workspace" className="inline-flex items-center gap-1.5 text-xs text-gray-600 hover:text-gray-900">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Workspace
          </Link>
          <Link to={`/workspace/runs/${id}/approve`} className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded bg-gray-900 text-white hover:bg-gray-800">
            Approve variations →
          </Link>
        </div>

        {/* ── Run header ──────────────────────────────────────────── */}
        <div className="flex items-start justify-between gap-4 mb-4 flex-wrap">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold text-gray-900">Outputs</h1>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              {brand && (
                <span className="text-xs text-gray-700">
                  <span className="text-gray-500">Brand: </span>
                  <span className="font-medium">{brand.brand_name || brand.brand_username}</span>
                </span>
              )}
              <span className="text-gray-300">·</span>
              <span className="text-xs text-gray-700">
                <span className="text-gray-500">Language: </span>
                <span className="font-medium">{DESIGN_LANGUAGE_LABEL[run.design_language_id] || run.design_language_id}</span>
              </span>
              <span className="text-gray-300">·</span>
              <StatusPill status={run.status} />
              <span className="text-xs text-gray-500">{done} of {total} item{total === 1 ? '' : 's'}</span>
            </div>
            {run.error && (
              <div className="mt-2 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-900">
                {run.error}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            {/* Group-by toggle */}
            <div className="inline-flex rounded border border-gray-300 bg-white overflow-hidden text-[11px]">
              <button
                onClick={() => setGroupBy('topic')}
                className={`px-2.5 py-1 ${groupBy === 'topic' ? 'bg-gray-900 text-white' : 'text-gray-700 hover:bg-gray-50'}`}
              >By topic</button>
              <button
                onClick={() => setGroupBy('platform')}
                className={`px-2.5 py-1 border-l border-gray-300 ${groupBy === 'platform' ? 'bg-gray-900 text-white' : 'text-gray-700 hover:bg-gray-50'}`}
              >By platform</button>
            </div>
            <button onClick={load} className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded border border-gray-300 hover:bg-gray-50">
              <RefreshCw className="w-3 h-3" /> Refresh
            </button>
          </div>
        </div>

        {/* Progress + counts */}
        {total > 0 && (
          <div className="mb-2 h-1.5 w-full bg-gray-200 rounded overflow-hidden">
            <div
              className={`h-full transition-all ${run.status === 'failed' ? 'bg-red-500' : 'bg-[#7C3AED]'}`}
              style={{ width: `${Math.min(100, (done / total) * 100)}%` }}
            />
          </div>
        )}
        <div className="mb-6 flex gap-2 text-[11px] flex-wrap">
          <Badge tone="emerald" label={`${counts.approved} approved`} />
          <Badge tone="slate" label={`${counts.ready} ready`} />
          <Badge tone="amber" label={`${(counts.generating || 0) + (counts.pending || 0)} generating`} />
          <Badge tone="red" label={`${counts.failed} failed`} />
        </div>

        {grouped.length === 0 && (
          <div className="rounded-xl border-2 border-dashed border-gray-300 p-12 text-center text-sm text-gray-600">
            {isActive ? 'Waiting for the first output…' : 'No outputs produced.'}
          </div>
        )}

        {/* ── Groups ──────────────────────────────────────────────── */}
        <div className="space-y-5">
          {grouped.map((g) => {
            const readyCount = g.outputs.filter(o => o.status === 'ready').length;
            return (
              <section key={g.key} className="rounded-xl border border-gray-200 bg-white p-4">
                <header className="flex items-center gap-2 mb-3">
                  <h2 className="text-sm font-semibold text-gray-900 flex-1 truncate">{g.title}</h2>
                  <span className="text-[11px] text-gray-500 flex-shrink-0">
                    {groupBy === 'platform'
                      ? <>{g.outputs.length} output{g.outputs.length === 1 ? '' : 's'} · {g.topics.size} topic{g.topics.size === 1 ? '' : 's'}</>
                      : <>{g.subtitle} · {g.outputs.length} output{g.outputs.length === 1 ? '' : 's'}</>}
                  </span>
                  {readyCount > 0 && (
                    <button
                      onClick={() => approveAllReady(g.outputs)}
                      className="text-[11px] px-2 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                      Approve all ({readyCount})
                    </button>
                  )}
                </header>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {g.outputs.map((o, idx) => (
                    <FeedPreview
                      key={o.id}
                      output={o}
                      brand={brand}
                      onOpen={() => setDetail({ groupKey: g.key, index: idx })}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {/* ── Detail modal ──────────────────────────────────────────── */}
      {detail && detailOutput && detailGroup && (
        <DetailModal
          output={detailOutput}
          onClose={() => setDetail(null)}
          hasPrev={detail.index > 0}
          hasNext={detail.index < detailGroup.outputs.length - 1}
          onPrev={gotoPrev}
          onNext={gotoNext}
          position={detail.index + 1}
          total={detailGroup.outputs.length}
          onToggleApprove={() => toggleApprove(detailOutput)}
          onDownload={() => download(detailOutput)}
        />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function StatusPill({ status }) {
  const base = 'text-[11px] px-2 py-0.5 rounded uppercase tracking-wide font-medium';
  if (status === 'completed') return <span className={`${base} bg-emerald-100 text-emerald-800`}>completed</span>;
  if (status === 'failed') return <span className={`${base} bg-red-100 text-red-800`}>failed</span>;
  if (status === 'running') return <span className={`${base} bg-amber-100 text-amber-800`}>running</span>;
  return <span className={`${base} bg-gray-100 text-gray-700`}>{status}</span>;
}

function Badge({ tone, label }) {
  const tones = {
    emerald: 'bg-emerald-100 text-emerald-800',
    slate: 'bg-slate-100 text-slate-700',
    amber: 'bg-amber-100 text-amber-800',
    red: 'bg-red-100 text-red-800',
  };
  return <span className={`px-1.5 py-0.5 rounded ${tones[tone]}`}>{label}</span>;
}


function DetailModal({ output, onClose, hasPrev, hasNext, onPrev, onNext, position, total, onToggleApprove, onDownload }) {
  const [copied, setCopied] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const approved = output.status === 'approved';
  const failed = output.status === 'failed';
  const aspect = PLATFORM_ASPECT[output.platform] || '1 / 1';
  const platformLabel = PLATFORM_LABEL[output.platform] || output.platform;

  const copyText = async () => {
    const text = [output.title, '', output.copy].filter(Boolean).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      toast.error(`Copy failed: ${err.message}`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
      <div className="absolute inset-0" onClick={onClose} />

      {/* Prev / Next */}
      <button
        onClick={onPrev}
        disabled={!hasPrev}
        className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white flex items-center justify-center disabled:opacity-40"
        title="Previous (←)"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>
      <button
        onClick={onNext}
        disabled={!hasNext}
        className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white flex items-center justify-center disabled:opacity-40"
        title="Next (→)"
      >
        <ChevronRight className="w-5 h-5" />
      </button>

      <div className="relative bg-white rounded-xl w-full max-w-5xl max-h-[90vh] overflow-hidden shadow-2xl flex flex-col">
        {/* Header */}
        <header className="flex items-center justify-between px-5 py-3 border-b border-gray-200">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <span className="text-[11px] px-1.5 py-0.5 rounded bg-gray-900 text-white font-semibold uppercase">{output.format}</span>
            <span className="text-[11px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-900 font-medium">{platformLabel}</span>
            <span className="text-[11px] text-gray-500">{output.placement_id || '—'}</span>
            <span className="text-gray-300">·</span>
            <span className="text-xs text-gray-700 truncate">{output.source_topic_title}</span>
          </div>
          <span className="text-[11px] text-gray-500 flex-shrink-0">{position} of {total}</span>
          <button onClick={onClose} className="ml-2 p-1.5 rounded hover:bg-gray-100 text-gray-500 hover:text-gray-900">
            <XIcon className="w-4 h-4" />
          </button>
        </header>

        {/* Body — two-column: image left, content right */}
        <div className="flex-1 grid grid-cols-1 md:grid-cols-5 gap-0 overflow-hidden">
          {/* Image */}
          <div className="md:col-span-3 bg-gray-100 flex items-center justify-center p-4 overflow-auto">
            <div className="relative max-w-full max-h-full">
              {output.image_url ? (
                <img
                  src={output.image_url}
                  alt=""
                  className="max-w-full max-h-[70vh] object-contain rounded shadow-sm"
                  style={{ aspectRatio: aspect }}
                />
              ) : (
                <div className="p-16 text-sm text-gray-500">{output.status === 'generating' ? 'Rendering…' : 'No image'}</div>
              )}
              {output.image_url && (
                <a
                  href={output.image_url}
                  target="_blank"
                  rel="noreferrer"
                  className="absolute top-2 right-2 flex items-center gap-1 px-2 py-1 rounded bg-black/60 text-white text-[10px] hover:bg-black/80"
                >
                  <ExternalLink className="w-3 h-3" /> Full size
                </a>
              )}
            </div>
          </div>

          {/* Content */}
          <div className="md:col-span-2 p-5 overflow-y-auto flex flex-col gap-3 border-l border-gray-200">
            {output.title && (
              <div>
                <div className="text-[10px] uppercase tracking-wide text-gray-500 mb-1">Headline</div>
                <div className="text-sm font-semibold text-gray-900 leading-snug">{output.title}</div>
              </div>
            )}
            {output.copy && (
              <div>
                <div className="flex items-baseline justify-between mb-1">
                  <div className="text-[10px] uppercase tracking-wide text-gray-500">Body copy</div>
                  <div className="text-[10px] text-gray-400">{output.copy.length} chars</div>
                </div>
                <div className="text-xs text-gray-800 whitespace-pre-wrap leading-relaxed border border-gray-100 rounded bg-gray-50 p-3 max-h-[50vh] overflow-y-auto">
                  {output.copy}
                </div>
              </div>
            )}
            {output.hashtags?.length > 0 && (
              <div>
                <div className="text-[10px] uppercase tracking-wide text-gray-500 mb-1">Hashtags</div>
                <div className="flex flex-wrap gap-1">
                  {output.hashtags.map(h => (
                    <span key={h} className="text-[11px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">#{h}</span>
                  ))}
                </div>
              </div>
            )}
            {failed && output.error && (
              <div>
                <div className="text-[10px] uppercase tracking-wide text-red-500 mb-1">Error</div>
                <div className="text-xs text-red-800 bg-red-50 rounded p-2 whitespace-pre-wrap">{output.error}</div>
              </div>
            )}
          </div>
        </div>

        {/* LLM I/O — toggled, shows exactly what Claude saw and returned */}
        {showDebug && (
          <LLMDebugPanel output={output} onClose={() => setShowDebug(false)} />
        )}

        {/* Footer — actions */}
        <footer className="flex items-center justify-end gap-2 px-5 py-3 border-t border-gray-200 bg-gray-50">
          <button
            onClick={() => setShowDebug(s => !s)}
            className={
              'flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border ' +
              (showDebug
                ? 'bg-gray-900 text-white border-gray-900'
                : 'bg-white text-gray-800 border-gray-300 hover:bg-gray-50')
            }
            title="Show the Writer input, Writer output, and Composition plan for this output."
          >
            <Code2 className="w-3.5 h-3.5" />
            LLM I/O
          </button>
          <div className="flex-1" />
          <button
            onClick={copyText}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-white border border-gray-300 text-gray-800 hover:bg-gray-50"
          >
            {copied ? <CheckCheck className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy title + body'}
          </button>
          <button
            onClick={onDownload}
            disabled={!output.image_url}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-white border border-gray-300 text-gray-800 hover:bg-gray-50 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Download PNG
          </button>
          <button
            onClick={onToggleApprove}
            disabled={output.status !== 'ready' && output.status !== 'approved'}
            className={
              'flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold ' +
              (approved
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-gray-900 text-white hover:bg-black disabled:opacity-50')
            }
          >
            <Check className="w-3.5 h-3.5" />
            {approved ? 'Approved' : 'Approve'}
          </button>
        </footer>
      </div>
    </div>
  );
}

// ─── LLM I/O panel ──────────────────────────────────────────────────────────
// Surfaces exactly what Claude was given and what it returned so the user can
// audit whether the Writer used the grounding it was supposed to.
function LLMDebugPanel({ output, onClose }) {
  const w = output.writer_output || null;
  const p = output.plan || null;

  const copyJson = async (obj, label) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(obj, null, 2));
      toast.info(`${label} JSON copied`);
    } catch (err) { toast.error(err.message); }
  };

  const Section = ({ title, json, subtitle }) => (
    <div className="border-t border-gray-200">
      <div className="flex items-center justify-between px-4 py-2 bg-gray-50">
        <div>
          <div className="text-xs font-semibold text-gray-900">{title}</div>
          {subtitle && <div className="text-[10px] text-gray-500">{subtitle}</div>}
        </div>
        <button
          onClick={() => copyJson(json, title)}
          className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded border border-gray-300 hover:bg-white"
        >
          <Copy className="w-3 h-3" /> Copy JSON
        </button>
      </div>
      {json
        ? <pre className="text-[10px] font-mono text-gray-800 bg-white px-4 py-2 overflow-x-auto max-h-72 whitespace-pre-wrap">{JSON.stringify(json, null, 2)}</pre>
        : <div className="text-[10px] italic text-gray-500 px-4 py-2">Not captured (older run, or step before this output produced it).</div>}
    </div>
  );

  return (
    <div className="border-t border-gray-200 bg-gray-50">
      <div className="flex items-center justify-between px-4 py-2">
        <div className="text-[11px] font-semibold text-gray-900">LLM Input / Output · raw data</div>
        <button onClick={onClose} className="text-[11px] text-gray-500 hover:text-gray-900">hide</button>
      </div>
      <Section
        title="1. Topic input (what the Writer was told to write about)"
        subtitle="From the queue item — trending/PAA, grounded_in pointer, emotional driver."
        json={w?.topic_input}
      />
      <Section
        title="2. Writer output — shared across all platforms for this topic"
        subtitle="base_excerpt / base_content / post_style / image_prompt — one Writer call produced these."
        json={w && { base_excerpt: w.base_excerpt, base_content: w.base_content, post_style: w.post_style, emotional_driver: w.emotional_driver, image_prompt: w.image_prompt, _quality_gates: w._quality_gates, _audience_framing_used: w._audience_framing_used, _brand_mode: w._brand_mode }}
      />
      <Section
        title={`3. Writer output — variant for this platform (${output.platform})`}
        subtitle="Per-platform content + hashtags returned in the same Writer call."
        json={w?.platform_variant}
      />
      <Section
        title="4. Composition plan (how the image should be laid out)"
        subtitle="Claude Opus 4.7 art-director pass — strategy, typography, image treatment, layout."
        json={p}
      />
    </div>
  );
}
