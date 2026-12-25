-- Admin-provisioned mapping between authenticated users and canonical athlete assets.
create table if not exists public.athlete_account_links (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 auth_user_id uuid not null references auth.users(id) on delete cascade, athlete_id uuid not null references public.athletes(id) on delete cascade,
 relationship_type text not null check(relationship_type in ('athlete','guardian')),
 status text not null default 'pending' check(status in ('pending','active','revoked')),
 can_view boolean not null default false, can_submit_goals boolean not null default false,
 can_manage_goals boolean not null default false, can_submit_reflections boolean not null default false, can_update_challenges boolean not null default false,
 approved_by_person_id uuid references public.people(id) on delete set null, approved_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(auth_user_id,athlete_id,relationship_type)
);
create index if not exists idx_athlete_account_links_user_status on public.athlete_account_links(auth_user_id,status);
create index if not exists idx_athlete_account_links_athlete on public.athlete_account_links(athlete_id,status);
alter table public.athlete_account_links enable row level security;
create policy athlete_account_links_self_read on public.athlete_account_links for select to authenticated using(auth_user_id=auth.uid());
grant select on public.athlete_account_links to authenticated;
comment on table public.athlete_account_links is 'Admin-provisioned account-to-athlete relationship with explicit capabilities. Users cannot self-assign athlete assets.';