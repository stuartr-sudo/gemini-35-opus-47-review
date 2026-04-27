/**
 * Workspace Approval Page — /workspace/runs/:id/approve
 *
 * The operator surface for the contentPack rewriter outputs. Loads
 * style_variations rows for the run (via the script_usage join), groups
 * them by slot → beat, and lets the operator KEEP / EDIT / DELETE per
 * row. Once every beat in a slot has ≥1 keep/edited row, the "Send to
 * Render" button enables — clicking it fires compose.js for that slot.
 *
 * Backend: api/workspace/variations.js
 *   GET    /api/workspace/runs/:runId/variations
 *   PATCH  /api/workspace/variations/:id      { action, edited_content? }
 *   DELETE /api/workspace/variations/:id
 *   POST   /api/workspace/runs/:runId/compose { slot_key, max_compositions? }
 */

import React, { useEffect, useState, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, Loader2, Check, X as XIcon, Edit2, Trash2, Send,
  AlertTriangle, ChevronDown, ChevronRight,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { toast } from 'sonner';

const STYLE_LABEL = {
  brutalist: 'Brutalist',
  quiet_editorial: 'Quiet Editorial',
  duotone_editorial: 'Duotone Editorial',
  magazine_cover_portrait: 'Magazine',
};

const FORMAT_LABEL = {
  post: 'Post', carousel: 'Carousel', story: 'Story', ad: 'Ad', google_rsa: 'Google RSA',
};

const PLATFORM_LABEL = {
  facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', meta: 'Meta', google: 'Google',
};

export default function WorkspaceApprovalPage() {
  const { id: runId } = useParams();
  const [run, setRun] = useState(null);
  const [variations, setVariations] = useState([]);
  const [slots, setSlots] = useState([]);
  const [scripts, setScripts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [expandedSlots, setExpandedSlots] = useState({});
  const [editing, setEditing] = useState(null);   // { variationId, draft (string) }
  const [composing, setComposing] = useState({}); // { [slot_key]: bool }

  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/workspace/runs/${runId}/variations`);
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setRun(data.run);
      setVariations(data.variations || []);
      setSlots(data.slots || []);
      setScripts(data.scripts || []);
      // Auto-expand the first slot.
      if ((data.slots || []).length && Object.keys(expandedSlots).length === 0) {
        setExpandedSlots({ [data.slots[0].slot_key]: true });
      }
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [runId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const toggleSlot = (sk) => setExpandedSlots((e) => ({ ...e, [sk]: !e[sk] }));

  const patchVariation = async (variationId, action, editedContent = null) => {
    try {
      const body = action === 'edit' ? { action, edited_content: editedContent } : { action };
      const res = await apiFetch(`/api/workspace/variations/${variationId}`, {
        method: 'PATCH', body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setVariations((vs) => vs.map((v) => v.id === variationId ? data.variation : v));
      // Refresh slot summaries.
      load();
      toast.success(action === 'keep' ? 'Approved' : 'Edited');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const deleteVariation = async (variationId) => {
    if (!confirm('Delete this variation? Hard delete — no undo.')) return;
    try {
      const res = await apiFetch(`/api/workspace/variations/${variationId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setVariations((vs) => vs.filter((v) => v.id !== variationId));
      load();
      toast.success('Deleted');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const submitEdit = async () => {
    if (!editing) return;
    let parsed;
    try {
      parsed = JSON.parse(editing.draft);
    } catch (err) {
      toast.error(`JSON parse error: ${err.message}`);
      return;
    }
    await patchVariation(editing.variationId, 'edit', parsed);
    setEditing(null);
  };

  const composeSlot = async (slot_key) => {
    setComposing((c) => ({ ...c, [slot_key]: true }));
    try {
      const res = await apiFetch(`/api/workspace/runs/${runId}/compose`, {
        method: 'POST', body: JSON.stringify({ slot_key, max_compositions: 16 }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      toast.success(`${slot_key}: ${data.written_count} composition(s) sent to render` + (data.skipped_count_due_to_cap ? ` (${data.skipped_count_due_to_cap} skipped — cap reached)` : ''));
    } catch (err) {
      toast.error(`compose failed: ${err.message}`);
    } finally {
      setComposing((c) => ({ ...c, [slot_key]: false }));
    }
  };

  const slotReady = (slot) => slot.beats.length > 0 && slot.beats.every((b) => b.approved >= 1);

  if (loading) {
    return <div className="min-h-screen bg-gray-50"><div className="max-w-6xl mx-auto p-6"><Loader2 className="w-5 h-5 animate-spin text-gray-500" /></div></div>;
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-6xl mx-auto p-6">
          <Link to="/workspace" className="inline-flex items-center gap-1.5 text-xs text-gray-600 hover:text-gray-900 mb-3">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Workspace
          </Link>
          <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            <AlertTriangle className="w-4 h-4 inline mr-1" />{error}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-6xl mx-auto p-6">
        <Link to={`/workspace/runs/${runId}`} className="inline-flex items-center gap-1.5 text-xs text-gray-600 hover:text-gray-900 mb-3">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Run
        </Link>

        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Approve variations</h1>
          <p className="text-sm text-gray-600 mt-1">
            Run {runId.slice(0, 8)}… · {scripts.length} script{scripts.length !== 1 ? 's' : ''} · {variations.length} variation{variations.length !== 1 ? 's' : ''} · {slots.length} slot{slots.length !== 1 ? 's' : ''}
          </p>
        </div>

        {slots.length === 0 && (
          <div className="rounded border border-gray-200 bg-white p-6 text-center text-sm text-gray-500">
            No variations for this run yet. The contentPack pipeline may still be running, or this run produced no slots.
          </div>
        )}

        {slots.map((slot) => {
          const slotVariations = variations.filter((v) => v.slot_key === slot.slot_key);
          const isExpanded = !!expandedSlots[slot.slot_key];
          const ready = slotReady(slot);
          return (
            <div key={slot.slot_key} className="mb-4 rounded border border-gray-200 bg-white">
              <div className="flex items-center justify-between p-4 cursor-pointer hover:bg-gray-50" onClick={() => toggleSlot(slot.slot_key)}>
                <div className="flex items-center gap-3">
                  {isExpanded ? <ChevronDown className="w-4 h-4 text-gray-500" /> : <ChevronRight className="w-4 h-4 text-gray-500" />}
                  <div>
                    <div className="font-semibold text-sm text-gray-900">
                      {STYLE_LABEL[slot.style_language] || slot.style_language} · {FORMAT_LABEL[slot.format] || slot.format} · {PLATFORM_LABEL[slot.platform] || slot.platform}
                    </div>
                    <div className="text-xs text-gray-500 font-mono mt-0.5">{slot.slot_key}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2">
                    {slot.beats.map((b) => (
                      <span key={b.beat_key} className={`text-xs px-2 py-0.5 rounded font-mono ${b.approved >= 1 ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'}`}>
                        {b.beat_key} {b.approved}/{b.total}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={!ready || !!composing[slot.slot_key]}
                    onClick={(e) => { e.stopPropagation(); composeSlot(slot.slot_key); }}
                    className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded ${ready ? 'bg-blue-600 text-white hover:bg-blue-700' : 'bg-gray-100 text-gray-400 cursor-not-allowed'}`}
                  >
                    {composing[slot.slot_key] ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Send to Render
                  </button>
                </div>
              </div>

              {isExpanded && (
                <div className="border-t border-gray-200 p-4 space-y-4">
                  {[...new Set(slotVariations.map((v) => v.beat_key))].map((beatKey) => {
                    const beatRows = slotVariations.filter((v) => v.beat_key === beatKey);
                    return (
                      <div key={beatKey}>
                        <div className="text-xs font-mono text-gray-500 uppercase tracking-wide mb-2">{beatKey} ({beatRows.length})</div>
                        <div className="space-y-2">
                          {beatRows.map((v) => <VariationRow key={v.id} v={v} onKeep={() => patchVariation(v.id, 'keep')} onEdit={() => setEditing({ variationId: v.id, draft: JSON.stringify(v.edited_content || v.content, null, 2) })} onDelete={() => deleteVariation(v.id)} />)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-6" onClick={() => setEditing(null)}>
          <div className="bg-white rounded shadow-lg max-w-3xl w-full max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-gray-200">
              <div className="font-semibold text-sm text-gray-900">Edit variation content (JSON)</div>
              <button type="button" onClick={() => setEditing(null)} className="text-gray-500 hover:text-gray-900"><XIcon className="w-4 h-4" /></button>
            </div>
            <textarea
              value={editing.draft}
              onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
              className="flex-1 m-4 p-3 font-mono text-xs border border-gray-300 rounded resize-none"
              spellCheck={false}
            />
            <div className="flex justify-end gap-2 p-4 border-t border-gray-200">
              <button type="button" onClick={() => setEditing(null)} className="text-xs px-3 py-1.5 rounded text-gray-600 hover:bg-gray-100">Cancel</button>
              <button type="button" onClick={submitEdit} className="text-xs font-medium px-3 py-1.5 rounded bg-blue-600 text-white hover:bg-blue-700">Save edit</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function VariationRow({ v, onKeep, onEdit, onDelete }) {
  const status = v.status;
  const content = v.edited_content || v.content;
  const headline = content?.headline || content?.text || content?.caption_text || '';
  const body = content?.body || '';
  const factRefs = Array.isArray(content?._fact_refs) ? content._fact_refs : [];
  const gateViolations = Array.isArray(content?._gate_violations) ? content._gate_violations : [];

  const statusBadge =
    status === 'keep'    ? <span className="text-xs px-2 py-0.5 rounded bg-green-100 text-green-800 font-medium">KEEP</span> :
    status === 'edited'  ? <span className="text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">EDITED</span> :
                           <span className="text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-600 font-medium">PENDING</span>;

  return (
    <div className="border border-gray-200 rounded p-3 hover:border-gray-300">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-mono text-gray-500">#{v.variation_index}</span>
            {statusBadge}
            {factRefs.length > 0 && <span className="text-xs text-gray-500 font-mono">_fact_refs: [{factRefs.join(', ')}]</span>}
            {gateViolations.length > 0 && <span className="text-xs px-1.5 py-0.5 rounded bg-red-100 text-red-800 font-mono">⚠ {gateViolations.length} gate violation{gateViolations.length !== 1 ? 's' : ''}</span>}
          </div>
          {headline && <div className="text-sm font-medium text-gray-900">{headline}</div>}
          {body && <div className="text-sm text-gray-600 mt-1 whitespace-pre-wrap">{body}</div>}
          {content?.image?.prompt && <div className="text-xs text-gray-500 italic mt-1">image: "{content.image.prompt.slice(0, 120)}{content.image.prompt.length > 120 ? '…' : ''}"</div>}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button type="button" onClick={onKeep} disabled={status === 'keep'} title="Keep" className={`p-1.5 rounded ${status === 'keep' ? 'bg-green-100 text-green-700' : 'text-gray-500 hover:bg-green-50 hover:text-green-700'}`}><Check className="w-4 h-4" /></button>
          <button type="button" onClick={onEdit} title="Edit" className="p-1.5 rounded text-gray-500 hover:bg-amber-50 hover:text-amber-700"><Edit2 className="w-4 h-4" /></button>
          <button type="button" onClick={onDelete} title="Delete" className="p-1.5 rounded text-gray-500 hover:bg-red-50 hover:text-red-700"><Trash2 className="w-4 h-4" /></button>
        </div>
      </div>
    </div>
  );
}
