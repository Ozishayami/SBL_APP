-- Organiser speaker labels per session (see lib/transcript/labels.ts).
create table if not exists public.speaker_labels (
  session_id text primary key,
  labels     jsonb       not null default '{"speakers":{},"segments":{}}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.speaker_labels enable row level security;

-- Anyone may read labels (they only contain presenter names shown in the app).
create policy "speaker labels are readable"
  on public.speaker_labels for select using (true);

-- No insert/update policy: only the server (service role key) can write.
