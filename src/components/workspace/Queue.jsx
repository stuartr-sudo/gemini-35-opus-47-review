/**
 * Queue — the ordered list of items the user wants to run.
 *
 * Step 5 scope: UI only. Generate is stubbed until step 6 (sequential runner)
 * wires the actual production pipeline.
 */

import React from 'react';
import { X as XIcon, Sparkles, HelpCircle, Play, Loader2 } from 'lucide-react';

export default function Queue({ items, onRemove, onGenerate, generating = false }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <div className="text-sm font-semibold text-gray-900">Queue <span className="ml-1 text-[11px] text-gray-500">({items.length})</span></div>
          <div className="text-[11px] text-gray-500 mt-0.5">Runs sequentially, one at a time, to avoid rate limits.</div>
        </div>
        <button
          type="button"
          onClick={onGenerate}
          disabled={items.length === 0 || generating}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#7C3AED] text-white text-xs font-semibold hover:bg-[#6D28D9] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {generating
            ? <Loader2 className="w-3 h-3 animate-spin" />
            : <Play className="w-3 h-3 fill-white" />}
          {generating ? 'Starting…' : 'Generate'}
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-gray-200 p-6 text-center text-xs text-gray-500">
          Pick items from Discovery above to queue them up.
        </div>
      ) : (
        <ol className="space-y-1.5">
          {items.map((item, i) => (
            <li
              key={item.id}
              className="flex items-start gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2"
            >
              <span className="flex items-center justify-center w-5 h-5 rounded-full bg-gray-900 text-white text-[10px] font-bold flex-shrink-0 mt-0.5">
                {i + 1}
              </span>
              <span className="flex-shrink-0 mt-1">
                {item.source === 'paa'
                  ? <HelpCircle className="w-3 h-3 text-gray-500" />
                  : <Sparkles className="w-3 h-3 text-gray-500" />}
              </span>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-medium text-gray-900 leading-snug">{item.title}</div>
                {item.hook && (
                  <div className="text-[11px] text-gray-600 mt-0.5 line-clamp-1">{item.hook}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                className="text-gray-400 hover:text-red-600 p-0.5 flex-shrink-0"
                title="Remove from queue"
              >
                <XIcon className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
