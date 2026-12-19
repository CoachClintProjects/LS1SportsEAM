-- Preserve completed athlete goals as permanent LTAD evidence and create a
-- next-goal prompt. The athlete/coach still chooses the content of the next goal.
create table if not exists public.athlete_goal_history (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  goal_id uuid not null references public.development_goals(id) on delete cascade,
  goal_snapshot jsonb not null,
  archived_at timestamptz not null default now(),
  unique (goal_id)
);

create table if not exists public.athlete_goal_followup_prompts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  source_goal_id uuid not null references public.development_goals(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','completed','dismissed')),
  prompt text not null default 'You reached a goal. Choose what you want to work toward next.',
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (source_goal_id)
);

create index if not exists idx_athlete_goal_history_athlete_time
  on public.athlete_goal_history (tenant_id, athlete_id, archived_at desc);
create index if not exists idx_athlete_goal_followups_pending
  on public.athlete_goal_followup_prompts (tenant_id, athlete_id, status, created_at desc);

alter table public.athlete_goal_history enable row level security;
alter table public.athlete_goal_followup_prompts enable row level security;

create policy athlete_goal_history_tenant_access
  on public.athlete_goal_history for all to authenticated
  using (app.is_superuser() or tenant_id in (select app.current_tenant_ids()))
  with check (app.is_superuser() or tenant_id in (select app.current_tenant_ids()));

create policy athlete_goal_followups_tenant_access
  on public.athlete_goal_followup_prompts for all to authenticated
  using (app.is_superuser() or tenant_id in (select app.current_tenant_ids()))
  with check (app.is_superuser() or tenant_id in (select app.current_tenant_ids()));

create or replace function public.archive_completed_athlete_goal()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_tenant_id uuid;
begin
  if new.status in ('completed','archived')
     and old.status is distinct from new.status then
    select p.tenant_id
      into v_tenant_id
      from public.athletes a
      join public.people p on p.id = a.person_id
     where a.id = new.athlete_id;

    if v_tenant_id is null then
      raise exception 'Cannot archive an athlete goal without an organization.';
    end if;

    insert into public.athlete_goal_history (
      tenant_id, athlete_id, goal_id, goal_snapshot
    ) values (
      v_tenant_id, new.athlete_id, new.id, to_jsonb(new)
    ) on conflict (goal_id) do nothing;

    if new.status = 'completed' then
      insert into public.athlete_goal_followup_prompts (
        tenant_id, athlete_id, source_goal_id
      ) values (
        v_tenant_id, new.athlete_id, new.id
      ) on conflict (source_goal_id) do nothing;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists development_goals_archive_completed on public.development_goals;
create trigger development_goals_archive_completed
  after update of status on public.development_goals
  for each row execute function public.archive_completed_athlete_goal();

grant select, insert, update on public.athlete_goal_history to authenticated;
grant select, insert, update on public.athlete_goal_followup_prompts to authenticated;
