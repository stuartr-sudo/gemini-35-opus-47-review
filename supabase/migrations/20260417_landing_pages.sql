-- Landing Pages table
create table if not exists landing_pages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled Landing Page',
  brand_kit_id uuid references brand_kit(id) on delete set null,

  -- Page configuration
  page_type text not null default 'landing' check (page_type in ('landing', 'sales', 'coming_soon', 'portfolio')),
  target_audience text,
  page_goal text,  -- "collect emails", "sell product", "book demo", etc.
  source_url text,  -- URL scraped for inspiration/content

  -- Generated content (structured sections as JSONB)
  sections jsonb default '[]'::jsonb,
  -- sections schema: [{ id, type, heading, subheading, body, items[], image_url, image_prompt, cta_text, cta_url, order }]

  -- Visual configuration
  visual_style text,  -- style preset key
  color_scheme jsonb,  -- { primary, secondary, accent, background, text }
  font_family text default 'Inter',

  -- Generated outputs
  html_output text,  -- assembled HTML
  preview_url text,  -- preview image URL

  -- SEO
  meta_title text,
  meta_description text,
  og_image_url text,

  -- Status
  status text not null default 'draft' check (status in ('draft', 'generating', 'ready', 'published')),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- RLS
alter table landing_pages enable row level security;
create policy "Users can manage own landing pages" on landing_pages
  for all using (auth.uid() = user_id);

-- Updated_at trigger
create or replace function update_landing_pages_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger landing_pages_updated_at
  before update on landing_pages
  for each row execute function update_landing_pages_updated_at();
