-- Athlete goal lifecycle: preserve achieved goals as immutable LTAD history.
-- Completing a goal records a snapshot; a new goal remains an explicit athlete/guardian/coach decision.
alter table public.development_goals
  add column if not exists target_value numeric(14,4),
  add column if not exists target_unit text,
  add column if not exists achieved_at timestamptz,
  add column if not exists archived_at timestamptz;

create table if not exists public.athlete_goal_history (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  goal_id uuid not null references public.development_goals(id) on delete restrict,
  goal_snapshot jsonb not null,
  completion_status text not null default 'completed'
    check (completion_status in ('completed','archived')),
  completed_at timestamptz not null default now(),
  archived_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (goal_id)
);

create index if not exists idx_athlete_goal_history_tenant_athlete_time
  on public.athlete_goal_history(tenant_id, athlete_id, archived_at desc);

alter table public.athlete_goal_history enable row level security;

drop policy if exists athlete_goal_history_tenant_access on public.athlete_goal_history;
create policy athlete_goal_history_tenant_access
  on public.athlete_goal_history
  for all to authenticated
  using (app.is_superuser() or tenant_id in (select app.current_tenant_ids()))
  with check (app.is_superuser() or tenant_id in (select app.current_tenant_ids()));

create table if not exists public.athlete_goal_followup_prompts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  source_goal_id uuid not null references public.development_goals(id) on delete cascade,
  prompt text not null default 'You reached this goal. Choose the next step in your development.',
  status text not null default 'pending' check (status in ('pending','dismissed','converted')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (source_goal_id)
);

create index if not exists idx_athlete_goal_followups_tenant_athlete
  on public.athlete_goal_followup_prompts(tenant_id, athlete_id, status, created_at desc);

alter table public.athlete_goal_followup_prompts enable row level security;

drop policy if exists athlete_goal_followups_tenant_access on public.athlete_goal_followup_prompts;
create policy athlete_goal_followups_tenant_access
  on public.athlete_goal_followup_prompts
  for all to authenticated
  using (app.is_superuser() or tenant_id in (select app.current_tenant_ids()))
  with check (app.is_superuser() or tenant_id in (select app.current_tenant_ids()));

create or replace function public.archive_completed_athlete_goal()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_tenant_id uuid;
  v_completed_at timestamptz;
begin
  if lower(coalesce(new.status, '')) not in ('completed','archived') then
    return new;
  end if;

  select p.tenant_id
    into v_tenant_id
    from public.athletes a
    join public.people p on p.id = a.person_id
   where a.id = new.athlete_id;

  if v_tenant_id is null then
    raise exception 'Cannot archive an athlete goal without a valid organization record.';
  end if;

  v_completed_at := coalesce(new.achieved_at, old.achieved_at, now());
  new.achieved_at := v_completed_at;
  new.archived_at := coalesce(new.archived_at, now());

  insert into public.athlete_goal_history (
    tenant_id, athlete_id, goal_id, goal_snapshot, completion_status, completed_at, archived_at
  ) values (
    v_tenant_id,
    new.athlete_id,
    new.id,
    jsonb_build_object(
      'id', new.id,
      'goal_type', new.goal_type,
      'title', new.title,
      'description', new.description,
      'target_value', new.target_value,
      'target_unit', new.target_unit,
      'due_on', new.due_on,
      'status', new.status,
      'achieved_at', v_completed_at
    ),
    case when lower(new.status) = 'archived' then 'archived' else 'completed' end,
    v_completed_at,
    new.archived_at
  )
  on conflict (goal_id) do update
    set goal_snapshot = excluded.goal_snapshot,
        completion_status = excluded.completion_status,
        completed_at = excluded.completed_at,
        archived_at = excluded.archived_at;

  insert into public.athlete_goal_followup_prompts (
    tenant_id, athlete_id, source_goal_id, prompt
  ) values (
    v_tenant_id,
    new.athlete_id,
    new.id,
    'You reached "' || coalesce(new.title, 'your goal') || '". Choose the next step in your development.'
  )
  on conflict (source_goal_id) do nothing;

  return new;
end;
$$;

drop trigger if exists development_goals_archive_completed on public.development_goals;
create trigger development_goals_archive_completed
  before insert or update of status on public.development_goals
  for each row
  when (lower(coalesce(new.status, '')) in ('completed','archived'))
  execute function public.archive_completed_athlete_goal();

comment on table public.athlete_goal_history is
  'Immutable longitudinal snapshots of completed athlete goals; subsequent goals do not overwrite prior achievements.';
