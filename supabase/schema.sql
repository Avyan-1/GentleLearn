-- GentleLearn Supabase schema
-- Paste this into Supabase → SQL Editor → New query, then press Run.

create table if not exists public.learners (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.progress (
  learner_id uuid not null references public.learners (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_slug text not null,
  completed_at timestamptz not null default now(),
  primary key (learner_id, lesson_slug)
);

create table if not exists public.questions (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  learner_name text not null,
  text text not null,
  answer text,
  created_at timestamptz not null default now()
);

-- Existing databases: add the AI answer and original language columns if missing.
alter table public.questions add column if not exists answer text;
alter table public.questions add column if not exists language text;

-- Translations of saved questions and AI answers, one row per question and
-- language. They are private to the same family account as the question.
create table if not exists public.question_translations (
  question_id uuid not null references public.questions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  language text not null,
  question_text text not null,
  answer_text text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (question_id, language)
);

create index if not exists learners_user_id_idx on public.learners (user_id);
create index if not exists progress_user_id_idx on public.progress (user_id);
create index if not exists progress_learner_id_idx on public.progress (learner_id);
create index if not exists questions_user_id_idx on public.questions (user_id);
create index if not exists question_translations_user_id_idx
  on public.question_translations (user_id);

-- Signed-in users reach these tables through the API. Row-level security below
-- decides which rows they can touch; these grants only open the tables.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.learners to authenticated;
grant select, insert, update, delete on public.progress to authenticated;
grant select, insert, update, delete on public.questions to authenticated;
grant select, insert, update, delete on public.question_translations to authenticated;
revoke all on public.learners from anon;
revoke all on public.progress from anon;
revoke all on public.questions from anon;
revoke all on public.question_translations from anon;

alter table public.learners enable row level security;
alter table public.progress enable row level security;
alter table public.questions enable row level security;
alter table public.question_translations enable row level security;

drop policy if exists "learners are private to their account" on public.learners;
create policy "learners are private to their account"
  on public.learners
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "progress is private to its account" on public.progress;
create policy "progress is private to its account"
  on public.progress
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "questions are private to their account" on public.questions;
create policy "questions are private to their account"
  on public.questions
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "question translations are private to their account" on public.question_translations;
create policy "question translations are private to their account"
  on public.question_translations
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.questions q
      where q.id = question_translations.question_id
        and q.user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- One profile row per account.
-- Created automatically the moment Supabase Auth creates a user, so a brand new
-- sign-up always leaves a row behind — even before any learner is added.
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_phone_idx on public.profiles (phone);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
revoke all on public.profiles from anon;

alter table public.profiles enable row level security;

drop policy if exists "profiles are private to their account" on public.profiles;
create policy "profiles are private to their account"
  on public.profiles
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Runs as the table owner so it can write the row even though the new account
-- has no session yet.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (user_id, phone)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'phone',
      split_part(new.email, '@', 1)
    )
  )
  on conflict (user_id) do update
    set phone = excluded.phone,
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for accounts that existed before the trigger was added.
insert into public.profiles (user_id, phone)
select
  u.id,
  coalesce(u.raw_user_meta_data ->> 'phone', split_part(u.email, '@', 1))
from auth.users u
on conflict (user_id) do nothing;


-- ---------------------------------------------------------------------------
-- Community story translations.
-- Shared cache keyed by story ID and language. Stories themselves stay on the
-- device, so story_id is plain text (seed IDs and local UUIDs both work).
-- Any signed-in reader (the same audience as Community stories) can read
-- these rows, but only the server (using SUPABASE_SERVICE_ROLE_KEY) can write.
-- ---------------------------------------------------------------------------

create table if not exists public.story_translations (
  story_id text not null,
  language text not null,
  story_text text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (story_id, language)
);

grant usage on schema public to authenticated, service_role;

-- Browsers may read translations, never change them.
revoke all on public.story_translations from public;
revoke all on public.story_translations from anon;
revoke all on public.story_translations from authenticated;
grant select on public.story_translations to authenticated;
grant select, insert, update on public.story_translations to service_role;

alter table public.story_translations enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'story_translations'
      and policyname = 'story translations are readable by signed-in readers'
  ) then
    create policy "story translations are readable by signed-in readers"
      on public.story_translations
      for select
      using (true);
  end if;
end
$$;
