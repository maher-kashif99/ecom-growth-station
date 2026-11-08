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

-- 7) Team workspace: divisions, teams, members, tasks and reports ---------------
-- Admin-only workspace at /workspace. Admins create divisions (eBay, Walmart,
-- Etsy...) and sub-teams (Product Hunting, Listing, Management...), add members,
-- assign tasks and review submitted reports. Every statement is idempotent.

create table if not exists public.teams (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null check (char_length(name) between 1 and 80),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  division    text not null default 'general' check (division in ('ebay','walmart','etsy','amazon','general')),
  parent_id   uuid references public.teams (id) on delete cascade,
  description text check (char_length(description) <= 500),
  active      boolean not null default true,
  sort_order  integer not null default 100
);
create unique index if not exists teams_parent_name_key
  on public.teams (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
create index if not exists teams_parent_idx on public.teams (parent_id, sort_order);

create table if not exists public.team_members (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  team_id    uuid not null references public.teams (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       text not null default 'member' check (role in ('member','lead')),
  added_by   uuid default auth.uid() references auth.users (id) on delete set null,
  unique (team_id, user_id)
);
create index if not exists team_members_user_idx on public.team_members (user_id);
create index if not exists team_members_team_idx on public.team_members (team_id, created_at);

create table if not exists public.workspace_tasks (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  team_id        uuid not null references public.teams (id) on delete cascade,
  title          text not null check (char_length(title) between 1 and 200),
  instructions   text check (char_length(instructions) <= 5000),
  task_type      text not null default 'general' check (task_type in ('product_hunting','listing','management','general')),
  status         text not null default 'todo' check (status in ('todo','in_progress','submitted','approved','changes_requested','cancelled')),
  priority       text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  due_date       date,
  assigned_to    uuid references auth.users (id) on delete set null,
  created_by     uuid default auth.uid() references auth.users (id) on delete set null,
  source_task_id uuid references public.workspace_tasks (id) on delete set null,
  details        jsonb not null default '{}'::jsonb check (pg_column_size(details) < 200000)
);
create index if not exists workspace_tasks_team_idx     on public.workspace_tasks (team_id, status, created_at desc);
create index if not exists workspace_tasks_assignee_idx on public.workspace_tasks (assigned_to, status);
create index if not exists workspace_tasks_created_idx  on public.workspace_tasks (created_at desc);

create table if not exists public.workspace_reports (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  task_id       uuid not null references public.workspace_tasks (id) on delete cascade,
  team_id       uuid not null references public.teams (id) on delete cascade,
  author_id     uuid default auth.uid() references auth.users (id) on delete set null,
  title         text check (char_length(title) <= 200),
  summary       text check (char_length(summary) <= 5000),
  data          jsonb not null default '{}'::jsonb check (pg_column_size(data) < 200000),
  status        text not null default 'submitted' check (status in ('submitted','approved','changes_requested')),
  reviewed_by   uuid references auth.users (id) on delete set null,
  reviewed_at   timestamptz,
  review_notes  text check (char_length(review_notes) <= 5000)
);
create index if not exists workspace_reports_task_idx    on public.workspace_reports (task_id, created_at desc);
create index if not exists workspace_reports_team_idx    on public.workspace_reports (team_id, created_at desc);
create index if not exists workspace_reports_author_idx  on public.workspace_reports (author_id, created_at desc);

create or replace function public.workspace_touch_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.workspace_touch_updated_at() from public, anon, authenticated;

drop trigger if exists workspace_tasks_touch on public.workspace_tasks;
create trigger workspace_tasks_touch
  before update on public.workspace_tasks
  for each row execute function public.workspace_touch_updated_at();

-- Seed the divisions and eBay sub-teams. Safe to run again.
insert into public.teams (name, slug, division, sort_order)
values
  ('eBay',    'ebay',    'ebay',    10),
  ('Walmart', 'walmart', 'walmart', 20),
  ('Etsy',    'etsy',    'etsy',    30)
on conflict (slug) do update
  set name = excluded.name, division = excluded.division, sort_order = excluded.sort_order;

insert into public.teams (name, slug, division, parent_id, sort_order)
select v.name, v.slug, 'ebay', parent.id, v.sort_order
from (values
  ('Product Hunting', 'ebay-product-hunting', 10),
  ('Listing',         'ebay-listing',         20),
  ('Management',      'ebay-management',      30)
) as v(name, slug, sort_order)
cross join public.teams parent
where parent.slug = 'ebay'
on conflict (slug) do update
  set name = excluded.name,
      division = excluded.division,
      parent_id = excluded.parent_id,
      sort_order = excluded.sort_order;

-- 8) Workspace RLS helpers ------------------------------------------------------
create or replace function public.is_team_member(p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where team_id = p_team and user_id = (select auth.uid())
  );
$$;
revoke all on function public.is_team_member(uuid) from public, anon;
grant execute on function public.is_team_member(uuid) to authenticated;

create or replace function public.workspace_has_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
      or exists (select 1 from public.team_members where user_id = (select auth.uid()));
$$;
revoke all on function public.workspace_has_access() from public, anon;
grant execute on function public.workspace_has_access() to authenticated;

-- 9) Workspace RLS --------------------------------------------------------------
alter table public.teams             enable row level security;
alter table public.team_members      enable row level security;
alter table public.workspace_tasks   enable row level security;
alter table public.workspace_reports enable row level security;

revoke all on public.teams             from anon, authenticated;
revoke all on public.team_members      from anon, authenticated;
revoke all on public.workspace_tasks   from anon, authenticated;
revoke all on public.workspace_reports from anon, authenticated;

grant select, insert, update, delete on public.teams           to authenticated;
grant select, insert, update, delete on public.team_members    to authenticated;
grant select, insert, update, delete on public.workspace_tasks to authenticated;
grant select                         on public.workspace_reports to authenticated;

-- Team names are visible to signed-in accounts so task labels can be resolved.
drop policy if exists "signed-in users read teams" on public.teams;
create policy "signed-in users read teams" on public.teams
  for select to authenticated using (true);

drop policy if exists "admins create teams" on public.teams;
create policy "admins create teams" on public.teams
  for insert to authenticated with check ((select public.is_admin()));

drop policy if exists "admins update teams" on public.teams;
create policy "admins update teams" on public.teams
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "admins delete teams" on public.teams;
create policy "admins delete teams" on public.teams
  for delete to authenticated using ((select public.is_admin()));

drop policy if exists "members read own rows" on public.team_members;
create policy "members read own rows" on public.team_members
  for select to authenticated
  using ((select public.is_admin()) or user_id = (select auth.uid()));

drop policy if exists "admins add team members" on public.team_members;
create policy "admins add team members" on public.team_members
  for insert to authenticated with check ((select public.is_admin()));

drop policy if exists "admins update team members" on public.team_members;
create policy "admins update team members" on public.team_members
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "admins remove team members" on public.team_members;
create policy "admins remove team members" on public.team_members
  for delete to authenticated using ((select public.is_admin()));

drop policy if exists "workspace read tasks" on public.workspace_tasks;
create policy "workspace read tasks" on public.workspace_tasks
  for select to authenticated
  using (
    (select public.is_admin())
    or assigned_to = (select auth.uid())
    or (select public.is_team_member(team_id))
  );

drop policy if exists "admins create tasks" on public.workspace_tasks;
create policy "admins create tasks" on public.workspace_tasks
  for insert to authenticated with check ((select public.is_admin()));

drop policy if exists "admins update tasks" on public.workspace_tasks;
create policy "admins update tasks" on public.workspace_tasks
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "admins delete tasks" on public.workspace_tasks;
create policy "admins delete tasks" on public.workspace_tasks
  for delete to authenticated using ((select public.is_admin()));

drop policy if exists "workspace read reports" on public.workspace_reports;
create policy "workspace read reports" on public.workspace_reports
  for select to authenticated
  using (
    (select public.is_admin())
    or author_id = (select auth.uid())
    or (select public.is_team_member(team_id))
  );

-- 10) Workspace functions -------------------------------------------------------
-- Team member directory with names and emails. Admins see every team; members
-- only see people in the teams they belong to.
create or replace function public.workspace_team_members(p_team_id uuid default null)
returns table (
  team_id    uuid,
  user_id    uuid,
  email      text,
  full_name  text,
  role       text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select tm.team_id, tm.user_id, u.email::text, p.full_name, tm.role, tm.created_at
  from public.team_members tm
  join auth.users u on u.id = tm.user_id
  left join public.profiles p on p.id = tm.user_id
  where ((select public.is_admin()) or (select public.is_team_member(tm.team_id)))
    and (p_team_id is null or tm.team_id = p_team_id)
  order by tm.team_id, coalesce(p.full_name, u.email);
$$;
revoke all on function public.workspace_team_members(uuid) from public, anon;
grant execute on function public.workspace_team_members(uuid) to authenticated;

-- Admin-only account picker for adding team members.
create or replace function public.workspace_users()
returns table (id uuid, email text, full_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.email::text, p.full_name
  from auth.users u
  left join public.profiles p on p.id = u.id
  where (select public.is_admin())
  order by coalesce(p.full_name, u.email)
  limit 1000;
$$;
revoke all on function public.workspace_users() from public, anon;
grant execute on function public.workspace_users() to authenticated;

-- A member submits a report for a task assigned to them. The report and the
-- task status change happen together.
create or replace function public.workspace_submit_report(
  p_task_id uuid,
  p_summary text,
  p_data jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.workspace_tasks%rowtype;
  v_id   uuid;
  v_data jsonb := coalesce(p_data, '{}'::jsonb);
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to submit a report';
  end if;
  if jsonb_typeof(v_data) <> 'object' then
    raise exception 'Report data must be an object';
  end if;
  if v_data ? 'products' and jsonb_typeof(v_data -> 'products') <> 'array' then
    raise exception 'Products must be a list';
  end if;

  select * into v_task from public.workspace_tasks where id = p_task_id for update;
  if not found then
    raise exception 'Task not found';
  end if;
  if not ((select public.is_admin()) or v_task.assigned_to = (select auth.uid())) then
    raise exception 'You can only submit reports for tasks assigned to you';
  end if;
  if v_task.status in ('approved', 'cancelled') then
    raise exception 'This task is % and cannot accept a new report', v_task.status;
  end if;

  insert into public.workspace_reports (task_id, team_id, author_id, title, summary, data)
  values (
    v_task.id,
    v_task.team_id,
    (select auth.uid()),
    v_task.title,
    nullif(left(trim(coalesce(p_summary, '')), 5000), ''),
    v_data
  )
  returning id into v_id;

  update public.workspace_tasks
    set status = 'submitted'
    where id = v_task.id;

  return v_id;
end;
$$;
revoke all on function public.workspace_submit_report(uuid, text, jsonb) from public, anon;
grant execute on function public.workspace_submit_report(uuid, text, jsonb) to authenticated;

-- An admin approves a report or sends it back for changes.
create or replace function public.workspace_review_report(
  p_report_id uuid,
  p_status text,
  p_notes text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task_id uuid;
begin
  if not (select public.is_admin()) then
    raise exception 'Admin access required';
  end if;
  if p_status not in ('approved', 'changes_requested') then
    raise exception 'Review status must be approved or changes_requested';
  end if;

  update public.workspace_reports
    set status = p_status,
        review_notes = nullif(left(trim(coalesce(p_notes, '')), 5000), ''),
        reviewed_by = (select auth.uid()),
        reviewed_at = now()
    where id = p_report_id
    returning task_id into v_task_id;

  if v_task_id is null then
    raise exception 'Report not found';
  end if;

  update public.workspace_tasks
    set status = case when p_status = 'approved' then 'approved' else 'changes_requested' end
    where id = v_task_id;
end;
$$;
revoke all on function public.workspace_review_report(uuid, text, text) from public, anon;
grant execute on function public.workspace_review_report(uuid, text, text) to authenticated;

-- Transfer a report (for example Product Hunting products) to another team by
-- creating a linked task with the product data attached.
create or replace function public.workspace_transfer_report(
  p_report_id uuid,
  p_target_team_id uuid,
  p_title text,
  p_instructions text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report public.workspace_reports%rowtype;
  v_target public.teams%rowtype;
  v_title  text;
  v_id     uuid;
begin
  if not (select public.is_admin()) then
    raise exception 'Admin access required';
  end if;

  select * into v_report from public.workspace_reports where id = p_report_id;
  if not found then
    raise exception 'Report not found';
  end if;

  select * into v_target from public.teams where id = p_target_team_id and active;
  if not found then
    raise exception 'Choose an active target team';
  end if;

  v_title := nullif(left(trim(coalesce(p_title, '')), 200), '');
  if v_title is null then
    v_title := left(coalesce(v_report.title, 'Transferred report'), 200);
  end if;

  insert into public.workspace_tasks (
    team_id, title, instructions, task_type, status, priority,
    created_by, source_task_id, details
  )
  values (
    p_target_team_id,
    v_title,
    nullif(left(trim(coalesce(p_instructions, '')), 5000), ''),
    'listing',
    'todo',
    'normal',
    (select auth.uid()),
    v_report.task_id,
    jsonb_build_object(
      'transferred_from_report', v_report.id,
      'transferred_from_task', v_report.task_id,
      'source_team_id', v_report.team_id,
      'products', coalesce(v_report.data -> 'products', '[]'::jsonb),
      'summary', v_report.summary
    )
  )
  returning id into v_id;

  return v_id;
end;
$$;
revoke all on function public.workspace_transfer_report(uuid, uuid, text, text) from public, anon;
grant execute on function public.workspace_transfer_report(uuid, uuid, text, text) to authenticated;

-- 11) Add team members ----------------------------------------------------------
-- Admins can add members from /workspace > Members. Or run this with the
-- member's email and a team slug:
--
--    insert into public.team_members (team_id, user_id, role)
--    select t.id, u.id, 'member'
--    from public.teams t, auth.users u
--    where t.slug = 'ebay-product-hunting'
--      and u.email = 'MEMBER_EMAIL_HERE'
--    on conflict (team_id, user_id) do nothing;
--
-- The person must already have an account. If sign-ups are disabled, create
-- their account in Supabase Dashboard > Authentication > Users first.

-- 12) Workspace checklist -------------------------------------------------------
-- 1. Re-run this whole file in Supabase Dashboard > SQL Editor.
-- 2. Sign in at /purbana with an account listed in public.admins.
-- 3. Open /workspace, create teams or use the seeded eBay divisions, add
--    members, then assign tasks.
-- 4. Team members sign in at /workspace with their own account and submit
--    reports. Admins review, export XLSX files and transfer product data.
