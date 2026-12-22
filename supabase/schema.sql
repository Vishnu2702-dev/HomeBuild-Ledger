-- ═══════════════════════════════════════════════════════════════════════
--  HomeBuild Ledger — Supabase schema
--
--  Run this whole file once in your Supabase project:
--    Dashboard → SQL Editor → New query → paste → Run.
--
--  It creates:
--    • projects, funds, expenses, dues, due_payments, budget_revisions
--    • unique project names per user (case-insensitive)
--    • a trigger keeping linked due reminders in the same project/user
--    • row-level security so each signed-in user only sees their own rows
--    • a private Storage bucket named "bills" with per-user folder policies
--    • Realtime publication for the ledger tables so open sessions sync live
--
--  Safe to re-run: tables/indexes use IF NOT EXISTS, policies are dropped
--  and recreated, and Realtime publication additions ignore duplicates.
-- ═══════════════════════════════════════════════════════════════════════

-- gen_random_uuid() is built into PostgreSQL 13+ (the version Supabase runs),
-- so no extension is required.

-- ───────────────────────────── Tables ─────────────────────────────

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  location text not null default '' check (char_length(location) <= 60),
  area_sqft numeric(12, 2) not null default 0 check (area_sqft >= 0),
  budget numeric(14, 2) not null default 0 check (budget >= 0),
  -- Per-stage percentage split of the estimated budget (adds to 100).
  -- NULL means "use the typical defaults" and is also used when budget is 0.
  stage_weights jsonb check (
    stage_weights is null
    or (
      coalesce((stage_weights ->> 'foundation')::numeric, -1) between 0 and 100
      and coalesce((stage_weights ->> 'structure')::numeric, -1) between 0 and 100
      and coalesce((stage_weights ->> 'electrical')::numeric, -1) between 0 and 100
      and coalesce((stage_weights ->> 'flooring')::numeric, -1) between 0 and 100
      and coalesce((stage_weights ->> 'interiors')::numeric, -1) between 0 and 100
      and coalesce((stage_weights ->> 'contingency')::numeric, -1) between 0 and 100
    )
  ),
  created_at timestamptz not null default now()
);

-- Existing databases created before stage_weights: add the column in place.
alter table public.projects add column if not exists stage_weights jsonb;

do $$
begin
  alter table public.projects add constraint projects_stage_weights_range check (
    stage_weights is null
    or (
      coalesce((stage_weights ->> 'foundation')::numeric, -1) between 0 and 100
      and coalesce((stage_weights ->> 'structure')::numeric, -1) between 0 and 100
      and coalesce((stage_weights ->> 'electrical')::numeric, -1) between 0 and 100
      and coalesce((stage_weights ->> 'flooring')::numeric, -1) between 0 and 100
      and coalesce((stage_weights ->> 'interiors')::numeric, -1) between 0 and 100
      and coalesce((stage_weights ->> 'contingency')::numeric, -1) between 0 and 100
    )
  );
exception when duplicate_object then null;
end $$;

-- Every user can have many projects, but project names are unique per user.
create unique index if not exists projects_user_name_unique
  on public.projects (user_id, lower(btrim(name)));

create index if not exists projects_user_created_idx
  on public.projects (user_id, created_at);

create table if not exists public.funds (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  type text not null default 'other'
    check (type in ('home-loan', 'top-up', 'gold', 'family', 'savings', 'other')),
  interest_rate numeric(6, 2) not null default 0 check (interest_rate >= 0),
  sanctioned numeric(14, 2) not null default 0 check (sanctioned >= 0),
  received numeric(14, 2) not null default 0 check (received >= 0),
  approval_date date,
  received_date date,
  due_date date,
  due_amount numeric(14, 2) not null default 0 check (due_amount >= 0),
  tenure_months integer not null default 0 check (tenure_months between 0 and 600),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);

-- Existing databases created before tenure_months: add the column in place.
alter table public.funds add column if not exists tenure_months integer not null default 0;

do $$
begin
  alter table public.funds add constraint funds_tenure_months_check
    check (tenure_months between 0 and 600);
exception when duplicate_object then null;
end $$;

create index if not exists funds_project_idx on public.funds (project_id, created_at);
create index if not exists funds_user_idx on public.funds (user_id);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  description text not null check (char_length(btrim(description)) between 1 and 120),
  vendor text not null default '' check (char_length(vendor) <= 120),
  category text not null default 'Other',
  stage text not null default 'structure',
  -- NULL while the bill is on vendor credit; chosen when marked paid.
  payment_mode text,
  amount numeric(14, 2) not null check (amount > 0),
  status text not null default 'paid' check (status in ('paid', 'credit')),
  due_date date,
  paid_date date,
  bill_name text not null default '',
  bill_path text not null default '',
  bill_type text not null default '',
  bill_size bigint not null default 0 check (bill_size >= 0),
  created_at timestamptz not null default now(),
  constraint expenses_payment_state_check check (
    (status = 'credit' and payment_mode is null)
    or (status = 'paid' and payment_mode is not null and paid_date is not null)
  )
);

create index if not exists expenses_project_date_idx
  on public.expenses (project_id, date desc, created_at desc);
create index if not exists expenses_user_idx on public.expenses (user_id);

create table if not exists public.dues (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 140),
  amount numeric(14, 2) not null check (amount > 0),
  due_date date not null,
  vendor text not null default '' check (char_length(vendor) <= 60),
  type text not null default 'other'
    check (type in ('emi', 'contractor', 'supplier', 'credit', 'other')),
  stage text not null default 'structure',
  status text not null default 'open' check (status in ('open', 'paid')),
  note text not null default '' check (char_length(note) <= 500),
  -- History is kept when a linked bill or funding source is deleted.
  expense_id uuid references public.expenses (id) on delete set null,
  fund_id uuid references public.funds (id) on delete set null,
  paid_date date,
  payment_mode text,
  -- Monthly repeating dues carry recurrence = 'monthly' and share a series_id
  -- (generated by the app) so the next month's due can be created on payment.
  recurrence text not null default 'none' check (recurrence in ('none', 'monthly')),
  series_id uuid,
  created_at timestamptz not null default now()
);

-- Existing databases created before recurring dues: add the columns in place.
alter table public.dues add column if not exists recurrence text not null default 'none';
alter table public.dues add column if not exists series_id uuid;
alter table public.dues add column if not exists vendor text not null default '';

do $$
begin
  alter table public.dues add constraint dues_recurrence_check
    check (recurrence in ('none', 'monthly'));
exception when duplicate_object then null;
end $$;

create index if not exists dues_project_status_due_idx
  on public.dues (project_id, status, due_date, created_at);
create index if not exists dues_series_idx on public.dues (series_id);

-- Partial / full payments recorded against a due. A due's running balance is
-- due.amount minus the sum of its due_payments rows. When the balance reaches
-- zero the app marks the due paid (and settles any linked credit expense).
create table if not exists public.due_payments (
  id uuid primary key default gen_random_uuid(),
  due_id uuid not null references public.dues (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0),
  paid_on date not null,
  payment_mode text not null default 'UPI' check (char_length(payment_mode) <= 40),
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);

create index if not exists due_payments_due_idx on public.due_payments (due_id, paid_on, created_at);
create index if not exists due_payments_project_idx on public.due_payments (project_id, paid_on desc);
create index if not exists due_payments_user_idx on public.due_payments (user_id);

-- Budget revisions: every budget change after creation is recorded with the
-- old/new values, a reason and a timestamp so reports can show original vs
-- revised budget history.
create table if not exists public.budget_revisions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  previous_budget numeric(14, 2) not null check (previous_budget >= 0),
  new_budget numeric(14, 2) not null check (new_budget >= 0),
  reason text not null check (char_length(btrim(reason)) between 1 and 200),
  created_at timestamptz not null default now()
);

create index if not exists budget_revisions_project_idx
  on public.budget_revisions (project_id, created_at);
create index if not exists budget_revisions_user_idx on public.budget_revisions (user_id);
create index if not exists dues_expense_idx on public.dues (expense_id);
create index if not exists dues_fund_idx on public.dues (fund_id);
create index if not exists dues_user_idx on public.dues (user_id);

-- ───────────────────────── Integrity trigger ─────────────────────────
-- A due's linked expense / funding source must belong to the same project
-- and the same user. The app only creates matching links; this keeps the
-- database consistent even if rows are edited directly via the API.

create or replace function public.validate_due_links()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.expense_id is not null and not exists (
    select 1 from public.expenses e
    where e.id = new.expense_id
      and e.project_id = new.project_id
      and e.user_id = new.user_id
  ) then
    raise exception 'Linked expense must belong to the same project and user.'
      using errcode = '23503';
  end if;

  if new.fund_id is not null and not exists (
    select 1 from public.funds f
    where f.id = new.fund_id
      and f.project_id = new.project_id
      and f.user_id = new.user_id
  ) then
    raise exception 'Linked funding source must belong to the same project and user.'
      using errcode = '23503';
  end if;

  return new;
end;
$$;

drop trigger if exists dues_validate_links on public.dues;
create trigger dues_validate_links
  before insert or update of expense_id, fund_id, project_id, user_id on public.dues
  for each row execute function public.validate_due_links();

-- ───────────────────────── Table privileges ─────────────────────────

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table
  public.projects,
  public.funds,
  public.expenses,
  public.dues,
  public.due_payments,
  public.budget_revisions
  to authenticated;
revoke all on table
  public.projects,
  public.funds,
  public.expenses,
  public.dues,
  public.due_payments,
  public.budget_revisions
  from anon;

-- ───────────────────────── Row-level security ─────────────────────────
-- Every row stores user_id = auth.uid() and project_id = one of that user's
-- projects. The API only ever exposes the public anon/publishable key, so
-- these policies are the boundary that keeps one account's ledger private.

alter table public.projects enable row level security;
alter table public.funds enable row level security;
alter table public.expenses enable row level security;
alter table public.dues enable row level security;
alter table public.due_payments enable row level security;
alter table public.budget_revisions enable row level security;

drop policy if exists "projects_owner_all" on public.projects;
create policy "projects_owner_all" on public.projects
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "funds_owner_all" on public.funds;
create policy "funds_owner_all" on public.funds
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = funds.project_id and p.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = funds.project_id and p.user_id = (select auth.uid())
    )
  );

drop policy if exists "expenses_owner_all" on public.expenses;
create policy "expenses_owner_all" on public.expenses
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = expenses.project_id and p.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = expenses.project_id and p.user_id = (select auth.uid())
    )
  );

drop policy if exists "dues_owner_all" on public.dues;
create policy "dues_owner_all" on public.dues
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = dues.project_id and p.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = dues.project_id and p.user_id = (select auth.uid())
    )
  );

drop policy if exists "due_payments_owner_all" on public.due_payments;
create policy "due_payments_owner_all" on public.due_payments
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = due_payments.project_id and p.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.dues d
      where d.id = due_payments.due_id
        and d.project_id = due_payments.project_id
        and d.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = due_payments.project_id and p.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.dues d
      where d.id = due_payments.due_id
        and d.project_id = due_payments.project_id
        and d.user_id = (select auth.uid())
    )
  );

drop policy if exists "budget_revisions_owner_all" on public.budget_revisions;
create policy "budget_revisions_owner_all" on public.budget_revisions
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = budget_revisions.project_id and p.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = budget_revisions.project_id and p.user_id = (select auth.uid())
    )
  );

-- ───────────────────────── Storage: private bills bucket ─────────────────────────
-- Bill files live at:  bills/<user_id>/<project_id>/<expense_id>/<file>
-- Each user can only read, upload, replace or delete objects under their
-- own top-level folder. The bucket is private; files are viewed through
-- short-lived signed URLs created by the app.

insert into storage.buckets (id, name, public, file_size_limit)
values ('bills', 'bills', false, 15728640)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit;

drop policy if exists "bills_owner_select" on storage.objects;
create policy "bills_owner_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'bills'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "bills_owner_insert" on storage.objects;
create policy "bills_owner_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'bills'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "bills_owner_update" on storage.objects;
create policy "bills_owner_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'bills'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  )
  with check (
    bucket_id = 'bills'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "bills_owner_delete" on storage.objects;
create policy "bills_owner_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'bills'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

-- Ask PostgREST to pick up the new tables right away.
notify pgrst, 'reload schema';

-- ───────────────────────── Realtime ─────────────────────────
-- Publish row changes for the app's tables so open sessions update live.
-- Supabase Realtime honours the row-level security policies defined above
-- for every subscribed user.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.projects;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.expenses;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.dues;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.funds;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.due_payments;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.budget_revisions;
exception when duplicate_object then null;
end $$;
