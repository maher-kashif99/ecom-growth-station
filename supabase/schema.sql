-- Ecom Growth Station: Supabase schema
-- Run this whole file in: Supabase Dashboard > SQL Editor.
-- It is safe to run again: tables, columns, functions and policies are updated in place.

-- 1) Enquiries submitted from the website forms -------------------------------
create table if not exists public.submissions (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id    uuid default auth.uid() references auth.users (id) on delete set null,
  form_type  text not null check (form_type in ('contact','hire','academy','join')),
  name       text not null check (char_length(name)  between 1 and 200),
  email      text not null check (char_length(email) between 3 and 320),
  service    text check (char_length(service)  <= 200),
  message    text check (char_length(message)  <= 5000),
  details    jsonb not null default '{}'::jsonb check (pg_column_size(details) < 20000),
  status     text not null default 'new' check (status in ('new','contacted','closed')),
  notes      text check (char_length(notes) <= 5000)
);
-- Add the column when upgrading an existing project.
alter table public.submissions
  add column if not exists user_id uuid default auth.uid() references auth.users (id) on delete set null;
create index if not exists submissions_created_at_idx on public.submissions (created_at desc);
create index if not exists submissions_user_id_idx    on public.submissions (user_id, created_at desc);

-- 2) Customer accounts ---------------------------------------------------------
-- One profile per Supabase Auth user. Created automatically by the trigger below.
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text,
  full_name  text check (char_length(full_name) <= 120),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, created_at)
  values (
    new.id,
    new.email,
    nullif(left(trim(new.raw_user_meta_data ->> 'full_name'), 120), ''),
    new.created_at
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for accounts that existed before this schema was run.
insert into public.profiles (id, email, created_at)
select id, email, created_at from auth.users
on conflict (id) do nothing;

-- 3) Who is allowed to see enquiries (admins) ----------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email   text
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- 4) Row Level Security --------------------------------------------------------
alter table public.submissions enable row level security;
alter table public.admins      enable row level security;
alter table public.profiles    enable row level security;

revoke all on public.submissions from anon, authenticated;
revoke all on public.admins      from anon, authenticated;
revoke all on public.profiles    from anon, authenticated;
grant insert                 on public.submissions to anon, authenticated;
grant select, update, delete on public.submissions to authenticated;
grant select                 on public.admins      to authenticated;
grant select                 on public.profiles    to authenticated;

drop policy if exists "visitors can submit enquiries" on public.submissions;
create policy "visitors can submit enquiries" on public.submissions
  for insert to anon, authenticated
  with check (
    status = 'new'
    and notes is null
    and (user_id is null or user_id = (select auth.uid()))
  );

-- Signed-in visitors can see the enquiries their own account submitted.
drop policy if exists "users read own enquiries" on public.submissions;
create policy "users read own enquiries" on public.submissions
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "admins read enquiries"   on public.submissions;
drop policy if exists "admins update enquiries" on public.submissions;
drop policy if exists "admins delete enquiries" on public.submissions;
create policy "admins read enquiries"   on public.submissions for select to authenticated using ((select public.is_admin()));
create policy "admins update enquiries" on public.submissions for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admins delete enquiries" on public.submissions for delete to authenticated using ((select public.is_admin()));

drop policy if exists "users read own admin row" on public.admins;
create policy "users read own admin row" on public.admins
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "users read own profile" on public.profiles;
create policy "users read own profile" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

-- 5) Make an account an admin (after creating it at account.html or in
--    Authentication > Users) by running this with THEIR email:
--
--    insert into public.admins (user_id, email)
--    select id, email from auth.users where email = 'ADMIN_EMAIL_HERE';
--
-- 6) In Authentication > Providers > Email, keep "Allow new users to sign up"
--    ON so visitors can create their own accounts. Turn "Confirm email" ON so
--    addresses are verified before an account can sign in.
