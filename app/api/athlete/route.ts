import { NextRequest, NextResponse } from 'next/server';
import { getLinkedAthletes } from '@/lib/server/athleteAccess';

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://xedfstgwotzxnztpembv.supabase.co';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function ageBand(age: number) {
  if (age <= 8) return '5-8';
  if (age <= 11) return '9-11';
  if (age <= 14) return '12-14';
  if (age <= 17) return '15-17';
  return '18+';
}

async function serviceGet(path: string) {
  if (!SERVICE_KEY) throw new Error('Supabase server credentials are not configured.');
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
    cache: 'no-store',
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Supabase read returned ${response.status}: ${body.slice(0, 300)}`);
  return body ? JSON.parse(body) : [];
}

export async function GET(request: NextRequest) {
  try {
    if (!SERVICE_KEY) throw new Error('Supabase server credentials are not configured.');

    const links = await getLinkedAthletes(request);
    if (!links.length) {
      return NextResponse.json(
        { error: 'No active athlete relationship is linked to this account. Ask your organization administrator to complete account linking.' },
        { status: 403 },
      );
    }

    const requestedId = request.nextUrl.searchParams.get('athleteId');
    const link = requestedId
      ? links.find((item) => item.athlete_id === requestedId)
      : links.length === 1
        ? links[0]
        : null;
    if (!link) {
      return NextResponse.json({ error: 'Choose an athlete linked to your account.' }, { status: 400 });
    }

    const athleteRows = await serviceGet(
      `athletes?id=eq.${encodeURIComponent(link.athlete_id)}&select=id,athlete_number,person_id`,
    );
    const athlete = athleteRows[0];
    if (!athlete) throw new Error('Linked athlete record no longer exists.');

    const people = await serviceGet(
      `people?id=eq.${encodeURIComponent(athlete.person_id)}&select=birth_date,preferred_name,first_name,last_name,tenant_id`,
    );
    const person = people[0];
    if (person?.tenant_id !== link.tenant_id) {
      throw new Error('Athlete account link tenant does not match the canonical athlete record.');
    }
    if (!person?.birth_date) {
      throw new Error('Athlete date of birth must be verified before selecting an age experience.');
    }

    const birthDate = new Date(`${person.birth_date}T00:00:00`);
    if (Number.isNaN(birthDate.getTime()) || birthDate > new Date()) {
      throw new Error('Athlete date of birth is invalid.');
    }
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    if (
      today.getMonth() < birthDate.getMonth() ||
      (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate())
    ) age -= 1;
    const band = ageBand(age);

    // The account link is the authority for the athlete ID. The projection is
    // currently keyed by athlete number and age band. Verify its canonical UUID
    // against the authenticated account link before exposing projected data.
    const projectionResponse = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_athlete_hub`, {
      method: 'POST',
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ p_age_band: band, p_athlete_number: athlete.athlete_number }),
      cache: 'no-store',
    });
    const projectionBody = await projectionResponse.text();
    if (!projectionResponse.ok) {
      throw new Error(`Athlete Hub projection returned ${projectionResponse.status}: ${projectionBody.slice(0, 300)}`);
    }
    const payload = projectionBody ? JSON.parse(projectionBody) : null;
    if (!payload?.athlete || payload.athlete.id !== athlete.id) {
      throw new Error('The Athlete Hub projection did not resolve to the athlete linked to this account. Check for duplicate athlete numbers or age-band data.');
    }

    delete payload.reconciliation;
    delete payload.availableBands;
    if (payload.athlete) {
      payload.athlete = {
        ...payload.athlete,
        id: athlete.id,
        name: [person.preferred_name || person.first_name, person.last_name].filter(Boolean).join(' '),
        age,
        ageBand: band,
        athleteNumber: athlete.athlete_number,
        identityMode: 'canonical-linked-athlete',
      };
    }

    // Fetch full canonical goal fields; the legacy hub projection intentionally
    // exposes only a compact summary and predates numeric targets.
    const activeGoals = await serviceGet(
      `development_goals?athlete_id=eq.${encodeURIComponent(athlete.id)}&select=id,goal_type,title,description,target_value,target_unit,due_on,status,created_at,achieved_at&order=due_on.asc.nullslast,created_at.desc`,
    );

    // Recruiting is optional until age 15. Keep the athlete workspace usable
    // when the recruiting migration has not yet been applied in an environment.
    let recruitingProfile: Record<string, unknown> | null = null;
    let recruitingSections: Record<string, unknown>[] = [];
    if (age >= 15) {
      try {
        const profiles = await serviceGet(
          `athlete_recruiting_profiles?athlete_id=eq.${encodeURIComponent(athlete.id)}&tenant_id=eq.${encodeURIComponent(link.tenant_id)}&select=id,status,package_name,external_sharing_enabled`,
        );
        const profile = profiles[0];
        if (profile) {
          let guardianConsentStatus = 'not_required';
          if (age < 18) {
            guardianConsentStatus = 'pending';
            try {
              const authorizations = await serviceGet(
                `athlete_recruiting_share_authorizations?athlete_id=eq.${encodeURIComponent(athlete.id)}&authorization_type=eq.guardian&select=status&order=created_at.desc&limit=1`,
              );
              if (authorizations[0]?.status) guardianConsentStatus = authorizations[0].status;
            } catch {
              // A missing consent record means no authorization has been granted.
            }
          }
          recruitingProfile = {
            id: profile.id,
            status: profile.status,
            packageName: profile.package_name,
            externalSharingEnabled: profile.external_sharing_enabled,
            guardianConsentStatus,
          };
          recruitingSections = await serviceGet(
            `athlete_recruiting_package_sections?profile_id=eq.${encodeURIComponent(profile.id)}&select=id,section_key,title,status,required,evidence_refs&order=sort_order.asc`,
          ).then((rows: Record<string, unknown>[]) =>
            rows.map((row) => {
              const storedCount = Array.isArray(row.evidence_refs) ? row.evidence_refs.length : 0;
              const evidenceBySection: Record<string, number> = {
                athlete_profile: 1,
                performance: Array.isArray(payload.results) ? payload.results.length : 0,
                development:
                  activeGoals.length +
                  (Array.isArray(payload.development) ? payload.development.length : 0),
                training:
                  Number(payload.metrics?.trainingSessions || 0) +
                  Number(payload.metrics?.attendanceRecords || 0),
              };
              const evidenceCount = Math.max(storedCount, evidenceBySection[String(row.section_key)] || 0);
              const currentStatus = String(row.status || 'not_started');
              return {
                id: row.id,
                sectionKey: row.section_key,
                title: row.title,
                status: currentStatus === 'not_started' && evidenceCount > 0 ? 'in_progress' : currentStatus,
                required: row.required,
                evidenceCount,
              };
            }),
          );
        }
      } catch {
        // Do not turn an optional, not-yet-migrated recruiting workspace into
        // an outage for the core athlete record.
      }
    }

    payload.goals = activeGoals.map((goal: Record<string, unknown>) => ({
      id: goal.id,
      type: goal.goal_type,
      goalType: goal.goal_type,
      title: goal.title,
      description: goal.description,
      targetValue: goal.target_value,
      targetUnit: goal.target_unit,
      dueOn: goal.due_on,
      status: goal.status,
      createdAt: goal.created_at,
      achievedAt: goal.achieved_at,
    }));

    let reflections: Record<string, unknown>[] = [];
    try {
      reflections = await serviceGet(
        `athlete_reflections?athlete_id=eq.${encodeURIComponent(athlete.id)}&select=id,reflection_type,title,body,occurred_on,created_at&order=occurred_on.desc,created_at.desc&limit=30`,
      );
    } catch {
      // Reflection history is optional in older database environments.
    }

    let goalHistory: Record<string, unknown>[] = [];
    let goalFollowups: Record<string, unknown>[] = [];
    try {
      [goalHistory, goalFollowups] = await Promise.all([
        serviceGet(
          `athlete_goal_history?athlete_id=eq.${encodeURIComponent(athlete.id)}&select=id,goal_id,goal_snapshot,archived_at&order=archived_at.desc`,
        ),
        serviceGet(
          `athlete_goal_followup_prompts?athlete_id=eq.${encodeURIComponent(athlete.id)}&status=eq.pending&select=id,source_goal_id,status,prompt,created_at&order=created_at.desc`,
        ),
      ]);
    } catch {
      // Goal history is enabled by the goal lifecycle migration. Existing active
      // goals remain available if the migration has not yet been applied.
    }

    return NextResponse.json(
      {
        ...payload,
        recruiting: {
          ...(payload.recruiting || {}),
          profile: recruitingProfile,
          sections: recruitingSections,
        },
        goalHistory,
        goalFollowups,
        reflections,
        access: {
          relationship: link.relationship_type,
          permissions: {
            canSubmitGoals: link.can_submit_goals,
            canManageGoals: link.can_manage_goals,
            canSubmitReflections: link.can_submit_reflections,
            canUpdateChallenges: link.can_update_challenges,
          },
        },
        generatedAt: new Date().toISOString(),
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0, must-revalidate' } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Athlete data unavailable' },
      { status: 401, headers: { 'Cache-Control': 'no-store, max-age=0, must-revalidate' } },
    );
  }
}
