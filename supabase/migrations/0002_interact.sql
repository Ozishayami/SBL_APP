-- Q&A and live quizzes (see lib/interact). Not applied yet: the app uses an
-- in-memory store until Supabase is connected.

create table if not exists public.qa_settings (
  session_id text primary key,
  moderated  boolean not null default true,
  open       boolean not null default true
);

create table if not exists public.qa_questions (
  id          text primary key,
  session_id  text not null,
  text        text not null check (char_length(text) between 3 and 280),
  name        text check (char_length(name) <= 40),
  device_id   text not null,
  status      text not null check (status in ('pending','approved','answered','hidden')),
  pinned      boolean not null default false,
  created_at  timestamptz not null default now(),
  answered_at timestamptz
);
create index if not exists qa_questions_session on public.qa_questions (session_id);

create table if not exists public.qa_votes (
  question_id text references public.qa_questions (id) on delete cascade,
  device_id   text not null,
  primary key (question_id, device_id)
);

create table if not exists public.quiz_games (
  quiz_id    text primary key,
  phase      text not null,
  idx        int  not null default -1,
  started_at timestamptz,
  ends_at    timestamptz
);

create table if not exists public.quiz_players (
  quiz_id   text not null,
  device_id text not null,
  nickname  text not null check (char_length(nickname) between 2 and 20),
  joined_at timestamptz not null default now(),
  score     int not null default 0,
  streak    int not null default 0,
  primary key (quiz_id, device_id)
);

create table if not exists public.quiz_answers (
  quiz_id   text not null,
  device_id text not null,
  idx       int  not null,
  option    int  not null,
  points    int  not null,
  correct   boolean not null,
  at        timestamptz not null default now(),
  primary key (quiz_id, device_id, idx)
);

-- All access goes through the app's server (service role); no public policies.
alter table public.qa_settings  enable row level security;
alter table public.qa_questions enable row level security;
alter table public.qa_votes     enable row level security;
alter table public.quiz_games   enable row level security;
alter table public.quiz_players enable row level security;
alter table public.quiz_answers enable row level security;
