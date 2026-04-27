-- Comparison Engine tables
-- Supports three workflows: autopsy, what_if, how_to

create table if not exists comparisons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null,
  brand_kit_id uuid,
  show_type text not null check (show_type in ('autopsy', 'what_if', 'how_to')),

  source_json jsonb,

  left_url text,
  left_label text,
  left_sublabel text,
  right_url text,
  right_label text,
  right_sublabel text,
  composed_url text,

  analysis_json jsonb,
  rewrite_script jsonb,

  carousel_id uuid,
  linkedin_post_id uuid,
  youtube_video_id text,

  status text not null default 'draft' check (status in ('draft','analyzing','rewriting','composing','ready','published','failed')),
  error_message text,
  created_at timestamptz default now(),
  published_at timestamptz
);

alter table comparisons enable row level security;

create policy "Users can manage own comparisons"
  on comparisons for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index idx_comparisons_user_status on comparisons(user_id, status);
create index idx_comparisons_show_type on comparisons(user_id, show_type);

create table if not exists research_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null,
  question text not null,
  question_type text not null check (question_type in ('how_to','tool_vs_tool','basic_vs_enhanced')),
  status text not null default 'pending' check (status in ('pending','in_progress','published')),
  comparison_id uuid references comparisons(id),
  created_at timestamptz default now()
);

alter table research_questions enable row level security;

create policy "Users can manage own questions"
  on research_questions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
