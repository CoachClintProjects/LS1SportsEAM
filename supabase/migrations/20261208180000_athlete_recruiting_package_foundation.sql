-- Private recruitment package foundation. Age 15+ is enforced from canonical date of birth.
-- Package creation never enables external sharing.
create table if not exists public.athlete_recruiting_profiles (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 athlete_id uuid not null references public.athletes(id) on delete cascade,
 status text not null default 'not_started' check(status in ('not_started','in_progress','coach_review','ready','archived')),
 package_name text not null default 'LS1 Recruiting Package', external_sharing_enabled boolean not null default false,
 coach_person_id uuid references public.people(id) on delete set null, reviewed_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(tenant_id,athlete_id), check(external_sharing_enabled=false)
);
create table if not exists public.athlete_recruiting_package_sections (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 profile_id uuid not null references public.athlete_recruiting_profiles(id) on delete cascade,
 section_key text not null, title text not null, required boolean not null default true,
 status text not null default 'not_started' check(status in ('not_started','in_progress','needs_review','verified','blocked')),
 evidence_refs jsonb not null default '[]'::jsonb, verified_by_person_id uuid references public.people(id) on delete set null,
 verified_at timestamptz, sort_order integer not null default 100, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), unique(profile_id,section_key)
);
create table if not exists public.athlete_recruiting_share_authorizations (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 athlete_id uuid not null references public.athletes(id) on delete cascade,
 authorized_by_person_id uuid not null references public.people(id) on delete restrict,
 authorization_type text not null check(authorization_type in ('athlete','guardian')),
 recipient text not null, scope jsonb not null default '[]'::jsonb,
 status text not null default 'pending' check(status in ('pending','approved','declined','revoked','expired')),
 approved_at timestamptz, expires_at timestamptz, created_at timestamptz not null default now(), revoked_at timestamptz
);
create index if not exists idx_athlete_recruiting_profiles_athlete on public.athlete_recruiting_profiles(tenant_id,athlete_id);
create index if not exists idx_athlete_recruiting_sections_profile on public.athlete_recruiting_package_sections(profile_id,sort_order);
create index if not exists idx_athlete_recruiting_authorizations_athlete on public.athlete_recruiting_share_authorizations(tenant_id,athlete_id,status);
alter table public.athlete_recruiting_profiles enable row level security;
alter table public.athlete_recruiting_package_sections enable row level security;
alter table public.athlete_recruiting_share_authorizations enable row level security;
create policy athlete_recruiting_profiles_tenant_access on public.athlete_recruiting_profiles for all to authenticated using(app.is_superuser() or tenant_id in(select app.current_tenant_ids())) with check(app.is_superuser() or tenant_id in(select app.current_tenant_ids()));
create policy athlete_recruiting_sections_tenant_access on public.athlete_recruiting_package_sections for all to authenticated using(app.is_superuser() or tenant_id in(select app.current_tenant_ids())) with check(app.is_superuser() or tenant_id in(select app.current_tenant_ids()));
create policy athlete_recruiting_authorizations_tenant_access on public.athlete_recruiting_share_authorizations for all to authenticated using(app.is_superuser() or tenant_id in(select app.current_tenant_ids())) with check(app.is_superuser() or tenant_id in(select app.current_tenant_ids()));
create or replace function public.enforce_recruiting_minimum_age() returns trigger language plpgsql set search_path=public as $$
declare v_birth_date date; v_tenant_id uuid; v_age integer;
begin
 select p.birth_date,p.tenant_id into v_birth_date,v_tenant_id from public.athletes a join public.people p on p.id=a.person_id where a.id=new.athlete_id;
 if v_birth_date is null then raise exception 'Recruitment eligibility requires a verified date of birth.'; end if;
 if v_tenant_id is distinct from new.tenant_id then raise exception 'Recruiting package tenant must match athlete tenant.'; end if;
 v_age:=extract(year from age(current_date,v_birth_date))::integer;
 if v_age<15 then raise exception 'Recruiting packages are available beginning at age 15.'; end if;
 return new;
end; $$;
drop trigger if exists athlete_recruiting_minimum_age on public.athlete_recruiting_profiles;
create trigger athlete_recruiting_minimum_age before insert or update of athlete_id,tenant_id on public.athlete_recruiting_profiles for each row execute function public.enforce_recruiting_minimum_age();
comment on table public.athlete_recruiting_profiles is 'Private recruiting workspace. Eligibility begins at age 15; external sharing is disabled by default.';
comment on table public.athlete_recruiting_share_authorizations is 'Explicit recipient- and scope-specific authorization; approval does not itself publish data.';
