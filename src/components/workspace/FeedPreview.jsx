/**
 * FeedPreview — each output rendered as it would appear in the real
 * platform's feed. Click to open the detail modal.
 *
 * Styling is a crude-but-recognisable approximation of each feed:
 *   - Correct platform chrome (avatar header, action row)
 *   - Correct aspect ratio for the image
 *   - Copy placed where that platform places it
 *   - Action icons are decorative (render-only, no interaction)
 *
 * Brand branding: uses brand.logo_url if present, else falls back to a
 * coloured circle with the brand initial (brand.colors[0] as fill).
 */

import React from 'react';
import {
  Loader2, AlertTriangle, Check, MoreHorizontal, Globe, Heart,
  MessageCircle, Send, Bookmark, ThumbsUp, Repeat2, Share2,
  ChartBar, Play,
} from 'lucide-react';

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

function brandColour(brand) {
  const c = (brand?.colors || []).find(x => x && (typeof x === 'string' || x.hex || x.value));
  if (!c) return '#4B5563';
  return typeof c === 'string' ? c : (c.hex || c.value);
}

function brandInitial(brand) {
  const name = brand?.brand_name || brand?.brand_username || 'B';
  return name.trim()[0]?.toUpperCase() || 'B';
}

function Avatar({ brand, size = 32 }) {
  const src = brand?.logo_url || null;
  const bg = brandColour(brand);
  return (
    <div
      className="flex items-center justify-center rounded-full overflow-hidden flex-shrink-0 text-white font-semibold"
      style={{ width: size, height: size, background: bg, fontSize: Math.max(10, size * 0.4) }}
    >
      {src
        ? <img src={src} alt="" className="w-full h-full object-cover" />
        : brandInitial(brand)}
    </div>
  );
}

// Image container that renders the output image, a placeholder while generating,
// or an error icon if the output failed. Always at correct aspect.
function FeedImage({ output, className = '' }) {
  const aspect = PLATFORM_ASPECT[output.platform] || '1 / 1';
  const generating = output.status === 'generating' || output.status === 'pending';
  const failed = output.status === 'failed';
  return (
    <div
      className={`bg-gray-100 flex items-center justify-center relative ${className}`}
      style={{ aspectRatio: aspect }}
    >
      {output.image_url
        ? <img src={output.image_url} alt="" className="w-full h-full object-contain" />
        : generating
          ? <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
          : failed
            ? <AlertTriangle className="w-5 h-5 text-red-400" />
            : <div className="text-[10px] text-gray-400">No image</div>}
    </div>
  );
}

function ApprovedBadge() {
  return (
    <div className="absolute top-2 right-2 z-10 w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow">
      <Check className="w-3 h-3" />
    </div>
  );
}

// ── Per-platform feed cards ─────────────────────────────────────────────────

function LinkedInFeed({ output, brand }) {
  const body = output.copy || '';
  const preview = body.length > 140 ? body.slice(0, 140) + '…' : body;
  return (
    <article className="bg-white border border-gray-200 rounded-lg overflow-hidden text-left">
      {/* Header */}
      <header className="flex items-start gap-2 px-3 pt-3">
        <Avatar brand={brand} size={40} />
        <div className="flex-1 min-w-0">
          <div className="text-[12px] font-semibold text-gray-900 leading-tight truncate">
            {brand?.brand_name || brand?.brand_username || 'Brand'}
          </div>
          <div className="text-[10px] text-gray-500 truncate">12,431 followers</div>
          <div className="flex items-center gap-1 text-[10px] text-gray-500">
            1d <span>·</span> <Globe className="w-2.5 h-2.5" />
          </div>
        </div>
        <MoreHorizontal className="w-4 h-4 text-gray-400 flex-shrink-0" />
      </header>

      {/* Copy (above image in LinkedIn) */}
      {preview && (
        <div className="px-3 pt-2 pb-2">
          <p className="text-[11px] text-gray-900 leading-snug whitespace-pre-wrap line-clamp-3">{preview}</p>
          {body.length > 140 && <div className="text-[11px] text-gray-500 mt-0.5">…see more</div>}
        </div>
      )}

      <FeedImage output={output} />

      {/* Reactions + actions */}
      <div className="px-3 py-2 border-t border-gray-100">
        <div className="flex items-center justify-between text-[10px] text-gray-500">
          <span className="flex items-center gap-0.5">
            <span className="w-3 h-3 rounded-full bg-blue-600 text-white flex items-center justify-center text-[7px]">👍</span>
            <span className="w-3 h-3 rounded-full bg-red-500 text-white flex items-center justify-center text-[7px]">❤</span>
            87
          </span>
          <span>12 comments · 4 reposts</span>
        </div>
        <div className="mt-1.5 grid grid-cols-4 gap-1 text-[10px] text-gray-600">
          <FeedAction icon={<ThumbsUp className="w-3 h-3" />} label="Like" />
          <FeedAction icon={<MessageCircle className="w-3 h-3" />} label="Comment" />
          <FeedAction icon={<Repeat2 className="w-3 h-3" />} label="Repost" />
          <FeedAction icon={<Send className="w-3 h-3" />} label="Send" />
        </div>
      </div>
    </article>
  );
}

function InstagramFeed({ output, brand }) {
  return (
    <article className="bg-white border border-gray-200 rounded-lg overflow-hidden text-left">
      {/* Header */}
      <header className="flex items-center gap-2 px-3 py-2">
        <div className="p-[2px] rounded-full" style={{ background: 'linear-gradient(45deg,#F58529,#DD2A7B,#8134AF)' }}>
          <div className="p-[1.5px] bg-white rounded-full">
            <Avatar brand={brand} size={26} />
          </div>
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-semibold text-gray-900 truncate">
            {(brand?.brand_username || brand?.brand_name || 'brand').toString().toLowerCase().replace(/\s+/g, '')}
          </div>
        </div>
        <MoreHorizontal className="w-4 h-4 text-gray-600 flex-shrink-0" />
      </header>

      <FeedImage output={output} />

      {/* Actions */}
      <div className="px-3 py-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Heart className="w-4 h-4 text-gray-900" />
            <MessageCircle className="w-4 h-4 text-gray-900" />
            <Send className="w-4 h-4 text-gray-900" />
          </div>
          <Bookmark className="w-4 h-4 text-gray-900" />
        </div>
        <div className="text-[10px] font-semibold text-gray-900 mt-1.5">1,284 likes</div>
        {output.copy && (
          <div className="text-[10px] text-gray-900 mt-0.5 leading-snug line-clamp-2">
            <span className="font-semibold mr-1">{(brand?.brand_username || brand?.brand_name || 'brand').toString().toLowerCase().replace(/\s+/g, '')}</span>
            {output.copy.slice(0, 120)}
            {output.copy.length > 120 && <span className="text-gray-500"> …more</span>}
          </div>
        )}
      </div>
    </article>
  );
}

function FacebookFeed({ output, brand }) {
  const body = output.copy || '';
  const preview = body.length > 160 ? body.slice(0, 160) + '…' : body;
  return (
    <article className="bg-white border border-gray-200 rounded-lg overflow-hidden text-left">
      <header className="flex items-start gap-2 px-3 pt-3">
        <Avatar brand={brand} size={36} />
        <div className="flex-1 min-w-0">
          <div className="text-[12px] font-semibold text-gray-900 leading-tight truncate">
            {brand?.brand_name || brand?.brand_username || 'Brand'}
          </div>
          <div className="flex items-center gap-1 text-[10px] text-gray-500">
            1h <span>·</span> <Globe className="w-2.5 h-2.5" />
          </div>
        </div>
        <MoreHorizontal className="w-4 h-4 text-gray-400 flex-shrink-0" />
      </header>
      {preview && (
        <div className="px-3 pt-2 pb-2">
          <p className="text-[11px] text-gray-900 leading-snug whitespace-pre-wrap line-clamp-3">{preview}</p>
        </div>
      )}
      <FeedImage output={output} />
      <div className="px-3 py-2 border-t border-gray-100">
        <div className="flex items-center justify-between text-[10px] text-gray-500 mb-1.5">
          <span className="flex items-center gap-0.5">
            <span className="w-3 h-3 rounded-full bg-blue-600 text-white flex items-center justify-center text-[7px]">👍</span>
            <span className="w-3 h-3 rounded-full bg-red-500 text-white flex items-center justify-center text-[7px]">❤</span>
            254
          </span>
          <span>38 comments · 12 shares</span>
        </div>
        <div className="grid grid-cols-3 gap-1 text-[10px] text-gray-600">
          <FeedAction icon={<ThumbsUp className="w-3 h-3" />} label="Like" />
          <FeedAction icon={<MessageCircle className="w-3 h-3" />} label="Comment" />
          <FeedAction icon={<Share2 className="w-3 h-3" />} label="Share" />
        </div>
      </div>
    </article>
  );
}

function ThreadsFeed({ output, brand }) {
  return (
    <article className="bg-white border border-gray-200 rounded-xl overflow-hidden text-left p-3">
      <header className="flex items-start gap-2 mb-1.5">
        <Avatar brand={brand} size={32} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[12px] font-semibold text-gray-900 truncate">
              {(brand?.brand_username || brand?.brand_name || 'brand').toString().toLowerCase().replace(/\s+/g, '')}
            </span>
            <span className="text-[10px] text-gray-500">2h</span>
          </div>
        </div>
        <MoreHorizontal className="w-4 h-4 text-gray-500 flex-shrink-0" />
      </header>
      {output.copy && (
        <p className="text-[12px] text-gray-900 leading-snug whitespace-pre-wrap mb-2 line-clamp-4">
          {output.copy.slice(0, 200)}
        </p>
      )}
      <div className="rounded-lg overflow-hidden border border-gray-100">
        <FeedImage output={output} />
      </div>
      <div className="flex items-center gap-3 mt-2 text-gray-600">
        <Heart className="w-3.5 h-3.5" />
        <MessageCircle className="w-3.5 h-3.5" />
        <Repeat2 className="w-3.5 h-3.5" />
        <Send className="w-3.5 h-3.5" />
      </div>
      <div className="text-[10px] text-gray-500 mt-1">42 replies · 318 likes</div>
    </article>
  );
}

function XFeed({ output, brand }) {
  const handle = (brand?.brand_username || brand?.brand_name || 'brand').toString().toLowerCase().replace(/\s+/g, '');
  const body = output.copy || '';
  return (
    <article className="bg-white border border-gray-200 rounded-xl overflow-hidden text-left p-3">
      <header className="flex items-start gap-2">
        <Avatar brand={brand} size={36} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 text-[11px] truncate">
            <span className="font-bold text-gray-900 truncate">{brand?.brand_name || handle}</span>
            <span className="text-gray-500 truncate">@{handle}</span>
            <span className="text-gray-500">·</span>
            <span className="text-gray-500">3h</span>
          </div>
        </div>
        <MoreHorizontal className="w-4 h-4 text-gray-500 flex-shrink-0" />
      </header>
      {body && (
        <p className="text-[12px] text-gray-900 leading-snug whitespace-pre-wrap my-2 line-clamp-3">
          {body.slice(0, 260)}
        </p>
      )}
      <div className="rounded-lg overflow-hidden border border-gray-100">
        <FeedImage output={output} />
      </div>
      <div className="flex items-center justify-between mt-2 text-gray-500 text-[10px]">
        <span className="flex items-center gap-0.5"><MessageCircle className="w-3 h-3" /> 24</span>
        <span className="flex items-center gap-0.5"><Repeat2 className="w-3 h-3" /> 87</span>
        <span className="flex items-center gap-0.5"><Heart className="w-3 h-3" /> 412</span>
        <span className="flex items-center gap-0.5"><ChartBar className="w-3 h-3" /> 12k</span>
        <Send className="w-3 h-3" />
      </div>
    </article>
  );
}

function PinterestFeed({ output, brand }) {
  return (
    <article className="bg-white border border-gray-200 rounded-2xl overflow-hidden text-left">
      <div className="relative">
        <FeedImage output={output} />
        <button className="absolute top-2 right-2 rounded-full bg-red-600 text-white px-3 py-1 text-[10px] font-semibold">Save</button>
      </div>
      <div className="p-2.5">
        {output.title && (
          <div className="text-[11px] font-semibold text-gray-900 line-clamp-2">{output.title}</div>
        )}
        <div className="flex items-center gap-1.5 mt-1.5">
          <Avatar brand={brand} size={18} />
          <div className="text-[10px] text-gray-700 truncate">
            {brand?.brand_name || brand?.brand_username || 'Brand'}
          </div>
        </div>
      </div>
    </article>
  );
}

function OGLinkCard({ output, brand }) {
  const domain = brand?.brand_username ? `${brand.brand_username}.com` : 'your-domain.com';
  return (
    <article className="bg-white border border-gray-200 rounded-lg overflow-hidden text-left">
      <FeedImage output={output} />
      <div className="px-3 py-2 bg-gray-50 border-t border-gray-200">
        <div className="text-[10px] uppercase text-gray-500 tracking-wide">{domain}</div>
        {output.title && (
          <div className="text-[12px] font-semibold text-gray-900 line-clamp-2 leading-snug">{output.title}</div>
        )}
        {output.copy && (
          <div className="text-[10px] text-gray-600 line-clamp-2 mt-0.5">{output.copy.slice(0, 100)}</div>
        )}
      </div>
    </article>
  );
}

function FallbackFeed({ output, brand }) {
  return (
    <article className="bg-white border border-gray-200 rounded-lg overflow-hidden text-left">
      <header className="flex items-center gap-2 px-3 py-2">
        <Avatar brand={brand} size={28} />
        <div className="text-[11px] font-semibold text-gray-900 truncate">{brand?.brand_name || 'Brand'}</div>
      </header>
      <FeedImage output={output} />
      {output.copy && (
        <div className="px-3 py-2 text-[11px] text-gray-900 line-clamp-3">{output.copy.slice(0, 160)}</div>
      )}
    </article>
  );
}

function FeedAction({ icon, label }) {
  return (
    <div className="flex items-center justify-center gap-1 py-1 rounded hover:bg-gray-50">
      {icon}
      <span>{label}</span>
    </div>
  );
}

// Failed output — keep the feed shell but surface the error inline so the user
// knows why nothing rendered.
function FailedFeed({ output, brand }) {
  return (
    <article className="bg-white border border-red-200 rounded-lg overflow-hidden text-left">
      <header className="flex items-center gap-2 px-3 py-2 border-b border-gray-100">
        <Avatar brand={brand} size={26} />
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-semibold text-gray-900 truncate">{brand?.brand_name || 'Brand'}</div>
          <div className="text-[10px] text-red-600 flex items-center gap-1"><AlertTriangle className="w-2.5 h-2.5" /> failed</div>
        </div>
      </header>
      <div className="px-3 py-3 text-[11px] text-red-800 bg-red-50 whitespace-pre-wrap leading-snug">
        {output.error || 'Unknown error'}
      </div>
    </article>
  );
}

// Dispatcher ────────────────────────────────────────────────────────────────

const FEED_MAP = {
  linkedin: LinkedInFeed,
  instagram: InstagramFeed,
  facebook: FacebookFeed,
  threads: ThreadsFeed,
  x: XFeed,
  pinterest: PinterestFeed,
  og_card: OGLinkCard,
};

export default function FeedPreview({ output, brand, onOpen }) {
  const approved = output.status === 'approved';
  const failed = output.status === 'failed' && !output.image_url;
  const FeedComponent = failed ? FailedFeed : (FEED_MAP[output.platform] || FallbackFeed);

  return (
    <button
      type="button"
      onClick={onOpen}
      className={
        'relative w-full text-left transition ' +
        (approved ? 'ring-2 ring-emerald-400 rounded-lg'
          : 'hover:ring-2 hover:ring-[#7C3AED]/30 rounded-lg')
      }
    >
      {approved && <ApprovedBadge />}
      <FeedComponent output={output} brand={brand} />
      {/* Platform + format chip overlay at bottom-left for scanability in the grid */}
      <div className="absolute bottom-2 left-2 flex items-center gap-1 text-[9px] font-semibold pointer-events-none">
        <span className="px-1.5 py-0.5 rounded bg-black/70 text-white uppercase">{output.format}</span>
      </div>
    </button>
  );
}
