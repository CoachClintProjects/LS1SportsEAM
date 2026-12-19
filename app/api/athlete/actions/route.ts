import { NextRequest, NextResponse } from 'next/server';
import { authorizeAthleteAccess } from '@/lib/server/athleteAccess';

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://xedfstgwotzxnztpembv.supabase.co';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const baseHeaders = () => ({
  apikey: SERVICE_KEY!,
  Authorization: `Bearer ${SERVICE_KEY!}`,
  'Content-Type': 'application/json',
  Accept: 'application/json',
  Prefer: 'return=representation',
});

async function rest(path: string, init: RequestInit) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { ...baseHeaders(), ...(init.headers || {}) },
    cache: 'no-store',
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Supabase write returned ${response.status}: ${body.slice(0, 500)}`);
  }
  return body ? JSON.parse(body) : null;
}

async function context(athleteId: string) {
  const athletes = await rest(
    `athletes?id=eq.${encodeURIComponent(athleteId)}&select=id,person_id`,
    { method: 'GET' },
  );
  const personId = athletes?.[0]?.person_id;
  if (!personId) throw new Error('Canonical athlete identity was not found.');
  const people = await rest(
    `people?id=eq.${encodeURIComponent(personId)}&select=id,tenant_id,birth_date`,
    { method: 'GET' },
  );
  return {
    personId,
    tenantId: people?.[0]?.tenant_id ?? null,
    birthDate: people?.[0]?.birth_date ?? null,
  };
}

async function audit(
  tenantId: string | null,
  athleteId: string,
  eventType: string,
  payload: Record<string, unknown>,
) {
  await rest('platform_events', {
    method: 'POST',
    body: JSON.stringify({
      tenant_id: tenantId,
      event_type: eventType,
      aggregate_type: 'athlete',
      aggregate_id: athleteId,
      payload,
      processing_status: 'pending',
    }),
  });
}

function verifiedAge(birthDate: string | null) {
  if (!birthDate) throw new Error('A verified athlete date of birth is required.');
  const dob = new Date(`${birthDate}T00:00:00`);
  if (Number.isNaN(dob.getTime()) || dob > new Date()) throw new Error('Athlete date of birth is invalid.');
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  if (
    today.getMonth() < dob.getMonth() ||
    (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate())
  ) age -= 1;
  return age;
}

export async function POST(request: NextRequest) {
  try {
    if (!SERVICE_KEY) throw new Error('Supabase server credentials are not configured.');
    const body = await request.json();
    const action = String(body.action || '');
    const athleteId = String(body.athleteId || '');
    if (!athleteId) throw new Error('Athlete identity is required.');

    const permission =
      action === 'create_goal' || action === 'create_recruiting_profile'
        ? 'can_submit_goals'
        : action === 'update_goal'
          ? 'can_manage_goals'
          : action === 'create_reflection'
            ? 'can_submit_reflections'
            : action === 'update_challenge'
              ? 'can_update_challenges'
              : null;
    if (!permission) throw new Error('Unsupported athlete action.');

    const accountLink = await authorizeAthleteAccess(request, athleteId, permission);
    const ctx = await context(athleteId);
    if (!ctx.tenantId || accountLink.tenant_id !== ctx.tenantId) {
      throw new Error('Athlete account link does not match the athlete organization record.');
    }

    if (action === 'create_goal') {
      const rawTarget = body.targetValue;
      const targetValue =
        rawTarget === null || rawTarget === undefined || rawTarget === ''
          ? null
          : Number(rawTarget);
      if (targetValue !== null && !Number.isFinite(targetValue)) {
        throw new Error('Goal target must be a valid number.');
      }
      const row = {
        athlete_id: athleteId,
        goal_type: String(body.goalType || 'development'),
        title: String(body.title || '').trim(),
        description: body.description ? String(body.description) : null,
        target_value: targetValue,
        target_unit: body.targetUnit ? String(body.targetUnit) : null,
        due_on: body.dueOn || null,
        status: 'open',
      };
      if (!row.title) throw new Error('Goal title is required.');
      const saved = await rest('development_goals', {
        method: 'POST',
        body: JSON.stringify(row),
      });
      // A newly created goal resolves the pending next-step prompt from the
      // previously completed goal without deleting its historical snapshot.
      await rest(
        `athlete_goal_followup_prompts?athlete_id=eq.${encodeURIComponent(athleteId)}&status=eq.pending`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: 'completed', completed_at: new Date().toISOString() }),
        },
      );
      await audit(ctx.tenantId, athleteId, 'athlete.goal.created', {
        goalId: saved?.[0]?.id,
        title: row.title,
      });
      return NextResponse.json({ ok: true, row: saved });
    }

    if (action === 'update_goal') {
      if (!body.goalId) throw new Error('Goal ID is required.');
      const rawTarget = body.targetValue;
      const targetValue =
        rawTarget === null || rawTarget === undefined || rawTarget === ''
          ? null
          : Number(rawTarget);
      if (targetValue !== null && !Number.isFinite(targetValue)) {
        throw new Error('Goal target must be a valid number.');
      }
      const status = String(body.status || 'open');
      if (!['open', 'in_progress', 'completed'].includes(status)) {
        throw new Error('Unsupported goal status.');
      }
      const patch = {
        goal_type: String(body.goalType || 'development'),
        title: String(body.title || '').trim(),
        description: body.description ? String(body.description) : null,
        target_value: targetValue,
        target_unit: body.targetUnit ? String(body.targetUnit) : null,
        due_on: body.dueOn || null,
        status,
      };
      if (!patch.title) throw new Error('Goal title is required.');
      const saved = await rest(
        `development_goals?id=eq.${encodeURIComponent(String(body.goalId))}&athlete_id=eq.${encodeURIComponent(athleteId)}`,
        { method: 'PATCH', body: JSON.stringify(patch) },
      );
      if (!saved?.length) throw new Error('Goal was not found for this athlete or could not be updated.');
      await audit(ctx.tenantId, athleteId, 'athlete.goal.updated', {
        goalId: body.goalId,
        title: patch.title,
        status: patch.status,
      });
      return NextResponse.json({ ok: true, row: saved });
    }

    if (action === 'create_reflection') {
      if (!ctx.tenantId) throw new Error('Athlete organization context is required.');
      const row = {
        athlete_id: athleteId,
        reflection_type: String(body.reflectionType || 'general'),
        title: String(body.title || '').trim(),
        body: body.body ? String(body.body) : null,
        occurred_on: body.occurredOn || new Date().toISOString().slice(0, 10),
        visibility: 'athlete',
      };
      if (!row.title) throw new Error('Reflection title is required.');
      const saved = await rest('athlete_reflections', {
        method: 'POST',
        body: JSON.stringify(row),
      });
      await audit(ctx.tenantId, athleteId, 'athlete.reflection.created', {
        reflectionId: saved?.[0]?.id,
        title: row.title,
      });
      return NextResponse.json({ ok: true, row: saved });
    }

    if (action === 'update_challenge') {
      if (!body.challengeId) throw new Error('Challenge ID is required.');
      if (!ctx.tenantId) throw new Error('Athlete tenant context is required.');
      const progressValue = Number(body.progressValue ?? 0);
      if (!Number.isFinite(progressValue) || progressValue < 0) {
        throw new Error('Challenge progress must be a non-negative number.');
      }
      const challengeRows = await rest(
        `athlete_challenges?id=eq.${encodeURIComponent(String(body.challengeId))}&tenant_id=eq.${encodeURIComponent(ctx.tenantId)}&active=eq.true&select=id,target_definition&limit=1`,
        { method: 'GET' },
      );
      const challenge = challengeRows?.[0];
      if (!challenge) throw new Error('Challenge is not active in this athlete organization.');
      const target = Number(challenge.target_definition?.target);
      const completed = Number.isFinite(target) && target > 0 && progressValue >= target;
      const row = {
        tenant_id: ctx.tenantId,
        athlete_id: athleteId,
        challenge_id: String(body.challengeId),
        progress_value: progressValue,
        status: completed ? 'completed' : 'active',
        completed_at: completed ? new Date().toISOString() : null,
      };
      const saved = await rest('athlete_challenge_progress?on_conflict=athlete_id,challenge_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(row),
      });
      await audit(ctx.tenantId, athleteId, 'athlete.challenge.updated', {
        challengeId: body.challengeId,
        progressValue: row.progress_value,
        status: row.status,
      });
      return NextResponse.json({ ok: true, row: saved });
    }

    if (action === 'create_recruiting_profile') {
      const age = verifiedAge(ctx.birthDate);
      if (age < 15) throw new Error('Recruiting packages become available at age 15.');
      if (!ctx.tenantId) throw new Error('Athlete organization context is required.');

      const existingProfiles = await rest(
        `athlete_recruiting_profiles?tenant_id=eq.${encodeURIComponent(ctx.tenantId)}&athlete_id=eq.${encodeURIComponent(athleteId)}&select=*`,
        { method: 'GET' },
      );
      let profile = existingProfiles?.[0];
      if (!profile) {
        const createdProfiles = await rest('athlete_recruiting_profiles', {
          method: 'POST',
          body: JSON.stringify({
            tenant_id: ctx.tenantId,
            athlete_id: athleteId,
            status: 'in_progress',
            package_name: 'LS1 Recruiting Package',
            external_sharing_enabled: false,
          }),
        });
        profile = createdProfiles?.[0];
      }
      if (!profile?.id) throw new Error('Recruiting package could not be initialized.');

      const definitions = [
        ['athlete_profile', 'Athlete profile', true, 10],
        ['performance', 'Performance and competition results', true, 20],
        ['development', 'Goals and development history', true, 30],
        ['training', 'Training and commitment', true, 40],
        ['coach_review', 'Coach review and recommendation', true, 50],
        ['media', 'Video and supporting media', false, 60],
        ['academic', 'Academic information', false, 70],
      ];
      for (const [sectionKey, title, required, sortOrder] of definitions) {
        await rest('athlete_recruiting_package_sections?on_conflict=profile_id,section_key', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({
            tenant_id: ctx.tenantId,
            profile_id: profile.id,
            section_key: sectionKey,
            title,
            required,
            sort_order: sortOrder,
          }),
        });
      }
      await audit(ctx.tenantId, athleteId, 'athlete.recruiting.started', {
        profileId: profile.id,
        age,
        externalSharingEnabled: false,
      });
      return NextResponse.json({ ok: true, profile });
    }

    throw new Error('Unsupported athlete action.');
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : 'Unable to save athlete data' },
      { status: 400 },
    );
  }
}
